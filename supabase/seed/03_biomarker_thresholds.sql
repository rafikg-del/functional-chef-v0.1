-- =====================================================================
-- Seed 03 — Biomarker thresholds × bottlenecks (full matrix)
-- =====================================================================

-- ---------------------------------------------------------------------
-- IR (Insulin resistance) thresholds
-- ---------------------------------------------------------------------
INSERT INTO biomarker_thresholds (bottleneck_id, biomarker_id, functional_target_min, functional_target_max, alert_threshold_low, alert_threshold_high, weight, notes) VALUES
('IR', 'HOMA_IR',           NULL,  1.3,  NULL,  1.5,   'major',    'Zone fonctionnelle <1.3 ; alerte >1.5 ; au-delà de 2.5 = pharmacothérapie'),
('IR', 'FASTING_INSULIN',   NULL,  6,    NULL,  8,     'major',    'Insulinémie à jeun'),
('IR', 'HBA1C',             NULL,  5.4,  NULL,  5.4,   'major',    'Zone grise 5.4-5.6%'),
('IR', 'TG_HDL_RATIO',      NULL,  1.0,  NULL,  1.5,   'major',    'Atherogenic dyslipidemia of IR'),
('IR', 'FASTING_GLUCOSE',   NULL,  0.95, NULL,  0.95,  'moderate', 'Zone grise 0.95-1.05 g/L'),
('IR', 'TRIGLYCERIDES',     NULL,  0.80, NULL,  1.2,   'moderate', NULL),
('IR', 'ALT',               NULL,  22,   NULL,  25,    'moderate', 'Au-delà de 25 = NAFLD silencieuse probable'),
('IR', 'URIC_ACID',         NULL,  5.5,  NULL,  6.0,   'minor',    'Cible H<5.5 / F<4.5. Proxy fructose/IR'),
('IR', 'WAIST_HEIGHT_RATIO', NULL, 0.5,  NULL,  0.55,  'moderate', NULL),
('IR', 'APO_B',             NULL,  0.90, NULL,  1.0,   'moderate', NULL),
('IR', 'CGM_SD',            NULL,  15,   NULL,  20,    'discriminant', 'SD glucose CGM si dispo'),
-- IR hepatic MASLD phenotype (Truong & Lee 2025 DMJ — enrichment, not separate bottleneck)
('IR', 'LIVER_FAT_PDFF',    NULL,  5.0,  NULL,  5.0,   'major',    'MASLD si ≥5% PDFF. Tag phénotype hepatic_masld'),
('IR', 'LIVER_FAT_MRS',     NULL,  5.56, NULL,  5.56,  'major',    'MASLD si >5.56% MRS'),
('IR', 'FRUCTOSE_INTAKE',   NULL,  25,   NULL,  50,    'moderate', 'Excès fructose >50 g/j — activation ChREBP/DNL'),
('IR', 'FREE_SUGAR_PCT_ENERGY', NULL, 5, NULL, 10,    'moderate', 'Sucres libres >10% énergie — cible ≤5% si MASLD'),
-- α-hydroxybutyrate — discriminant pour hepatic_masld (Zhang 2026 Front Nutr PMID 42440805)
('IR', 'A_HYDROXYBUTYRATE',  NULL,  NULL, NULL, 12,    'discriminant', 'α-HB >12 µmol/L = dysfonction glycogénique hépatique. Discriminant pour phénotype hepatic_masld.')
ON CONFLICT (bottleneck_id, biomarker_id) DO NOTHING;

