# Governance

## Status

Draft for comment. Every element is a draft: none has been validated for clinical use, cognitively tested as a set,
or endorsed by NIH or a standards body.

## Steward

The repository maintainers (ConductScience) steward the elements, the exports and the site. There is no committee.

## Proposing a change

Open an issue at https://github.com/ConductScience-Foundation/menopause-cdes/issues to suggest an element, a change
to wording or answers, a code, a link to the NIH CDE Repository, or a study to add to the evidence. Say which element
(its id, such as `mcde-c02`) and why. Pull requests are welcome; they go through the release checks below. The
maintainers decide and say why in the issue.

## Ids and versions

Element ids are never reused or renamed. An element moved to another tier keeps its id.

Each element has its own version, `MAJOR.MINOR.PATCH`, in its file and in every export (catalog, JSON bundle, REDCap
field annotation, FHIR CodeSystem and ValueSet, and an extension on each FHIR Questionnaire item). All elements
started at 1.0.0 in the first release after 0.4.1.

- MAJOR: what is recorded changes, so data collected under two versions need a rule to pool: the meaning of the
  question, its time frame, an answer's value or meaning, the unit, the answer type, or how a computed element is
  worked out.
- MINOR: data collected under the earlier version stay valid: an answer added without changing the others, a code
  added, removed or corrected, a change to when the question is asked.
- PATCH: nothing about the data changes: wording, help, definitions or links.

The set as a whole has its own version in `VERSION`, and any element change changes it. Each release is listed in
`CHANGELOG.md`.

## Codes

A LOINC, SNOMED CT, RxNorm, ICD-10-CM or CDC Race and Ethnicity code is added only after it is looked up in its source,
and `verified_in` records where and when. LOINC term codes record their LOINC status (ACTIVE or TRIAL). An element
with no code says what was searched. Answer values are local codes, published as FHIR CodeSystems under the site's
URL; they are not registered with HL7 and have no OIDs.

## How a release is checked

1. `scripts/build.py` regenerates every export and the site data from `elements/`.
2. `scripts/check.py` must report 0 failed checks. It checks each element against `schema/element.schema.json`,
   branching, codes and their lookup records, licensed wording, the NIH topic map, translations, that exports match a
   fresh build, reading level, FHIR structure, the official HL7 FHIR validator on every FHIR file (set
   `MCDE_FHIR_VALIDATOR`; it says so when it cannot run), the stage calculator, PubMed citations and the site pages.
3. With a UMLS license, `scripts/check_codes.py` re-checks every code against a UMLS release.
4. `VERSION` and `CHANGELOG.md` are updated, the release is tagged, and `site/` is published to GitHub Pages.
