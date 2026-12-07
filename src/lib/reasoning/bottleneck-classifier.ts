/**
 * ============================================================
 * Bottleneck Classifier
 * ============================================================
 *
 * Implements spec v0.1 §6 algorithm — ÉTAPE 1 & 2 of the engine.
 *
 * Input  : PatientProfile (biomarker_values + clinical_signals)
 *          + BiomarkerThresholds (from DB)
 *          + Bottlenecks (from DB)
 *
 * Output : ClassificationResult { scores, dominant, co_dominant, rationale }
 *
 * Logic  :
 *   1. For each (bottleneck × biomarker) threshold, check if patient breaches it
 *   2. Aggregate weighted hits (major / moderate / minor / discriminant)
 *   3. Apply per-bottleneck classification rule:
 *        - IR       : ≥3 majors OR (≥2 majors AND ≥3 moderates)
 *        - INFLAM   : CRP_US breach + ≥1 other major
 *        - DYSBIOSE : ≥2 major clinical breaches AND ≥1 historical aggravator
 *   4. Determine dominance:
 *        - 1 triggered  → dominant
 *        - 2 triggered  → co-dominance (highest score = dominant)
 *        - 3 triggered  → priority cascade IR > INFLAM > DYSBIOSE
 *
 * NOT a black box. Every classification decision is fully traceable
 * via the `evidence` array in BottleneckScore.
 */

import type {
  BottleneckId,
  BottleneckEvidence,
  BottleneckScore,
  Bottleneck,
  BiomarkerThreshold,
  ClassificationResult,
  PatientProfile,
  PatientSoftSignals,
  ThresholdWeight,
  IRPhenotype,
  InflamPhenotype,
} from './types';

// Weight → numeric points contribution
const WEIGHT_POINTS: Record<ThresholdWeight, number> = {
  major: 3,
  moderate: 2,
  minor: 1,
  discriminant: 2,
};

/**
 * Protocol / pack keys that must resolve to the same seed biomarker_id.
 * Bidirectional: a threshold on either spelling reads the other pack key.
 * Interface contract only — does not change numeric thresholds.
 */
const BIOMARKER_ID_ALIASES: Record<string, readonly string[]> = {
  OMEGA_INDEX: ['OMEGA3_INDEX'],
  OMEGA3_INDEX: ['OMEGA_INDEX'],
  BLOATING_FREQ: ['BLOATING_FREQUENCY'],
  BLOATING_FREQUENCY: ['BLOATING_FREQ'],
  ABX_LIFETIME: ['ABX_LIFETIME_COURSES'],
  ABX_LIFETIME_COURSES: ['ABX_LIFETIME'],
  FIBER_INTAKE: ['FIBER_INTAKE_G'],
  FIBER_INTAKE_G: ['FIBER_INTAKE'],
  PLANT_DIVERSITY: ['PLANT_DIVERSITY_WEEK'],
  PLANT_DIVERSITY_WEEK: ['PLANT_DIVERSITY'],
  SIBO_BREATH: ['SIBO_BREATH_TEST'],
  SIBO_BREATH_TEST: ['SIBO_BREATH'],
};

const CATEGORICAL_POSITIVE = new Set(['positive', 'positif', 'yes', 'oui', 'true', '1']);
const CATEGORICAL_NEGATIVE = new Set(['negative', 'negatif', 'no', 'non', 'false', '0']);

function normalizeCategorical(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '');
}

/** Match FR/EN categorical flags (positive/positif, negative/négatif). */
function categoricalEquals(observed: string, expected: string): boolean {
  const a = normalizeCategorical(observed);
  const b = normalizeCategorical(expected);
  if (a === b) return true;
  if (CATEGORICAL_POSITIVE.has(a) && CATEGORICAL_POSITIVE.has(b)) return true;
  if (CATEGORICAL_NEGATIVE.has(a) && CATEGORICAL_NEGATIVE.has(b)) return true;
  return false;
}

function lookupObserved(
  biomarkerId: string,
  patient: PatientProfile
): number | string | undefined {
  const keys = [biomarkerId, ...(BIOMARKER_ID_ALIASES[biomarkerId] ?? [])];
  for (const key of keys) {
    const numeric = patient.biomarker_values[key];
    if (numeric !== undefined) return numeric;
    const clinical = patient.clinical_signals[key];
    if (clinical !== undefined && clinical !== null) return clinical;
  }
  return undefined;
}