-- ---------------------------------------------------------------------
-- INFLAM (Inflammaging) thresholds
-- ---------------------------------------------------------------------
INSERT INTO biomarker_thresholds (bottleneck_id, biomarker_id, functional_target_min, functional_target_max, alert_threshold_low, alert_threshold_high, weight, notes) VALUES
('INFLAM', 'CRP_US',        NULL,  1,    NULL,  1,     'major',    'Zone grise 1-3 mg/L. Persistance ≥2 dosages à 4 sem.'),
('INFLAM', 'OMEGA_INDEX',   8,     NULL, 6,     NULL,  'major',    'Cible >8%. Alerte <6%. Sévère <4%'),
('INFLAM', 'AA_EPA_RATIO',  NULL,  3,    NULL,  7,     'major',    'Cible <3. Alerte >7-10'),
('INFLAM', 'NLR',           NULL,  2,    NULL,  2.5,   'moderate', 'Neutrophil-to-lymphocyte ratio'),
('INFLAM', 'IL6',           NULL,  2,    NULL,  3,     'major',    'Optionnel avancé'),
('INFLAM', 'FERRITIN',      NULL,  300,  NULL,  300,   'moderate', 'Hors carence martiale. Acute phase si élevée'),
('INFLAM', 'ALBUMIN',       42,    NULL, 40,    NULL,  'moderate', 'Negative acute phase reactant'),
('INFLAM', 'FIBRINOGEN',    NULL,  3.5,  NULL,  4,     'moderate', NULL),
('INFLAM', 'HBA1C',         NULL,  5.6,  NULL,  5.6,   'moderate', 'Aggravant inflammaging si >5.6%'),
('INFLAM', 'HDL',           1.0,   NULL, NULL,  NULL,  'moderate', 'H>1.0 / F>1.2 mmol/L. Bas + TG haut = pattern'),
('INFLAM', 'VISCERAL_FAT_DEXA', NULL, 100, NULL, 130,  'discriminant', 'DEXA si dispo')
ON CONFLICT (bottleneck_id, biomarker_id) DO NOTHING;

