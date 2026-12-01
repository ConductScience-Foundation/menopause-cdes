# Changelog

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