// ───────────────────────────────────────────────────────────
// Per-bottleneck classification rules
// ───────────────────────────────────────────────────────────

interface RuleInput {
  major_hits: number;
  moderate_hits: number;
  evidence: BottleneckEvidence[];
}

const CLASSIFICATION_RULES: Record<BottleneckId, (i: RuleInput) => boolean> = {
  /**
   * IR rule (spec §1.2): ≥3 critères majeurs OR ≥2 majeurs + ≥3 modérés
   */
  IR: ({ major_hits, moderate_hits }) =>
    major_hits >= 3 || (major_hits >= 2 && moderate_hits >= 3),

  /**
   * INFLAM rule (spec §2.2): CRP-us breached + ≥1 other major secondary
   * Implementation: requires breach on CRP_US specifically AND ≥2 majors total
   * (CRP itself counts as major, so we need ≥1 more major beyond it).
   */
  INFLAM: ({ major_hits, evidence }) => {
    const crp_breached = evidence.some(
      (e) => e.biomarker_id === 'CRP_US' && e.weight === 'major'
    );
    return crp_breached && major_hits >= 2;
  },

  /**
   * DYSBIOSE rule (spec §3.2): ≥2 critères cliniques majeurs persistants
   *                            + ≥1 facteur historique aggravant
   * Major clinical signals : Bristol abnormal, Bloating frequent, Calprotectin elevated
   * Historical aggravators (moderate weight) : ABX_LIFETIME>3, PPI chronic, fiber<15g
   */
  DYSBIOSE: ({ major_hits, moderate_hits }) =>
    major_hits >= 2 && moderate_hits >= 1,
};

// ───────────────────────────────────────────────────────────
// Soft signals → suspicion scoring
// ───────────────────────────────────────────────────────────

interface SoftSignalRule {
  signal: string;                      // key in PatientSoftSignals
  bottleneck: BottleneckId;
  /** 0-1: weight of this signal for suspicion */
  weight: number;
  label: string;                       // display label
}

