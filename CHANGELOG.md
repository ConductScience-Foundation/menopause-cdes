# Changelog

## 0.6.1, 2026-12-01

- Check a study says "same answer codes" and "different answer codes", which is what it compares: a variable with the
  same question but other codes (1 = Yes, 2 = No) gets a proposed recode. The pooled NHANES page, which compares
  meaning, is unchanged.
- The cohort table gives the hand check as matched variables found to ask the same question, of those checked (WHI 12
  of 14, MESA 11 of 12, CARDIA 8 of 9, SWAN 2 of 4), and notes that the matcher was tuned partly on a few variables
  from each cohort.

## 0.6.0, 2026-12-01

- New core `mcde-c22`, age at the last period (NHANES RHQ060, public domain), asked only when there was no period in
  12 months and its month is not known. With only an age, a surgery or hormone start 2 or more years later counts as
  after the final period. Core: 32 questions and 9 computed values.
- Age floor: before age 40, a cycle change, a 60-day gap or 12 months without periods is not given a STRAW+10 stage
  (new reason 10, "Periods changed or stopped before age 40"; STRAW+10, PMID 22343510, says primary ovarian
  insufficiency does not fit its model). A natural cause
  named before 40 keeps its type and age, flagged as before 40.
- Periods stopped for another or unknown reason are staged from bleeding with type "undetermined" when the surgery and
  hormone questions are answered.
- Low-dose vaginal estrogen alone no longer blocks reading bleeding (PMID 25327484, 32852449).
- Periods stopped after chemotherapy or radiation: after 24 months without a period, type "After chemotherapy or radiation, by convention" with the
  age at the last period. The 24 months is this project's convention, labeled as one (PMID 28632729, 20564648,
  34315890).
- `mcde-k07`, the Nurses' Health Study age convention (PMID 20051955, 23390532), now covers any woman whose status
  bleeding cannot show, and notes when smoking was not recorded.
- Eleven months since the last period counts as 12 at month resolution, so stage boundaries match years 2, 5 and 8.
- Pooled NHANES 0.3.0 rerun: women 55 to 59 who cannot be staged 37.4% (was 36.3%), 94.0% of them because of a
  hysterectomy or hormone therapy.
- Check a study knows c22 (NHANES RHQ060) and reports 32 core questions; whole-cohort results now show as a table on
  the page.

## 0.5.0, 2026-12-01

- Stage rules respect the order of events: ovaries removed, a hysterectomy or hormone therapy begun 12 months or more
  after the last period leave a natural menopause in place. Hormonal birth control (new core `mcde-c21`) blocks staging
  whatever the bleeding. Periods stopped by chemotherapy, radiation or medicines are not called menopause, since they
  can return (STRAW+10). "Other" or "Don't know" as the cause is no longer read as natural. New computed `mcde-k07`:
  postmenopausal by the Nurses' Health Study age convention (PMID 20051955), reported apart from the stage. Every case
  is a named test.
- Core: 31 questions and 9 computed values. New `mcde-c20` (age at first hormone therapy) and `c21`; `mcde-c09` adds
  past use; `mcde-c12` counts hot flashes over the past 7 days. Moved to core, ids kept: `mcde-s16`, `s17`, `s48`,
  `s49`, `s50`, `s130` (days of bleeding, flow, height, weight, BMI, stress). Branching: cycle, bleeding-day and flow
  questions show only after a period in the past 12 months.
- `scripts/redcap_fill.mjs` fills stage, type, age at menopause and years since menopause into a REDCap export, using
  `site/js/stage.js`.
- Reading grade counts each question's answer list as well as its stem; core highest 10.2, median 5.3.
- Pooled NHANES rerun with the new rules; the page says the Sprague 2012 check covers hormone pills, her age groups and
  1999 to 2010.
- Every element has a definition and its own version (all 1.0.0); rules in `GOVERNANCE.md`. FHIR: a CodeSystem and
  ValueSet for every answer list, published at their canonical URLs under `fhir/`; month and year items, never a day;
  FHIRPath calculations for simple computed values; 0 errors in the HL7 FHIR validator 7.0.8, now part of
  `scripts/check.py`. LOINC status recorded (4 TRIAL). New codes: 14 ICD-10-CM, 4 RxNorm, 7 CDC Race and Ethnicity;
  367 codes in all. 94 links to existing NIH CDE Repository elements on 68 elements. LOINC term request drafts in
  `standards/loinc-requests/` (not submitted).
- Health center module (`mcde-s170` to `s176`): language, interpreter need, insurance, income as a percent of the
  poverty guideline, household size, sexual orientation, transgender status. Spanish for the core: official Pfizer
  Spanish for the PHQ-2 and GAD-2, the rest drafts marked as not yet cognitively tested; Spanish FHIR translations and
  a Spanish REDCap dictionary.
- Check a study: matcher 0.3.0. On the whole public data dictionaries of 4 cohorts it was not tuned on (10,147
  variables), 53 of 73 suggestions were right, 13 on the topic and 7 wrong (0.2.0: 54 of 121, 48 and 19). Cohort
  results for WHI, MESA, CARDIA and SWAN's dbGaP subset in `site/check/cohorts.json`; every test file and answer key in
  `site/check/test-sets.json`. Related collections, including DiscoverWHR, in `docs/related-cde-collections.md`.
