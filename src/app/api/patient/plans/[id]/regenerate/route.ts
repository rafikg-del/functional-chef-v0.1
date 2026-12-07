import { NextResponse } from 'next/server';
import { createClient } from '@/lib/supabase/server';
import { patientAuthFailed } from '@/lib/patient/http';
import { requirePatientUser } from '@/lib/patient/require-patient';
import { createPatientPlansDb } from '@/lib/patient/plans-db';
import { createRateLimiter, rateLimitResponse } from '@/lib/security/rate-limit';
import { handleRegeneratePlan } from '@/lib/patient/plans-handler';

export const maxDuration = 60;

const limiter = createRateLimiter({ limit: 10, windowMs: 10 * 60 * 1000 });

export async function POST(
  request: Request,
  { params }: { params: { id: string } }
) {
  const auth = await requirePatientUser();
  if (!auth.ok) return patientAuthFailed(auth);
  const limited = rateLimitResponse(limiter, request.headers);
  if (limited) return limited;

  const db = createPatientPlansDb(createClient(), auth.user.id);
  try {
    const result = await handleRegeneratePlan({
      userId: auth.user.id,
      planId: params.id,
      loadPlan: (userId, planId) => db.loadPlan(userId, planId),
      loadIntake: (intakeId) => db.loadIntake(intakeId),
      loadLab: (labId) => db.loadLab(labId),
      loadDietaryExclusions: () => db.loadDietaryExclusions(),
      updatePlan: (row) => db.updatePlan(row),
    });
    return NextResponse.json(result.body, { status: result.status });
  } catch {
    return NextResponse.json(
      { error: 'Enregistrement du plan impossible.' },
      { status: 500 }
    );
  }
}