const SOFT_SIGNAL_RULES: SoftSignalRule[] = [
  // IR
  { signal: 'fatigue_postprandiale', bottleneck: 'IR', weight: 0.20, label: 'Fatigue postprandiale' },
  { signal: 'fringales_glucidiques', bottleneck: 'IR', weight: 0.20, label: 'Fringales glucidiques' },
  { signal: 'antécédents_familiaux_dt2', bottleneck: 'IR', weight: 0.15, label: 'ATCD familiaux DT2' },
  { signal: 'prise_poids_recente_kg', bottleneck: 'IR', weight: 0.06, label: 'Prise poids récente' },
  { signal: 'sopk_connu', bottleneck: 'IR', weight: 0.25, label: 'SOPK connu' },
  { signal: 'ovulation_irreguliere', bottleneck: 'IR', weight: 0.15, label: 'Ovulation irrégulière' },
  { signal: 'lipodystrophie', bottleneck: 'IR', weight: 0.20, label: 'Lipodystrophie' },
  // INFLAM
  { signal: 'douleurs_articulaires_diffuses', bottleneck: 'INFLAM', weight: 0.15, label: 'Douleurs articulaires diffuses' },
  { signal: 'fatigue_chronique_persistante', bottleneck: 'INFLAM', weight: 0.20, label: 'Fatigue chronique persistante' },
  { signal: 'infections_recurrentes', bottleneck: 'INFLAM', weight: 0.20, label: 'Infections récurrentes' },
  { signal: 'peau_inflammee_eczema_psoriasis', bottleneck: 'INFLAM', weight: 0.15, label: 'Peau inflammatoire (eczéma/psoriasis)' },
  { signal: 'intolérance_alcool_recente', bottleneck: 'INFLAM', weight: 0.10, label: 'Intolérance alcool récente' },
  { signal: 'sueurs_nocturnes', bottleneck: 'INFLAM', weight: 0.15, label: 'Sueurs nocturnes' },
  { signal: 'gingivite_recurrente', bottleneck: 'INFLAM', weight: 0.10, label: 'Gingivite récurrente' },
  // DYSBIOSE
  { signal: 'alternance_constipation_diarrhee', bottleneck: 'DYSBIOSE', weight: 0.25, label: 'Alternance constipation/diarrhée' },
  { signal: 'flatulences_excessives', bottleneck: 'DYSBIOSE', weight: 0.15, label: 'Flatulences excessives' },
  { signal: 'reflux_gastro_oesophagien', bottleneck: 'DYSBIOSE', weight: 0.15, label: 'RGO' },
  { signal: 'nausées_postprandiales', bottleneck: 'DYSBIOSE', weight: 0.15, label: 'Nausées postprandiales' },
  { signal: 'selles_molles_matin', bottleneck: 'DYSBIOSE', weight: 0.20, label: 'Selles molles matin' },
  { signal: 'intolérance_histamine', bottleneck: 'DYSBIOSE', weight: 0.15, label: 'Intolérance histamine' },
  { signal: 'fodmap_sensibilité', bottleneck: 'DYSBIOSE', weight: 0.15, label: 'Sensibilité FODMAP' },
  // Medication history
  { signal: 'medication_statins', bottleneck: 'INFLAM', weight: 0.15, label: 'Statines → ↓ CoQ10, ↓ vit D' },
  { signal: 'medication_statins', bottleneck: 'IR', weight: 0.10, label: 'Statines → risque diabète de novo' },
  { signal: 'medication_ppi', bottleneck: 'DYSBIOSE', weight: 0.25, label: 'IPP → ↓ Mg, ↓ B12, dysbiose' },
  { signal: 'medication_metformin', bottleneck: 'IR', weight: 0.15, label: 'Metformine → ↓ B12, ↓ folate. Majoration IR sous-jacente' },
  { signal: 'medication_contraceptives', bottleneck: 'INFLAM', weight: 0.20, label: 'Contraceptifs → ↓ B6, ↓ Mg, ↓ Zn, ↓ folate' },
  { signal: 'medication_diuretics', bottleneck: 'INFLAM', weight: 0.10, label: 'Diurétiques → ↓ K, ↓ Mg, ↓ Zn' },
  // 📖 Nouvelles déplétions Ch15 Table 15.2
  { signal: 'medication_anticonvulsants', bottleneck: 'INFLAM', weight: 0.20, label: 'Anticonvulsivants → ↓ biotine, ↓ B6, ↓ D, ↓ Ca' },
  { signal: 'medication_corticosteroids', bottleneck: 'INFLAM', weight: 0.20, label: 'Corticostéroïdes → ↓ Ca, ↓ D, ↓ K, ↓ Zn. ↑ IR' },
  { signal: 'medication_corticosteroids', bottleneck: 'IR', weight: 0.15, label: 'Corticoïdes → ↑ glycémie, ↑ IR' },
  { signal: 'medication_nsaids', bottleneck: 'INFLAM', weight: 0.15, label: 'AINS LT → ↓ Fe, ↓ folate, ↓ B12. ↑ inflammation intestinale' },
  { signal: 'medication_nsaids', bottleneck: 'DYSBIOSE', weight: 0.20, label: 'AINS → ↑ perméabilité intestinale, ↓ prostaglandines protectrices' },
  { signal: 'medication_beta2_agonists', bottleneck: 'INFLAM', weight: 0.10, label: 'β2-agonistes → ↓ Mg, ↓ K' },
  { signal: 'medication_isoniazid', bottleneck: 'INFLAM', weight: 0.15, label: 'Isoniazide → ↓ B6, ↓ B3, ↓ D. Neuropathie si B6 non supplémenté' },
  // 📖 Table 15.2 — médicaments supplémentaires
  { signal: 'medication_methotrexate', bottleneck: 'INFLAM', weight: 0.25, label: 'Méthotrexate → antagoniste folate. Carence fonctionnelle en folates.' },
  { signal: 'medication_antipsychotics', bottleneck: 'INFLAM', weight: 0.15, label: 'Antipsychotiques/tricycliques → ↓ B2 (riboflavine). ↑ excrétion.' },
  { signal: 'medication_antacids', bottleneck: 'INFLAM', weight: 0.10, label: 'Antiacides Al → ↓ phosphate, ↑ Ca urinaire.' },
  { signal: 'medication_laxatives', bottleneck: 'DYSBIOSE', weight: 0.20, label: 'Laxatifs → ↓ K, ↓ Ca, ↓ vit D. ↑ perméabilité.' },
  { signal: 'medication_cholestyramine', bottleneck: 'INFLAM', weight: 0.20, label: 'Cholestyramine → lie A, D, E, K, β-carotène, Fe.' },
  { signal: 'medication_colchicine', bottleneck: 'DYSBIOSE', weight: 0.15, label: 'Colchicine → ↓ B12. Malabsorption iléale.' },
  { signal: 'medication_levodopa', bottleneck: 'INFLAM', weight: 0.10, label: 'Lévodopa → ↓ B6. Déplétion cofacteur DOPA décarboxylase.' },
  { signal: 'medication_penicillamine', bottleneck: 'INFLAM', weight: 0.15, label: 'Pénicillamine → ↓ Cu, ↓ Zn, ↓ B6. Chélateur.' },
  { signal: 'medication_theophylline', bottleneck: 'INFLAM', weight: 0.10, label: 'Théophylline → ↓ B6. Rare mais documenté.' },
  { signal: 'medication_tetracyclines', bottleneck: 'DYSBIOSE', weight: 0.20, label: 'Tétracyclines → ↓ Mg, ↓ Fe, ↓ Zn, ↓ Ca. Complexes insolubles.' },
  { signal: 'medication_tetracyclines', bottleneck: 'INFLAM', weight: 0.10, label: 'Tétracyclines → ↓ Mg, ↓ Fe, ↓ Zn.' },
  { signal: 'medication_sulfonamides', bottleneck: 'INFLAM', weight: 0.10, label: 'Sulfamides → ↓ Mg, ↓ B12.' },
  // 💡 ISRS (hors livre)
  { signal: 'medication_ssri', bottleneck: 'INFLAM', weight: 0.20, label: 'ISRS → ↓ Na (SIADH), ↓ iode (thyroïde), ↓ folate, ↓ mélatonine. (PMID à vérifier).' },
  { signal: 'medication_ssri', bottleneck: 'IR', weight: 0.10, label: 'ISRS → prise poids fréquente (+2-5 kg). ↑ risque IR métabolique.' },
];

