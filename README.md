# Open Menopause Data Elements

A working first draft of menopause common data elements: standard questions with fixed allowed answers, so studies,
clinics and health systems record menopause the same way and their data can be combined.

Version 0.0.1. Status: draft in progress. Nothing here is validated for clinical use.

## What is here

| Folder | Holds |
| --- | --- |
| `elements/` | One file per data element: question, allowed answers, codes, tier, how often to collect, source and license |
| `exports/` | The elements as a REDCap data dictionary, a FHIR R4 Questionnaire, CSV and JSON |
| `evidence/` | How often menopause questionnaires appear in papers and trials, how public studies record the same facts, and where midlife women live relative to research and health centers |
| `site/` | The browser for all of the above |

The elements come in three tiers, following NIH's Request for Information NOT-OD-26-111
(https://grants.nih.gov/grants/guide/notice-files/NOT-OD-26-111.html): core (always collected), supplemental (by study
aim) and exploratory (new technology and emerging measures).

## Wording and codes

Questions use public domain US government wording, wording whose holder states free use, or plain wording written for
this project. Licensed questionnaires are named and cited with their license status; their items are not reproduced.
Every LOINC, SNOMED CT and UMLS code was looked up in its source before it was added. See `LICENSES/THIRD-PARTY.md`.

## License

Data and text: Creative Commons Attribution 4.0 (`LICENSES/CC-BY-4.0.txt`). Code: Apache License 2.0 (`LICENSE`).
Codes from LOINC, SNOMED CT and UMLS remain under their own terms, listed in `LICENSES/THIRD-PARTY.md`.

## Contributing

Open an issue to suggest an element, a change to wording or answers, a code, or a public study to add to the evidence.

Maintained by ConductScience.