- Rodent counterparts no longer name products.

## 0.4.1, 2026-12-01

- Check a study: weak matches sit under "Show weak matches" and no longer appear by default. Matching weighs words
  about periods, menopause, the uterus, ovaries and hormones more, and an age element needs an age word. Scored once on
  a fresh set of 6 public dbGaP data dictionaries from 5 studies it had never seen: 4 of 4 known matches found, none
  wrong (a small set). The earlier held-out test (182 of 205 found, 3.7% wrong) stays in `site/check/accuracy.json`.

## 0.4.0, 2026-12-01

- NIH topics (`coverage/notice-concepts.json`, `site/coverage.html`): all 234 concepts named in NOT-OD-26-111's
  Information Requested, word for word, each mapped to elements (202), to the response (30) or left out with a reason
  (2). `scripts/check.py` fails if a concept is unmapped.
- 25 new elements (199 in all: 31 core, 141 supplemental, 27 exploratory), for concepts the notice names that had none,
  including compounded hormone therapy, free testosterone, occupation and exposures, body image, joint pain, chronic
  stress and military sexual trauma. `mcde-s11` is relabeled to the notice's term, polyendocrine metabolic ovarian
  syndrome (formerly polycystic ovary syndrome).
- NHIS 2025: the menopause items NHIS asked in 2025 are a new module (`mcde-s139` to `mcde-s141`); `mcde-c02`, `c06`,
  `c07`, `c08` and `c09` cite their NHIS counterparts. `mcde-c02` is word for word NHIS item MNPPD12M_A.
- Daily check-in follows FDA's hot flash diary (January 2003 draft guidance, public domain): mild, moderate and severe
  counts (`mcde-x01a` to `x01c`, FDA's definitions as help), moderate plus severe (`x01d`) and the daily severity score
  (`x01e`). `mcde-x01` (total) and `mcde-x02` (worst) are now computed from the counts. Field names changed.
- Codes: 52 added after UMLS lookup; every element without a code says what was searched.
- Reading level: each question shows its Flesch-Kincaid grade; the core set's highest is 9.3, its median 5.4.
- New downloads: answer lists as FHIR ValueSets, and a short survey module (`mcde-c02`, `c03`, `c07`, `c08`, `c09`,
  `c13`) for national surveys.

## 0.3.0, 2026-11-30

- Check a study (`site/check/`): drop in a REDCap data dictionary, a dbGaP variable list or a CSV of variables, and see
  which of the 24 core questions it already collects, with the same or different answers, plus a mapping file and a
  REDCap file of the missing core questions. The file is read in the browser and never sent anywhere. On a held-out
  answer key it found 182 of 205 known matches (88.8%), with 7 of 189 suggestions wrong (3.7%); see
  `site/check/accuracy.json`.
- Pooled NHANES (`evidence/pooled/`, `site/pooled/`): 12 public NHANES cycles, 1999-2000 to August 2021-August 2023,
  mapped onto the core set for 21,176 women aged 40 and over, with the stage from the same calculator. A grid shows
  which core elements each cycle can fill. Survey-weighted hormone pill or patch use in women 50 to 64 falls from 39.8%
  in 1999-2000 to 7.2% in 2007-2008; the series matches every published estimate in Sprague and colleagues, Obstet
  Gynecol 2012 (PMID 22914469), within its 95% intervals.
- Site navigation links both pages; `scripts/check.py` runs their tests.

## 0.2.0, 2026-11-30

- REDCap: each month-and-year question (`mcde-c01` birth, `mcde-c03` last period) is now two fields, `_month` (a list
  of months) and `_year` (a whole number), so no day-level date is collected. Field names changed from 0.1.0.
- README: the computed elements (`mcde-k01` to `mcde-k04`) come from `site/js/stage.js`; REDCap and other tools that
  import the data dictionary carry the questions and leave these out.

## 0.1.0, 2026-11-30

- 174 draft data elements: 31 core (19 questions and 6 computed values, among them menopause stage by STRAW+10), 122
  supplemental and 21 exploratory. 12 licensed questionnaires are named and cited, not reproduced. 24 elements show
  their rodent counterpart.
- 262 LOINC, SNOMED CT and UMLS codes, each looked up in UMLS 2026AA and re-checked by `scripts/check_codes.py`.
- Exports: REDCap data dictionary, FHIR R4 Questionnaires (one per tier; structural check, not HL7-validated), CSV
  catalog and JSON bundle.
- Evidence: PubMed and ClinicalTrials.gov counts for 11 menopause questionnaires with a spot-check of each query; menopause
  symptom trials by how many of them they use; the core elements across 12 NHANES cycles, PhenX and dbGaP variables.
- Reach: women aged 45 to 64, HRSA health center sites, rurality, CDC PLACES measures and NIH menopause projects for
  3,222 counties.
- Site: home, browse, element pages, a stage calculator, evidence, reach, downloads and about, published from `site/`
  with GitHub Pages. Checks: `py -3.12 scripts/check.py`.

## 0.0.1, 2026-11-30

- Repository started: README, licenses (CC BY 4.0 for data and text, Apache-2.0 for code), working instructions.