/**
 * Compute suspicion score (0-1) for a bottleneck based on soft signals.
 */
function computeSuspicion(
  bottleneckId: BottleneckId,
  soft_signals: PatientSoftSignals | undefined
): { score: number; signals: string[] } {
  if (!soft_signals) return { score: 0, signals: [] };

  let total = 0;
  const activated: string[] = [];

  for (const rule of SOFT_SIGNAL_RULES) {
    if (rule.bottleneck !== bottleneckId) continue;

    const val = (soft_signals as any)[rule.signal];
    if (val === undefined || val === false) continue;

    if (rule.signal === 'prise_poids_recente_kg') {
      const kg = val as number;
      const contrib = Math.min(kg * rule.weight, 0.5); // cap at 0.5 from weight alone
      total += contrib;
      if (contrib > 0.05) activated.push(`${rule.label}: +${kg}kg`);
    } else {
      total += rule.weight;
      activated.push(rule.label);
    }
  }

  return { score: Math.min(total, 1.0), signals: activated };
}

// ───────────────────────────────────────────────────────────
// Threshold breach detection
// ───────────────────────────────────────────────────────────

/**
 * Returns evidence object if the patient value breaches the threshold.
 * Returns null otherwise.
 *
 * Special handling:
 *   - Bristol score: alert if value <3 OR >5 (both tails) — the SQL
 *     stores low=3 high=5 (target band), so breach = value outside [3,5]
 *   - Categorical signals: match against alert_categorical_value
 *   - For "lower-is-worse" biomarkers (e.g. OmegaIndex, Albumin),
 *     we expect alert_threshold_low to be set; breach if value < that
 *   - For "higher-is-worse" (CRP, HOMA-IR), alert_threshold_high; breach if value > that
 */
