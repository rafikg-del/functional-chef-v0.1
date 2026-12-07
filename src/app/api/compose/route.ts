/**
 * POST /api/compose
 *
 * Full pipeline (spec §6 ÉTAPES 1-5) :
 *   1. Classify bottlenecks
 *   2. Apply safety filters
 *   3. Select levers
 *   4. Compose dish via Claude API
 *   5. Persist consultation in DB (audit trail)
 *
 * Body : { patient: PatientProfile, intent: string, meal_type?: MealType }
 * Returns : ConsultationResult
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServiceClient } from '@/lib/supabase/server';
import { classifyBottlenecks } from '@/lib/reasoning/bottleneck-classifier';
import { applySafetyFilters } from '@/lib/reasoning/safety-filters';
import { selectLevers } from '@/lib/reasoning/lever-selector';
import { composeDish, ComposerError } from '@/lib/reasoning/dish-composer';
import type {
  Bottleneck,
  BiomarkerThreshold,
  CulinaryLever,
  LeverBottleneckMap,
  PatientProfile,
  ConsultationResult,
} from '@/lib/reasoning/types';
import { requireSessionActor } from '@/lib/security/actor';
import { writeAuditLog } from '@/lib/security/audit';
import { ENGINE_VERSION } from '@/lib/engine-version';

export const maxDuration = 60; // Vercel — Claude API can take up to 30-45s for Opus

const RequestSchema = z.object({
  intent: z.string().min(3),
  meal_type: z.enum(['breakfast', 'lunch', 'dinner', 'snack', 'full_day']).default('lunch'),
  patient: z.object({
    age: z.number().int().min(0).max(120).optional(),
    sex: z.enum(['F', 'M', 'O']).optional(),
    biomarker_values: z.record(z.string(), z.number()).default({}),
    clinical_signals: z.record(z.string(), z.union([z.number(), z.string()])).default({}),
    exclusions: z
      .object({
        allergies: z.array(z.string()).optional(),
        intolerances: z.array(z.string()).optional(),
        medical: z.array(z.string()).optional(),
        dietary_pattern: z.array(z.string()).optional(),
        dislikes: z.array(z.string()).optional(),
      })
      .default({}),
    context: z
      .object({
        cuisine_pref: z.string().optional(),
        time_per_meal: z.number().optional(),
        budget: z.string().optional(),
        equipment: z.array(z.string()).optional(),
        servings: z.number().optional(),
        language: z.enum(['fr', 'en']).optional(),
      })
      .default({}),
  }),
});

export async function POST(req: NextRequest) {
  // Auth first (defense in depth: middleware also gates this route).
  const auth = await requireSessionActor();
  if (!auth.ok) return NextResponse.json({ error: auth.error }, { status: auth.status });
  if (!auth.professional) {
    return NextResponse.json({ error: 'Professional profile required' }, { status: 403 });
  }
  const { professional } = auth;

  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body' }, { status: 400 });
  }

  const parsed = RequestSchema.safeParse(payload);
  if (!parsed.success) {
    return NextResponse.json(
      { error: 'Validation failed', details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  const { intent, meal_type, patient } = parsed.data;
  // Service client only after auth: reference tables + consultation/audit writes were
  // already done with it, and switching to the user-bound client could change RLS behaviour.
  const supabase = createServiceClient();

  // ───────────────────────────────────────────────────────
  // Load reference data
  // ───────────────────────────────────────────────────────
  const [
    { data: bottlenecks, error: bErr },
    { data: thresholds, error: tErr },
    { data: levers, error: lErr },
    { data: leverMap, error: mErr },
  ] = await Promise.all([
    supabase.from('bottlenecks').select('*'),
    supabase.from('biomarker_thresholds').select('*'),
    supabase.from('culinary_levers').select('*').eq('active', true),
    supabase.from('lever_bottleneck_map').select('*'),
  ]);

  if (bErr || tErr || lErr || mErr) {
    return NextResponse.json(
      {
        error: 'Database error',
        details: bErr?.message ?? tErr?.message ?? lErr?.message ?? mErr?.message,
      },
      { status: 500 }
    );
  }
  if (!bottlenecks || !thresholds || !levers || !leverMap) {
    return NextResponse.json({ error: 'Database returned empty data' }, { status: 500 });
  }

  // ───────────────────────────────────────────────────────
  // Pipeline
  // ───────────────────────────────────────────────────────

  // 1. Classify
  const classification = classifyBottlenecks(
    patient as PatientProfile,
    bottlenecks as Bottleneck[],
    thresholds as BiomarkerThreshold[]
  );

  if (!classification.dominant) {
    return NextResponse.json(
      {
        error: 'No bottleneck triggered',
        classification,
        hint: 'Enrich biomarker profile or refine intent. Functional Chef requires a physiopathological target.',
      },
      { status: 422 }
    );
  }

  // 2. Safety filters
  const safety = applySafetyFilters(levers as CulinaryLever[], patient as PatientProfile);

  // 3. Lever selection
  const selection = selectLevers({
    classification,
    available_levers: safety.filtered_levers,
    lever_bottleneck_map: leverMap as LeverBottleneckMap[],
  });

  if (selection.selected.length === 0) {
    return NextResponse.json(
      {
        error: 'No selectable levers after safety filtering',
        classification,
        excluded: safety.excluded,
        warnings: [...safety.warnings, ...selection.warnings],
      },
      { status: 422 }
    );
  }

  // 4. Compose dish via Claude
  let composerOutput;
  try {
    composerOutput = await composeDish({
      intent,
      meal_type,
      patient: patient as PatientProfile,
      classification,
      selected_levers: selection.selected,
      excluded_levers: safety.excluded,
    });
  } catch (err) {
    // raw LLM output may echo patient data: server logs only, never the client.
    if (err instanceof ComposerError) {
      console.error('[compose] composer failure:', err.message, `raw_response length=${err.raw_response?.length ?? 0}`);
      return NextResponse.json({ error: 'Composer failure', message: err.message }, { status: 502 });
    }
    console.error('[compose] unexpected composer error:', err);
    return NextResponse.json({ error: 'Unexpected composer error' }, { status: 500 });
  }

  // 5. Persist consultation
  const allWarnings = [
    ...safety.warnings,
    ...selection.warnings,
    ...composerOutput.dish.warnings,
  ];

  let persistedId: string | undefined;

  const { data: persisted, error: persistErr } = await supabase
    .from('consultations')
    .insert({
      intent,
      meal_type,
      detected_bottlenecks: classification,
      selected_levers: selection.selected,
      output_dish: composerOutput.dish,
      ebm_summary: composerOutput.dish.ebm_summary,
      expected_effects: composerOutput.dish.expected_effects,
      warnings: allWarnings,
      excluded_levers: safety.excluded,
      llm_model: composerOutput.meta.model,
      llm_input_tokens: composerOutput.meta.input_tokens,
      llm_output_tokens: composerOutput.meta.output_tokens,
      llm_latency_ms: composerOutput.meta.latency_ms,
      professional_id: professional.id,
      engine_version: ENGINE_VERSION,
    })
    .select('id')
    .single();

  if (persistErr) {
    console.error('[compose] persist error:', persistErr);
    allWarnings.push(`Persistance consultation échouée: ${persistErr.message}`);
  } else {
    persistedId = persisted?.id;
  }

  await writeAuditLog(supabase, {
    professional_id: professional.id,
    user_id: auth.user.id,
    action: 'compose.run',
    entity_type: 'consultation',
    entity_id: persistedId ?? null,
    metadata: {
      dominant: classification.dominant,
      co_dominant: classification.co_dominant,
      meal_type,
      persisted: Boolean(persistedId),
    },
  });

  const result: ConsultationResult = {
    consultation_id: persistedId,
    intent,
    meal_type,
    classification,
    lever_selection: selection,
    dish: composerOutput.dish,
    warnings: allWarnings,
    llm_meta: composerOutput.meta,
  };

  return NextResponse.json(result);
}
