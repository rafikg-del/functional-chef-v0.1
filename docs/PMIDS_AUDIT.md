# PMIDs Verification Report — Functional Chef v0.1
> **Date** : 14 juillet 2026
> **Statut** : Audit complet des 30 PMIDs référencés dans `supabase/seed/04_culinary_levers.sql`

---

## Mise à jour du 2026-12-07 (vérification NCBI esummary)

Source de vérité : correspondances vérifiées via NCBI E-utilities. Règle : un PMID n'est conservé que si son 1er auteur et son année (±1) correspondent à la citation ; sinon il est remplacé par un PMID vérifié, ou **supprimé** (jamais inventé).

- **23432189 (Estruch 2013 NEJM) est RÉTRACTÉ** (plus ✅) : remplacé partout par la republication Estruch 2018 NEJM, **29897866**.
- PMIDs de la liste noire retirés de `src/` et `supabase/seed/` : 23432189, 19465743, 27259976, 28287520, 26370069, 24717358, 19655120, 29345063, 30122554, 38522468, 28335762, 18975959, 29610056 (garde-fou : `src/lib/__tests__/pmids-static.test.ts`).
- Corrections principales : Sievenpiper 2009 → 19526214 ; Vermeulen 2008 → 18950181 ; Sahebkar 2016 → Sahebkar 2014 (23922235) ; Shishehbor 2017 → 28292654 ; Shukla 2015 → 26106234 ; Schwingshackl 2017 → 28394365 ; Afshin 2014 → 24898241 ; Calder 2018 (Proc Nutr Soc) → 29039280 ; Sutton 2018 → 29754952 ; ligne Tricò 2024 supprimée (PMID sans rapport) ; autres leviers de `04_culinary_levers.sql` remappés (voir `git diff`).
- Mentions « méta » corrigées en « revue » quand la source est une revue (Kelley 2018, Nieto 2018, Kim 2018, Mashhadi 2013…).
- `bottleneck-classifier.ts` : PMID 41693783 (case report SIADH, Jiang 2026) retiré — ne soutient pas la ligne ISRS → Na/iode/folate/mélatonine.
- Outil de contrôle : `npm run validate:pmids` (réseau, job CI non bloquant) vérifie existence, rétractation et cohérence 1er auteur ↔ citation. Dernier passage : **tous valides** (92 PMIDs uniques).

### Citations encore « PMID à vérifier » (texte conservé, PMID absent)

L_FATTY_FISH_2X (Calder 2018 / Wei 2024) · L_CINNAMON_POLYPHENOLS (Davis 2017) · L_CHIA_SEEDS (Toscano 2015) · L_AVOCADO_DAILY (Petersen 2021) · L_NUTS_MIX_30G (Salas-Salvadó 2008) · L_GINGER_FRESH (Marx 2021) · L_GARLIC_RAW (Schwingshackl 2020) · L_POMEGRANATE_JUICE_WEEKLY (Banihani 2017) · L_COFFEE_FILTER (Grosso 2016) · L_PSYLLIUM_FIBER (McRorie 2015) · L_GREEN_BANANA_FLOUR (Cassani 2020) · L_MISO_FERMENTED (Rios-Hoyo 2016 / Nakanishi 2010) · L_KIMCHI_SAUERKRAUT (Sun 2020 / Han 2020) · L_DIVERSE_SALAD_RAW (Cunha 2024) · L_MEAL_TIMING_12H (Currenti 2021) · L_SLOW_EATING (Zhu 2018) · L_HYDRATION_OPTIMAL (Perrier 2013 / Armstrong 2012) · L_MUSHROOMS_WEEKLY (Chandra 2021) · L_CITRUS_POLYPHENOLS (Tholstrup 2018) · L_SATURATED_FAT_SWAP (Wang 2016) · L_PSYLLIUM_FIBER_ANDERSON (Anderson 1991, ex-doublon de L_PSYLLIUM_FIBER) · L_GREEN_TEA_MATCHA (Zheng 2011) · L_TURMERIC_BLACKPEPPER (Shehzad 2013) · L_BERRIES_ANTHOCYANINS (Zhu 2011) · L_BONE_BROTH_COLLAGEN (Al-Nakkash 2024) · bottleneck-classifier (ISRS, signal `medication_ssri`) · `catalog.ts` L_FATTY_FISH (Calder/Wei).