function evaluateThreshold(
  threshold: BiomarkerThreshold,
  patient: PatientProfile
): BottleneckEvidence | null {
  const biomarkerId = threshold.biomarker_id;
  const observed = lookupObserved(biomarkerId, patient);

  if (observed === undefined || observed === null) return null;

  // Categorical signal (e.g. SIBO breath test = 'positive' / 'positif')
  if (threshold.alert_categorical_value && typeof observed === 'string') {
    if (categoricalEquals(observed, threshold.alert_categorical_value)) {
      return {
        biomarker_id: biomarkerId,
        observed_value: observed,
        threshold_breached: 'categorical',
        weight: threshold.weight,
        contribution: WEIGHT_POINTS[threshold.weight],
      };
    }
    return null;
  }

  if (typeof observed !== 'number') return null;

  // Special case: Bristol (target band = 3-5, alert outside)
  if (biomarkerId === 'BRISTOL_SCORE') {
    if (observed < 3 || observed > 5) {
      return {
        biomarker_id: biomarkerId,
        observed_value: observed,
        threshold_breached: observed < 3 ? 'low' : 'high',
        weight: threshold.weight,
        contribution: WEIGHT_POINTS[threshold.weight],
      };
    }
    return null;
  }

  // High-side breach
  if (
    threshold.alert_threshold_high !== null &&
    observed > threshold.alert_threshold_high
  ) {
    return {
      biomarker_id: biomarkerId,
      observed_value: observed,
      threshold_breached: 'high',
      weight: threshold.weight,
      contribution: WEIGHT_POINTS[threshold.weight],
    };
  }

  // Low-side breach
  if (
    threshold.alert_threshold_low !== null &&
    observed < threshold.alert_threshold_low
  ) {
    return {
      biomarker_id: biomarkerId,
      observed_value: observed,
      threshold_breached: 'low',
      weight: threshold.weight,
      contribution: WEIGHT_POINTS[threshold.weight],
    };
  }

  return null;
}

// ───────────────────────────────────────────────────────────
// Per-bottleneck scoring
// ───────────────────────────────────────────────────────────

function scoreBottleneck(
  bottleneck: Bottleneck,
  thresholds: BiomarkerThreshold[],
  patient: PatientProfile
): BottleneckScore {
  const relevantThresholds = thresholds.filter(
    (t) => t.bottleneck_id === bottleneck.id
  );

  const evidence: BottleneckEvidence[] = [];
  let major_hits = 0;
  let moderate_hits = 0;
  let minor_hits = 0;
  let discriminant_hits = 0;
  let score = 0;

  for (const threshold of relevantThresholds) {
    const ev = evaluateThreshold(threshold, patient);
    if (ev) {
      evidence.push(ev);
      score += ev.contribution;
      switch (ev.weight) {
        case 'major':
          major_hits++;
          break;
        case 'moderate':
          moderate_hits++;
          break;
        case 'minor':
          minor_hits++;
          break;
        case 'discriminant':
          discriminant_hits++;
          break;
      }
    }
  }

  const triggered = CLASSIFICATION_RULES[bottleneck.id]({
    major_hits,
    moderate_hits,
    evidence,
  });

  const suspicion = computeSuspicion(bottleneck.id, patient.soft_signals);

  return {
    bottleneck_id: bottleneck.id,
    score,
    major_hits,
    moderate_hits,
    minor_hits,
    discriminant_hits,
    triggered,
    suspicion_score: suspicion.score,
    suspicion_signals: suspicion.signals,
    is_dominant: false, // assigned in next step
    is_co_dominant: false,
    evidence,
  };
}

// ───────────────────────────────────────────────────────────
// Dominance assignment
// ───────────────────────────────────────────────────────────

/**
 * Spec §6 ÉTAPE 2:
 *   - 1 triggered → dominant
 *   - 2 triggered → co-dominance (higher score = dominant; ties broken by priority_rank)
 *   - 3 triggered → priority cascade IR > INFLAM > DYSBIOSE (causal upstream first)
 */
