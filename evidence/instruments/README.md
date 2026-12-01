# Questionnaire counts

Release 0.1.0. Retrieved 2026-11-30.

How often 11 menopause questionnaires appear in PubMed papers and ClinicalTrials.gov trials, how many of those hits
truly use the questionnaire, and how many of the questionnaires each menopause symptom trial uses. Seven are named in
NIH's Request for Information NOT-OD-26-111 (https://grants.nih.gov/grants/guide/notice-files/NOT-OD-26-111.html);
four more are in common use. Licensed questionnaires are named only; no items are reproduced.

## Results

| Questionnaire | Papers, all years | Papers, 2021 to 2025 | Trials naming it | True use, papers | True use, trials |
| --- | ---: | ---: | ---: | ---: | ---: |
| Female Sexual Function Index | 4,008 | 1,793 | 989 | 18 of 20 | 20 of 20 |
| Menopause Rating Scale | 742 | 318 | 191 | 20 of 20 | 20 of 20 |
| Kupperman Index | 683 | 167 | 67 | 20 of 20 | 19 of 20 |
| Female Sexual Distress Scale (FSDS, FSDS-R) | 561 | 245 | 158 | 19 of 20 | 20 of 20 |
| Menopause-Specific Quality of Life Questionnaire | 448 | 174 | 193 | 20 of 20 | 20 of 20 |
| Greene Climacteric Scale | 269 | 67 | 64 | 20 of 20 | 20 of 20 |
| Hot flash diary or Hot Flash Score | 151 | 18 | 89 | 19 of 20 | 20 of 20 |
| Women's Health Questionnaire | 142 | 28 | 31 | 18 of 20 | 19 of 20 |
| Hot Flash Related Daily Interference Scale | 74 | 22 | 98 | 17 of 20 | 20 of 20 |
| Utian Quality of Life Scale | 66 | 20 | 15 | 17 of 20 | 14 of 15 |
| Day-to-Day Impact of Vaginal Aging questionnaire | 42 | 26 | 22 | 20 of 20 | 20 of 20 |

Of 602 menopause symptom trials with outcome measures, 306 name none of the 11
questionnaires, 188 name one, 85 name two and 23 name three or more. The 296 that name at least one use
43 different combinations. FSFI and FSDS counts include sexual health studies outside menopause.

## Sources and queries

- PubMed, through NCBI E-utilities (https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi): the query in the
  title and abstract field, all years, and once per year with `AND <year>[dp]` for 1975 to 2026. Requests send
  `tool=menopause-cdes` and no email.
