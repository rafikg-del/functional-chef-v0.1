-- Seed 02 uses categories absent from the original CHECK (hormonal, vitamin, toxic, ...).
-- Extend the list instead of losing information in the seed.
ALTER TABLE biomarkers DROP CONSTRAINT IF EXISTS biomarkers_category_check;
ALTER TABLE biomarkers ADD CONSTRAINT biomarkers_category_check CHECK (category IN (
  'metabolic', 'inflammatory', 'lipid', 'microbiome', 'clinical', 'composition', 'hepatic', 'renal',
  'calculated', 'electrolyte', 'hepatique', 'hormonal', 'iron', 'methylation', 'mineral',
  'nutritionnel', 'mitochondrial', 'thyroid', 'toxic', 'vitamin'
));

-- Lets seed 06 be idempotent (ON CONFLICT DO NOTHING needs a unique key).
CREATE UNIQUE INDEX IF NOT EXISTS bioavailability_synergies_pair_idx
  ON bioavailability_synergies (molecule_a, molecule_b, COALESCE(matrix_required, ''));