function assignDominance(
  scores: BottleneckScore[],
  bottlenecks: Bottleneck[]
): { dominant: BottleneckId | null; co_dominant: BottleneckId | null; rationale: string } {
  const triggered = scores.filter((s) => s.triggered);
  const priorityMap = new Map(bottlenecks.map((b) => [b.id, b.priority_rank]));

  if (triggered.length === 0) {
    return {
      dominant: null,
      co_dominant: null,
      rationale:
        "Aucun bottleneck déclenché. Soit le terrain est physiologique, soit les biomarqueurs renseignés sont insuffisants pour conclure. Sortie générique non personnalisée non recommandée — préciser l'intent ou enrichir le profil.",
    };
  }

  if (triggered.length === 1) {
    triggered[0].is_dominant = true;
    return {
      dominant: triggered[0].bottleneck_id,
      co_dominant: null,
      rationale: `Bottleneck dominant unique: ${triggered[0].bottleneck_id} (score ${triggered[0].score}, ${triggered[0].major_hits} majeurs).`,
    };
  }

  if (triggered.length === 2) {
    // Sort by score desc, tie-break by priority_rank asc (lower = upstream)
    triggered.sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return (priorityMap.get(a.bottleneck_id) ?? 99) - (priorityMap.get(b.bottleneck_id) ?? 99);
    });
    triggered[0].is_dominant = true;
    triggered[1].is_co_dominant = true;
    return {
      dominant: triggered[0].bottleneck_id,
      co_dominant: triggered[1].bottleneck_id,
      rationale: `Co-dominance: ${triggered[0].bottleneck_id} (dominant, score ${triggered[0].score}) + ${triggered[1].bottleneck_id} (co-dominant, score ${triggered[1].score}). Convergence via leviers étoile + 1 levier ciblé chaque.`,
    };
  }

  // 3 triggered → cascade IR > INFLAM > DYSBIOSE (priority_rank ascending)
  triggered.sort(
    (a, b) =>
      (priorityMap.get(a.bottleneck_id) ?? 99) -
      (priorityMap.get(b.bottleneck_id) ?? 99)
  );
  triggered[0].is_dominant = true;
  triggered[1].is_co_dominant = true;
  return {
    dominant: triggered[0].bottleneck_id,
    co_dominant: triggered[1].bottleneck_id,
    rationale: `Triple co-dominance: cascade causale appliquée (${triggered[0].bottleneck_id} > ${triggered[1].bottleneck_id} > ${triggered[2].bottleneck_id}). On adresse d'abord la cause amont. Le 3e bottleneck (${triggered[2].bottleneck_id}) sera réévalué en consultation suivante après stabilisation amont.`,
  };
}

// ───────────────────────────────────────────────────────────
// IR hepatic MASLD phenotype (v0.2 enrichment — Truong 2025)
// ───────────────────────────────────────────────────────────

/**
 * Tag hepatic_masld only when IR is triggered AND hepatic steatosis is
 * confirmed by imaging (PDFF or MRS). No ALT/TG-HDL proxy — those reflect
 * systemic IR and would over-label MASLD without imaging proof.
 */
function detectHepaticMasldPhenotype(scores: BottleneckScore[]): IRPhenotype[] {
  const ir = scores.find((s) => s.bottleneck_id === 'IR');
  if (!ir?.triggered) return [];

  const hit = new Set(ir.evidence.map((e) => e.biomarker_id));
  const hasImaging = hit.has('LIVER_FAT_PDFF') || hit.has('LIVER_FAT_MRS');

  return hasImaging ? ['hepatic_masld'] : [];
}

/**
 * Tag pcos_adipose when IR is triggered in a female patient with
 * hyperinsulinemia/adiposity markers :
 *   - Sex = F
 *   - SHBG <30 nmol/L (moderate breach) AND/OR
 *   - Acide urique ≥6.0 mg/dL (≈350 µmol/L)
 *   - Waist/height ratio ≥0.55 (abdominal obesity)
 *
 * This identifies the adipo-androgenic SOPK/péri-menopause sub-phenotype
 * where the bottleneck is hyperinsulinemia driving SHBG down + VAT up.
 */
