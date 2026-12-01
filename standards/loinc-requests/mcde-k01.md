# Draft request: menopause stage by STRAW+10 (mcde-k01)

Status: draft, not submitted.

## Proposed term

| Part | Proposal |
| --- | --- |
| Component | Menopause stage.STRAW+10 |
| Property | Find |
| Time | Pt |
| System | ^Patient |
| Scale | Nom |
| Method | (none) |
| Long name (suggested) | Menopause stage by STRAW+10 bleeding criteria |

## What it records

The stage worked out from answers about periods, surgery and treatments (`site/js/stage.js`), not asked directly. It
also records when bleeding cannot be used for staging and when answers are missing.

## Answers (a new answer list)

1. Reproductive (STRAW+10 -5 to -3a)
2. Early menopausal transition (-2)
3. Late menopausal transition (-1)
4. Early postmenopause (+1b), 1 to 2 years after the final period
5. Early postmenopause (+1c), 2 to 5 years after the final period
6. Early or late postmenopause (+1c or +2), 5 to 8 years after the final period
7. Late postmenopause (+2), 8 or more years after the final period
8. Postmenopause, time since final period not known
9. Postmenopause after removal of both ovaries
10. Cannot be determined from bleeding
11. Not enough answers

Answers 1 to 9 already carry SNOMED CT menopausal state codes in the element file.

## Why it is needed

STRAW+10 stages reproductive aging from bleeding patterns (Harlow SD et al., Menopause, 2012, PubMed 22343510).
LOINC has terms for cause of menopause (63891-6) and age at menopause (42802-9) but none for the stage, so studies
record it in local codes.

## Searched

UMLS 2026AA (LOINC and SNOMED CT names), 2026-12-01, for STRAW, menopause stage and reproductive aging; no term
found.

## Before submitting

Agree the answer list with STRAW+10 users: answer 6 groups +1c and +2 because bleeding answers alone cannot split them.