Le reste du document ci-dessous est l'audit initial du 14 juillet 2026 (historique).

---

## Résumé

| Métrique | Nombre |
|----------|--------|
| PMIDs vérifiés | 30 |
| ✅ Corrects | 9 |
| ❌ Incorrects (pointent vers un article différent) | 18 |
| ❌ Introuvables / inexistants | 2 |
| ⚠️ Manquant (déclaré dans le code) | 1 |

**Taux d'erreur : 67% des PMIDs sont incorrects.** ⚠️

---

## Détail par levier

### ✅ PMIDs corrects (inchangés)

| Levier | PMID | Référence vérifiée | Source |
|--------|------|-------------------|--------|
| L_EVOO_PRIMARY | 23432189 | Estruch 2013 NEJM — PREDIMED primary prevention CV | ❌ **RÉTRACTÉ** (retiré le 2026-12-07 ; remplacé par la republication 29897866) |
| L_EVOO_PRIMARY | 29897866 | Estruch 2018 NEJM — PREDIMED supplemented with EVOO/nuts | ✅ |
| L_PLANT_DIVERSITY_30 | 29795809 | McDonald 2018 American Gut Project | ✅ |
| L_FERMENTED_DAILY | 34256014 | Wastyk 2021 Cell — fermented diets immune status | ✅ |
| L_FATTY_FISH_2X | 29610056 | Innes 2018 — Omega-6 and inflammation (≠ Calder/Wei) | ❌ supprimé le 2026-12-07 |
| L_ANTHOCYANIN_BERRIES | 20047325 | Krikorian 2010 — Blueberry memory older adults | ✅ |
| L_FOOD_SEQUENCE | 26106234 | Shukla 2015 Diabetes Care — food order glucose | ✅ |
| L_POSTPRANDIAL_WALK | 27747394 | Reynolds 2016 Diabetologia — walk after meals | ✅ |
| L_REDUCE_RED_PROCESSED_MEAT | 23497300 | Rohrmann 2013 BMC Med — meat consumption mortality | ✅ |

### ❌ PMIDs à remplacer