-- ---------------------------------------------------------------------
-- DYSBIOSE thresholds
-- ---------------------------------------------------------------------
-- For Bristol: alert if score 1-2 OR 6-7 (either tail). Encoded as alert_threshold_high=5
-- (interpret: score outside 3-5 range = alert). Classifier handles the tail logic.
INSERT INTO biomarker_thresholds (bottleneck_id, biomarker_id, functional_target_min, functional_target_max, alert_threshold_low, alert_threshold_high, alert_categorical_value, weight, notes) VALUES
('DYSBIOSE', 'BRISTOL_SCORE',     3,     5,    3,     5,     NULL,       'major',    'Cible 3-5. Alerte si chronique <3 ou >5'),
('DYSBIOSE', 'BLOATING_FREQ',     NULL,  2,    NULL,  7,     NULL,       'major',    'Cible <2/sem. Alerte quotidien'),
('DYSBIOSE', 'CALPROTECTIN',      NULL,  50,   NULL,  50,    NULL,       'major',    'Inflammation intestinale au-dessus de 50'),
('DYSBIOSE', 'SIBO_BREATH',       NULL,  NULL, NULL,  NULL,  'positive', 'discriminant', 'Si test fait'),
('DYSBIOSE', 'ZONULIN',           NULL,  NULL, NULL,  NULL,  NULL,       'moderate', 'Biomarqueur contesté, à interpréter avec prudence'),
('DYSBIOSE', 'SHANNON_DIVERSITY', 3.5,   NULL, 3.0,   NULL,  NULL,       'discriminant', 'Si analyse 16S/shotgun dispo'),
('DYSBIOSE', 'ABX_LIFETIME',      NULL,  3,    NULL,  3,     NULL,       'moderate', 'Aggravant si >3 cures lifetime'),
('DYSBIOSE', 'PPI_CHRONIC',       NULL,  NULL, NULL,  NULL,  'positive', 'moderate', 'IPP >6 mois sans indication forte'),
('DYSBIOSE', 'FIBER_INTAKE',      25,    NULL, 15,    NULL,  NULL,       'moderate', 'Cible >25g/j. Alerte <15g/j'),
('DYSBIOSE', 'PLANT_DIVERSITY',   30,    NULL, 15,    NULL,  NULL,       'moderate', 'Cible ≥30/sem. Alerte <15/sem'),
-- GLP-1 : HOMA / insuline écrasés — le flag se substitue à un majeur HOMA non interprétable
('IR', 'GLP1_ACTIVE',       NULL,  NULL, NULL,  NULL,  'positive', 'major',    'HOMA et insulinémie non interprétables sous GLP-1. Compte comme majeur de substitution si le flag est documenté (positive/positif).'),
-- Enrichissement SOPK/péri-ménopause pour IR
('IR', 'SHBG',              50,    NULL, 30,    NULL,  NULL,       'moderate', 'SHBG basse <30 nmol/L = marqueur d''hyperinsulinémie. Surtout chez F. Active la priorisation SOPK.'),
-- Enrichissement blocage fonctionnel du fer pour INFLAM
('INFLAM', 'TSAT',            20,    NULL, 20,    NULL,  NULL,       'moderate',   'TSAT <20% = carence fonctionnelle ou absolue. [Hauck 2025]'),
-- Nouveaux marqueurs v0.2 enrichment (HOMOCYSTEINE, GGT, FERRITIN_HIGH)
('INFLAM', 'HOMOCYSTEINE',    NULL,  15,   NULL,  15,    NULL,       'moderate',   'Homocystéine >15 = stress oxydatif/déficit B6/B9/B12. Levier: B6, B9, B12, bétaïne, choline (oeufs).'),
('IR',     'GGT',             NULL,  30,   NULL,  40,    NULL,       'moderate',   'GGT >40 = stress oxydatif hépatique. Prédicteur diabète (Lee 2006 Diab Care).'),
('INFLAM', 'GGT',             NULL,  30,   NULL,  40,    NULL,       'moderate',   'GGT >40 = stress oxydatif systémique. Consommation glutathion.'),
('INFLAM', 'FERRITIN_HIGH',   NULL,  200,  NULL,  200,   NULL,       'moderate',   'Ferritine >200 = marqueur inflammatoire si TSAT normal. Distinguer blocage fer (TSAT<20) vs surcharge (TSAT>45).'),
-- Enrichissement methylation (Ch18 — Pizano 2020)
('INFLAM', 'MMA',             NULL,  0.4,  NULL,  0.4,   NULL,       'discriminant', 'MMA >0.4 µmol/L = déficit B12 intracellulaire. Plus sensible que B12 sérique. Corriger B12 avant d''interpréter homocystéine.'),
('IR',     'RBC_MAGNESIUM',   NULL,  5.0,  5.0,   6.5,   NULL,       'moderate',     'Mg érythrocytaire <5.0 mg/dL = carence. Cofacteur COMT, MTHFR, CBS. Important si homocystéine élevée.'),
('INFLAM', 'RBC_MAGNESIUM',   NULL,  5.0,  5.0,   6.5,   NULL,       'moderate',     'Mg érythrocytaire bas = inflammation via ↓ activité COMT et ↑ stress oxydatif.'),
('INFLAM', 'ZN_CU_RATIO',     NULL,  0.8,  0.8,   1.2,   NULL,       'discriminant', 'Ratio Zn/Cu <0.8 = inflammation chronique. >1.2 = possible carence cuivre.'),
-- Enrichissement cofacteurs métaboliques (Ch7 — Metabolic Correction)
('INFLAM', 'B2_RIBOFLAVIN',   NULL,  200,  NULL,  200,   NULL,       'moderate',     'B2 <200 µg/L = carence → MTHFR ralenti → ↑ homocystéine. Sources : oeufs, abats, amandes.'),
('INFLAM', 'B6_P5P',          NULL,  30,   NULL,  30,    NULL,       'moderate',     'B6 active <30 nmol/L = CBS ralenti → transsulfuration bloquée → ↓ glutathion. Sources : volaille, poisson, banane.'),
('IR',     'COQ10',           NULL,  0.5,  NULL,  0.5,   NULL,       'moderate',     'CoQ10 <0.5 µmol/L = dysfonction mitochondriale. Statines ↓ CoQ10. Sources : viande, poisson gras, huile d''olive.'),
('INFLAM', 'COQ10',           NULL,  0.5,  NULL,  0.5,   NULL,       'moderate',     'CoQ10 bas = ↑ stress oxydatif mitochondrial. Cofacteur chaîne respiratoire.'),
-- Nouveaux marqueurs Ch8 (Nutrition Assessment) + Ch18 (Methylation)
('INFLAM', 'IODINE',          NULL,  100,  NULL,  100,   NULL,       'discriminant', 'Iode urinaire <100 µg/L = carence → ↓ T4. Sources : algues, poisson, sel iodé.'),
('INFLAM', 'VITAMIN_D',       NULL,  50,   30,    50,    NULL,       'moderate',     'Vit D <30 ng/mL = carence sévère. <50 = insuffisance. ↑ inflammation, ↓ immunité.'),
('IR',     'VITAMIN_D',       NULL,  50,   30,    50,    NULL,       'moderate',     'Vit D basse = ↑ HOMA-IR, ↓ sensibilité insulinique. Supplémentation ↓ risque DT2.'),
('INFLAM', 'VITAMIN_A',       NULL,  300,  NULL,  300,   NULL,       'discriminant', 'Rétinol <300 µg/L = carence → immunité muqueuse compromise. Sources : foie, patate douce.'),
('INFLAM', 'VITAMIN_E',       NULL,  12,   NULL,  12,    NULL,       'discriminant', 'α-tocophérol <12 mg/L = carence → ↑ peroxydation lipidique.'),
('INFLAM', 'COPPER',          NULL,  10,   10,    22,    NULL,       'discriminant', 'Cuivre <10 ou >22 µmol/L. Ratio Zn/Cu plus informatif.'),
('INFLAM', 'CERULOPLASMIN',   NULL,  20,   20,    60,    NULL,       'discriminant', 'Céruloplasmine <20 = carence cuivre. >60 = acute phase.'),
('INFLAM', 'SAM_SAH_RATIO',   NULL,  4.0,  NULL,  4.0,   NULL,       'discriminant', 'SAM/SAH <4 = méthylation ralentie. Corrèle avec ↑ homocystéine.'),
('INFLAM', 'SODIUM',          NULL,  135,  135,   145,   NULL,       'minor',        'Na hors norme = dysrégulation hydrosodée.'),
('INFLAM', 'POTASSIUM',       NULL,  3.5,  3.5,   5.0,   NULL,       'minor',        'K hors norme = dysrégulation, possible lien médicamenteux (diurétiques).'),
-- Marqueurs de charge toxique (NIBLETS — T)
('INFLAM', 'LEAD_BLOOD',      NULL,  50,   NULL,  50,    NULL,       'discriminant', 'Plomb >50 µg/L = neurotoxique. Inhibe MTHFR, CBS → ↑ homocystéine.'),
('INFLAM', 'MERCURY_BLOOD',   NULL,  5,    NULL,  5,     NULL,       'discriminant', 'Mercure >5 µg/L = neurotoxique. Inhibe sélénoproteïnes → ↓ glutathion.'),
('INFLAM', 'CADMIUM_BLOOD',   NULL,  1,    NULL,  1,     NULL,       'discriminant', 'Cadmium >1 µg/L = néphrotoxique. ↑ inflammation rénale.'),
('INFLAM', 'ARSENIC_URINE',   NULL,  50,   NULL,  50,    NULL,       'discriminant', 'Arsenic >50 µg/gCr = toxique. Inhibe pyruvate déshydrogénase.'),
('INFLAM', 'BPA_URINE',       NULL,  2,    NULL,  2,     NULL,       'discriminant', 'BPA >2 µg/L = perturbateur endocrinien. ↑ stress oxydatif.'),
('INFLAM', 'OCHRATOXIN',      NULL,  0.5,  NULL,  0.5,   NULL,       'discriminant', 'Ochratoxine A >0.5 µg/L = mycotoxine. ↑ stress oxydatif rénal.'),
('INFLAM', 'HIPPURATE',       NULL,  50,   NULL,  50,    NULL,       'discriminant', 'Acide hippurique >50 = exposition solvants organiques.'),
('INFLAM', 'VITAMIN_C',       NULL,  8,    NULL,  8,     NULL,       'discriminant', 'Vit C <8 mg/L = carence. Cofacteur D5D/D6D, antioxydant. Synergie vitamine E.'),
-- Enrichissement voie leak pour DYSBIOSE (discriminants avancés)
('DYSBIOSE', 'I_FABP',        NULL,  2000,  NULL,  2000,  NULL,       'discriminant', 'Souffrance entérocytaire >2000 pg/mL'),
('DYSBIOSE', 'LBP',           NULL,  10,    NULL,  10,    NULL,       'discriminant', 'Translocation LPS >10 µg/mL')
ON CONFLICT (bottleneck_id, biomarker_id) DO NOTHING;