function detectPcosAdiposePhenotype(
  scores: BottleneckScore[],
  patient: PatientProfile
): IRPhenotype[] {
  const ir = scores.find((s) => s.bottleneck_id === 'IR');
  if (!ir?.triggered) return [];
  if (patient.sex !== 'F') return [];

  const hit = new Set(ir.evidence.map((e) => e.biomarker_id));
  const shbgLow = hit.has('SHBG');
  const uricHigh = hit.has('URIC_ACID');
  const waistHigh = hit.has('WAIST_HEIGHT_RATIO');

  // Need at least 2 of 3 markers to tag the phenotype
  let markers = 0;
  if (shbgLow) markers++;
  if (uricHigh) markers++;
  if (waistHigh) markers++;

  return markers >= 2 ? ['pcos_adipose'] : [];
}

/**
 * Tag functional_iron_blockade when INFLAM is triggered AND
 * TSAT <20% (moderate breach) indicating iron trapping
 * despite normal/elevated ferritin.
 */
function detectFunctionalIronBlockade(scores: BottleneckScore[]): InflamPhenotype[] {
  const inflam = scores.find((s) => s.bottleneck_id === 'INFLAM');
  if (!inflam?.triggered) return [];

  const hit = new Set(inflam.evidence.map((e) => e.biomarker_id));
  const tsatLow = hit.has('TSAT');

  return tsatLow ? ['functional_iron_blockade'] : [];
}

// ───────────────────────────────────────────────────────────
// Public API
// ───────────────────────────────────────────────────────────

export function classifyBottlenecks(
  patient: PatientProfile,
  bottlenecks: Bottleneck[],
  thresholds: BiomarkerThreshold[]
): ClassificationResult {
  const scores = bottlenecks.map((b) => scoreBottleneck(b, thresholds, patient));
  const { dominant, co_dominant, rationale } = assignDominance(scores, bottlenecks);
  const irPhenotypes = detectHepaticMasldPhenotype(scores);
  const pcosPhenotypes = detectPcosAdiposePhenotype(scores, patient);
  const phenotypes = [...irPhenotypes, ...pcosPhenotypes];
  const inflam_phenotypes = detectFunctionalIronBlockade(scores);

  let finalRationale = rationale;
  if (phenotypes.includes('hepatic_masld')) {
    finalRationale += ' Phénotype hepatic_masld (stéatose confirmée par imagerie hépatique) : leviers anti-DNL et anti-fructose priorisés.';
  }
  if (phenotypes.includes('pcos_adipose')) {
    finalRationale += ' Phénotype pcos_adipose (SOPK/péri-ménopause) : SHBG basse, acide urique élevé, obésité abdominale. Leviers anti-androgéniques et insulinosensibilisateurs priorisés.';
  }
  if (inflam_phenotypes.includes('functional_iron_blockade')) {
    finalRationale += ' Blocage fonctionnel du fer (TSAT <20%) : carence fonctionnelle en fer par séquestration. Précautions : décaler thé/café des repas, modérer curcumine haute dose.';
  }

  // Suspicion level
  const maxSuspicion = Math.max(...scores.map(s => s.suspicion_score));
  const suspicionSignals = scores
    .filter(s => s.suspicion_score > 0)
    .map(s => `${s.bottleneck_id}: ${s.suspicion_signals.join(', ')}`);

  let suspicion_level: 'none' | 'surveillance' | 'probable' = 'none';
  let suspicion_rationale = '';
  if (maxSuspicion >= 0.7) {
    suspicion_level = 'probable';
    suspicion_rationale = `Fort faisceau clinique : ${suspicionSignals.join(' ; ')}. Envisager bilan biologique de confirmation.`;
  } else if (maxSuspicion >= 0.4) {
    suspicion_level = 'surveillance';
    suspicion_rationale = `Suspicion clinique modérée : ${suspicionSignals.join(' ; ')}. Recommander surveillance et bilan si persistance.`;
  }
  if (suspicion_level !== 'none') {
    finalRationale += ` — ${suspicion_rationale}`;
  }

  return { scores, dominant, co_dominant, phenotypes: phenotypes.length ? phenotypes : undefined, inflam_phenotypes: inflam_phenotypes.length ? inflam_phenotypes : undefined, suspicion_level, suspicion_rationale, rationale: finalRationale };
}
