# Changelog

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
