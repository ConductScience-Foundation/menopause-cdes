# Open Menopause Data Elements

A working first draft of menopause common data elements: standard questions with fixed allowed answers, so studies,
clinics and health systems record menopause the same way and their data can be combined.

Version 0.4.1. Status: working draft for comment. Nothing here is validated for clinical use.

Browse it: https://conductscience-foundation.github.io/menopause-cdes/

## What is here

| Folder | Holds |
| --- | --- |
| `elements/` | One file per data element: definition, version, question, allowed answers, codes, tier, how often to collect, source and license |
| `coverage/` | Every concept NIH's notice names, mapped to the elements that answer it |
| `exports/` | The elements as REDCap data dictionaries (English and Spanish), FHIR R4 (Questionnaire, CodeSystems, ValueSets), CSV and JSON |
| `translations/` | Spanish wording for the core and the health center module, each entry marked official or draft |
| `evidence/` | How often menopause questionnaires appear in papers and trials, how public studies record the same facts, where midlife women live relative to research and health centers, and 12 NHANES cycles pooled onto the core set |
| `site/` | The browser for all of the above, and Check a study, which maps a study's data dictionary to the core set in the browser |

The elements come in three tiers, following NIH's Request for Information NOT-OD-26-111
(https://grants.nih.gov/grants/guide/notice-files/NOT-OD-26-111.html): core (always collected), supplemental (by study
aim) and exploratory (new technology and emerging measures).

## Computed elements

Menopause stage (STRAW+10), menopause type, age at menopause, years since menopause and the age convention
(`mcde-k01` to `mcde-k07`) are worked out from the answers by `site/js/stage.js`, which the site's calculator runs. The
REDCap data dictionary lists them as read-only fields; fill them from a REDCap data export with
`node scripts/redcap_fill.mjs export.csv --as-of YYYY-MM > computed.csv`.

## Wording and codes

Questions use public domain US government wording, wording whose holder states free use, or plain wording written for
this project. Licensed questionnaires are named and cited with their license status; their items are not reproduced.
Every LOINC, SNOMED CT, UMLS, RxNorm, ICD-10-CM and CDC Race and Ethnicity code was looked up in its source before it
was added. See `LICENSES/THIRD-PARTY.md`.

## License

Data and text: Creative Commons Attribution 4.0 (`LICENSES/CC-BY-4.0.txt`). Code: Apache License 2.0 (`LICENSE`).
Codes from LOINC, SNOMED CT and UMLS remain under their own terms, listed in `LICENSES/THIRD-PARTY.md`.

## Check and rebuild

```sh
py -3.12 scripts/build.py        # regenerate exports and the site bundle from elements/
py -3.12 scripts/check.py        # schema, wording, exports, FHIR structure, calculator tests, PubMed IDs, pages
```

`scripts/check_codes.py` re-checks every code against a local UMLS release (set `MCDE_UMLS_META`). The HL7 FHIR
validator runs inside `scripts/check.py` when `MCDE_FHIR_VALIDATOR` points to `validator_cli.jar` (and `MCDE_JAVA` to
Java if it is not on the path); without them the check reports SKIP.

Exports and the site data carry the version, so after changing `VERSION` run `scripts/build.py` and `scripts/check.py`
before tagging. The site is served by GitHub Pages from the `gh-pages` branch, which holds `site/` as its root. Publish a release with
`git subtree split --prefix site -b gh-pages && git push -f origin gh-pages`, then delete the local `gh-pages` branch.

## Contributing

Open an issue to suggest an element, a change to wording or answers, a code, or a public study to add to the evidence.
How changes are decided, versioned and checked: `GOVERNANCE.md`.

Maintained by ConductScience.