- ClinicalTrials.gov API version 2 (https://clinicaltrials.gov/api/v2/studies): `query.outc` (outcome measures) with
  the trial query, all pages of 1,000.
- Menopause symptom trials: `query.cond` = `"hot flashes" OR "hot flushes" OR "vasomotor symptoms" OR "menopausal symptoms" OR "climacteric symptoms" OR "genitourinary syndrome of menopause" OR "vulvovaginal atrophy" OR perimenopause OR menopause` and `query.term` =
  `AREA[StudyType]INTERVENTIONAL` (1,867 studies). A trial counts as a symptom trial when one of its listed
  conditions matches `hot fl|vasomotor|menopaus\w* symptom|climacteric|menopaus(e|al) syndrome|menopause related condition|genitourinary syndrome|vulvovaginal atrophy|vaginal atrophy|atrophic vagin|vaginal dryness|night sweat|perimenopausal (disorder|symptom|syndrome|depression)|postmenopausal symptom` (618 trials, 602 with outcome measures); the search alone
  also returns bone, metabolic and drug-level studies. Its outcome titles and descriptions are matched against each
  questionnaire's pattern in `instruments.json`.

| Questionnaire | In the RFI | PubMed query | ClinicalTrials.gov `query.outc` |
| --- | --- | --- | --- |
| MENQOL | Yes | `MENQOL[tiab] OR "Menopause-Specific Quality of Life Questionnaire"[tiab]` | `MENQOL OR "Menopause-Specific Quality of Life Questionnaire"` |
| MRS | Yes | `"Menopause Rating Scale"[tiab] OR "Menopausal Rating Scale"[tiab]` | `"Menopause Rating Scale" OR "Menopausal Rating Scale"` |
| Greene | Yes | `"Greene Climacteric"[tiab] OR "Greene's Climacteric"[tiab] OR ("Greene scale"[tiab] AND (menopaus*[tiab] OR climacteric[tiab]))` | `"Greene Climacteric" OR "Greene's Climacteric" OR "Greene scale"` |
| HFRDIS | Yes | `HFRDIS[tiab] OR "Hot Flash Related Daily Interference"[tiab] OR "Hot Flush Related Daily Interference"[tiab] OR "hot flash interference"[tiab] OR "hot flush interference"[tiab]` | `HFRDIS OR "Hot Flash Related Daily Interference" OR "Hot Flush Related Daily Interference" OR "hot flash interference" OR "hot flush interference"` |
| FSFI | Yes | `FSFI[tiab] OR "Female Sexual Function Index"[tiab]` | `FSFI OR "Female Sexual Function Index"` |
| FSDS | Yes | `FSDS[tiab] OR FSDS-R[tiab] OR "Female Sexual Distress Scale"[tiab]` | `FSDS OR "FSDS-R" OR "Female Sexual Distress Scale"` |
| DIVA | Yes | `"Day-to-Day Impact of Vaginal Aging"[tiab] OR (DIVA[tiab] AND ("vaginal aging"[tiab] OR vaginal[tiab] OR vulvovaginal[tiab] OR menopaus*[tiab]))` | `"Day-to-Day Impact of Vaginal Aging" OR (DIVA AND (vaginal OR vulvovaginal OR menopause))` |
| Kupperman | No | `Kupperman[tiab] OR "Kuppermann index"[tiab] OR "Kuppermann menopausal"[tiab] OR "Kuppermann score"[tiab]` | `Kupperman OR "Kuppermann index" OR "Kuppermann menopausal" OR "Kuppermann score"` |
| Hot flash diary | No | `"hot flash diary"[tiab] OR "hot flash diaries"[tiab] OR "hot flush diary"[tiab] OR "hot flush diaries"[tiab] OR "hot flash score"[tiab] OR "hot flush score"[tiab] OR "hot flash composite score"[tiab] OR "hot flush composite score"[tiab]` | `"hot flash diary" OR "hot flash diaries" OR "hot flush diary" OR "hot flush diaries" OR "hot flash score" OR "hot flush score" OR "hot flash composite score" OR "hot flush composite score"` |
| WHQ | No | `"Women's Health Questionnaire"[tiab] OR "Womens Health Questionnaire"[tiab]` | `"Women's Health Questionnaire" OR "Womens Health Questionnaire"` |
| Utian QoL | No | `"Utian Quality of Life"[tiab] OR UQOL[tiab]` | `"Utian Quality of Life" OR UQOL OR Utian` |

## Spot-check

For each questionnaire and source, 20 hits were drawn at random (seed 20261130; all 15 Utian trials) and read on
2026-11-30: the PubMed title and abstract, or the trial's outcome measures. Verdicts: `use` (the paper or trial gives,
scores, translates, tests or pools the questionnaire), `mention` (names it in passing), `other` (the match is a
different thing, such as "FSDs" for functional somatic disorders) and `unclear` (the text does not say). Of
435 hits, 420 were `use`: 208 of 220 papers and 212 of 215 trials.

## Files

| File | Rows | Holds |
| --- | ---: | --- |
| `instruments.json` | 11 | Names, RFI status, PubMed and ClinicalTrials.gov queries, outcome-text pattern |
| `pubmed_by_year.csv` | 572 | Papers per questionnaire and year, 1975 to 2026 (2026 to 30 November) |
| `summary.json` | 11 | Totals, trials, spot-check counts and the symptom trial distribution |
| `spotcheck.csv` | 435 | Every spot-check verdict with a short note; abstracts are not copied |
| `symptom_trials.csv` | 1,867 | Every trial the condition search returned: start year, symptom condition (1 or 0), outcome count, questionnaires named |
| `cache/pubmed.jsonl` | 594 | Every PubMed answer with its exact query and retrieval date |
| `cache/ctgov.jsonl.gz` | 12 | Every ClinicalTrials.gov answer (trial id, title, start, conditions, outcomes) with its query and date |

## Rebuild

```
py -3.12 scripts/evidence/instruments.py build      # outputs from the cache: same files every time
py -3.12 scripts/evidence/page.py                   # the evidence page
```

`instruments.py pubmed`, `ctgov` and `trials` with `--refresh` query the sources again (set `NCBI_API_KEY` to go
faster); `sample --sheet <file outside the repository>` writes the reading sheet for a new spot-check.