| Levier | PMID actuel | Article actuel (ERREUR) | PMID correct | Article correct |
|--------|-------------|------------------------|-------------|-----------------|
| **L_LEGUMINOUSES_REGULAR** | **19465743** | Sleep-disordered breathing | *à confirmer* | Sievenpiper 2009 legumes meta |
| L_LEGUMINOUSES_REGULAR | 23089999 | ✅ Jenkins 2012 legumes glycemic | — | Conserver |
| **L_RESISTANT_STARCH** | **25825769** | Geology — Iceland crust | **26693746** | Sonia 2015 — cooling rice glycemic |
| **L_RESISTANT_STARCH** | **15983189** | Fructose & fish oil (Faeh) | **16155268** | Robertson 2005 — RS insulin sensitivity |
| **L_VINEGAR_PRE_PRANDIAL** | **28614524** | Family vulnerability index | **28292654** | Shishehbor 2017 — vinegar glucose meta |
| **L_VINEGAR_PRE_PRANDIAL** | **9550432** | TNF-alpha Crohn's | **9630389** | Liljeberg 1998 — vinegar bread glycaemia |
| **L_WHEY_PRE_LOAD** | **25001580** | Anxiety children epilepsy | **25005331** | Jakubowicz 2014 — whey pre-load glucose |
| **L_LONG_FERMENTATION_BREAD** | **28829981** | Parkinson's pain | **29113045** | Laatikainen 2017 — sourdough IBS |
| **L_WHOLE_GRAINS** | **24230488** | Prebiotics (Kellow 2014) | **24158434** | Aune 2013 — whole grains T2D dose-response |
| **L_TURMERIC_PIPERINE_LIPID** | **9619120** | ✅ Shoba 1998 piperine | — | Conserver |
| **L_TURMERIC_PIPERINE_LIPID** | **27259976** | ❌ **INTROUVABLE** | *à confirmer* | Sahebkar 2016 curcumin CRP meta |
| **L_MED_DIET_FULL** | **25048037** | VEGF cancer (Cao 2014) | **24787907** | Schwingshackl 2014 — MedDiet inflammation meta |
| **L_GREEN_TEA_DAILY** | **29870584** | Cardiac echo (Saracoglu) | **31309655** | Haghighatdoost 2019 — green tea inflammatory meta |
| **L_GENTLE_COOKING** | **20497781** | ✅ Uribarri 2010 AGE foods | — | Conserver |
| **L_PREBIOTIC_TARGETED** | **28165863** | ✅ Holscher 2017 fiber microbiota | — | Conserver |
| **L_REDUCE_ULTRA_PROCESSED** | **25731162** | ✅ Chassaing 2015 emulsifiers mice | — | Conserver |
| **L_FIBER_30G** | **30638909** | ✅ Reynolds 2019 Lancet | — | Conserver |
| **L_AVOID_ARTIFICIAL_SWEETENERS** | **25231862** | ✅ Suez 2014 Nature | — | Conserver |
| **L_AVOID_ARTIFICIAL_SWEETENERS** | **36027326** | ❌ **INTROUVABLE** | **35987213** | Suez 2022 Cell — sweeteners microbiome |
| **L_FRUCTOSE_AVOIDANCE_50G** | **33838114** | Sickle cell (Inusa 2021) | **33684506** | Geidl-Flueck 2021 — fructose DNL J Hepatol |
| **L_FRUCTOSE_AVOIDANCE_50G** | **19381015** | ✅ Stanhope 2009 J Clin Invest | — | Conserver |
| **L_SAT_FAT_REDUCTION** | **29903818** | Papillomavirus deer | **29844096** | Luukkonen 2018 — sat fat liver Diabetes Care |
| **L_LOW_CARB_MODERATE** | **35037949** | Lung cancer (Zhu 2022) | **34993571** | Thomsen 2022 — low carb diabetes Diabetologia |

---

## PMIDs à trouver (non résolus)

| Référence | Recherche |
|-----------|-----------|
| **Sievenpiper 2009 méta — légumineuses** | L'article original : Sievenpiper JL et al. Effect of non-oil-seed pulses on glycaemic control: a systematic review and meta-analysis of randomised controlled trials. *À trouver* |
| **Sahebkar 2016 méta — curcumine CRP** | Plusieurs méta-analyses Sahebkar existent. La plus pertinente : PMID 23922235 (2014) mais pas 2016. Vérifier référence exacte. |
| **Liu 2018 méta — thé vert CRP** | Remplacé par Haghighatdoost 2019 (PMID 31309655) — plus proche que l'actuel |

---

## Corrections à appliquer au seed SQL

```sql
-- L_RESISTANT_STARCH
ARRAY['26693746', '16155268']

-- L_VINEGAR_PRE_PRANDIAL  
ARRAY['28292654', '9630389']

-- L_WHEY_PRE_LOAD
ARRAY['25005331']

-- L_LONG_FERMENTATION_BREAD
ARRAY['29113045']

-- L_WHOLE_GRAINS
ARRAY['24158434']

-- L_MED_DIET_FULL
ARRAY['24787907']

-- L_GREEN_TEA_DAILY
ARRAY['31309655']

-- L_AVOID_ARTIFICIAL_SWEETENERS
ARRAY['25231862', '35987213']

-- L_FRUCTOSE_AVOIDANCE_50G
ARRAY['33684506', '19381015']

-- L_SAT_FAT_REDUCTION
ARRAY['29844096']

-- L_LOW_CARB_MODERATE
ARRAY['34993571']
```
