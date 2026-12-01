# Crosswalk

Release 0.1.0. Retrieved 2026-11-30 (dbGaP snapshot of 2026-09-21).

How public studies record the facts behind the core elements: every NHANES reproductive health questionnaire cycle
from 1999-2000 to August 2021-August 2023, two PhenX Toolkit protocols, and dbGaP study variables. Element ids follow
`elements/`; `crosswalk_by_element.json` holds each element's entries for its `crosswalk` field.

## Findings

- NHANES changed at least one question behind the core elements in 7 of its 11 cycles after
  1999-2000 (23 element and cycle changes, each with a note). In 2003-2004 menopause and hysterectomy became one
  answer to "why no period" (RHD042, code 7); in 2013-2014 they were split again (RHD043, codes 3 and 7) and "medical
  conditions or treatments" was removed. From 2007-2008 NHANES asks only whether both ovaries were removed (RHQ305),
  so removal of one ovary is no longer recorded. August 2021-August 2023 has no hormone therapy questions.
- PhenX asks the same facts another way: protocol 70501 asks about a period "within the last year" and the age at the
  last period; protocol 101101 asks whether periods "stopped permanently" and the age in six bands from "less than 35"
  to "55 or more". NHANES's band follow-up (RHQ070, to 2020) uses seven bands from "younger than 30" to "55 or older".
- dbGaP: 73 age at menopause variables in 30 studies use 48 names and 15 sets of special codes;
  37 do not say what menopause means. 101 menopausal status variables in 52 studies use
  42 answer sets.

## Sources

NHANES reproductive health questionnaire codebooks (CDC, public domain), one page per cycle:

| Cycle | File | Variables | Codebook |
| --- | --- | ---: | --- |
| 1999-2000 | `RHQ` | 111 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/1999/DataFiles/RHQ.htm |
| 2001-2002 | `RHQ_B` | 125 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2001/DataFiles/RHQ_B.htm |
| 2003-2004 | `RHQ_C` | 107 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2003/DataFiles/RHQ_C.htm |
| 2005-2006 | `RHQ_D` | 100 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2005/DataFiles/RHQ_D.htm |
| 2007-2008 | `RHQ_E` | 73 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2007/DataFiles/RHQ_E.htm |
| 2009-2010 | `RHQ_F` | 73 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2009/DataFiles/RHQ_F.htm |
| 2011-2012 | `RHQ_G` | 73 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2011/DataFiles/RHQ_G.htm |
| 2013-2014 | `RHQ_H` | 46 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2013/DataFiles/RHQ_H.htm |
| 2015-2016 | `RHQ_I` | 46 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2015/DataFiles/RHQ_I.htm |
| 2017-2018 | `RHQ_J` | 47 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/RHQ_J.htm |
| 2017-March 2020 (pre-pandemic) | `P_RHQ` | 32 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2017/DataFiles/P_RHQ.htm |
| August 2021-August 2023 | `RHQ_L` | 13 | https://wwwn.cdc.gov/Nchs/Data/Nhanes/Public/2021/DataFiles/RHQ_L.htm |

PhenX Toolkit protocols (wording kept because PhenX states free use):

| Protocol | Name | Page | DOI | Availability |
| --- | --- | --- | --- | --- |
| 70501 | Ovulation History | https://www.phenxtoolkit.org/protocols/view/70501 | https://doi.org/10.82568/phenx_toolkit/070501 | This protocol is freely available; permission not required for use. |
| 101101 | Menstrual History | https://www.phenxtoolkit.org/protocols/view/101101 | https://doi.org/10.82568/phenx_toolkit/101101 | This protocol is freely available; permission not required for use. |

dbGaP: a snapshot of dbGaP's public variable metadata (each study's public data dictionary: variable accession, name,
description, units, type and coded values) taken on 2026-09-21, 465,836 variables of
3,198 studies, read as two Parquet tables (`variables`, `studies`). The snapshot is not in this
repository; every matched variable is listed with a link to its live dbGaP page (https://www.ncbi.nlm.nih.gov/gap/).
No subject-level data were read. On 2026-11-30, 20 of 20 random reviewed rows matched the name and description on
their live page (`dbgap_live_check.csv`).

## Method

- NHANES: each codebook page is parsed for variable name, label, question text, target ages and answer codes.
  `crosswalk.py` maps each core element to its variables and compares each cycle with the one before. A change is a
  variable added or dropped, or a change in wording, answer codes or target ages; observed value ranges and
  punctuation are ignored. Every flagged change has a plain note, and every note a flag (the script checks both).
- PhenX: `phenx.py` saves the items about periods and menopause, their answers, the source the protocol cites, and
  PhenX's own count of dbGaP variables mapped to each item.
- dbGaP: `dbgap_menopause.py` selects candidate variables by wording, tags each with a concept, and records its form
  (number, calendar year, age bands, text), stated definition and answer set (missing-value codes dropped). Every
  candidate for age at menopause and menopausal status was read and corrected by hand on 2026-11-30 (`OVERRIDES` in
  the script). The other concepts are tagged by rule only: hormone therapy 239, hysterectomy 148, ovary removal 126, other menopause 110, last period 58, cause of menopause 35.

## Element map

| Element | Label | NHANES variables | PhenX | dbGaP concept |
| --- | --- | --- | --- | --- |
| `mcde-c02` | Any menstrual bleeding in the past 12 months | RHQ030, RHQ031 | 70501 item 2, 101101 item 6 |  |
| `mcde-c03` | Month and year of last menstrual period | RHQ050, RHQ051, RHD080 |  | last_period |
| `mcde-c04` | Cycle length changed by 7 days or more, past 12 months | not asked | 101101 item 5 (related, not the same: typical cycle length last year) |  |
| `mcde-c05` | 60 days or more without a period, past 12 months | not asked | 101101 item 1 (related, not the same: 3 or more months, since age 18) |  |
| `mcde-c06` | Why periods stopped or changed | RHQ040, RHD042, RHD043 | 70501 item 3 | cause_of_menopause |
| `mcde-c07` | Uterus removed, and age | RHD280, RHQ290, RHQ291 |  | hysterectomy |
| `mcde-c08` | Ovaries removed (none, one, both), and age | RHQ300, RHQ310, RHQ320, RHQ330, RHQ340, RHQ305, RHQ332 |  | ovary_removal |
| `mcde-c09` | Current menopausal hormone therapy | RHQ540, RHQ554, RHQ558, RHQ562, RHQ566, RHQ570, RHQ574, RHQ580, RHQ584, RHQ596, RHQ600 |  | hormone_therapy |
| `mcde-c10` | Route of hormone therapy | RHQ541A, RHQ541B, RHQ541C, RHQ542A, RHQ542B, RHQ542C, RHQ542D |  |  |
| `mcde-c11` | Current non-hormonal treatment for menopause symptoms | not asked |  |  |
| `mcde-k01` | Menopause stage (computed) | not asked |  | menopausal_status |
| `mcde-k02` | Menopause type (computed) | not asked; it has to be derived from the reason periods stopped, hysterectomy and ovary questions |  |  |
| `mcde-k03` | Age at menopause (computed) | RHQ060, RHQ070, RHQ330, RHQ340, RHQ332 | 70501 item 2, 101101 item 7 | age_at_menopause |

## Files

| File | Rows | Holds |
| --- | ---: | --- |
| `nhanes_rhq_variables.json` | 846 variables | All 12 codebooks: variables, question text, target ages, answer codes, page SHA-256 |
| `nhanes_crosswalk.csv` | 271 | One row per element, cycle and variable, with change flags and notes |
| `phenx_protocols.json` | 6 items | Items, answers, cited source, availability and dbGaP mapping counts for 70501 and 101101 |
| `dbgap_menopause_variables.csv` | 890 | Every matched dbGaP variable: concept, study, name, description, units, form, definition, answers, link |
| `dbgap_summary.json` | 1 | Counts for age at menopause and menopausal status: names, answer sets, units, forms, definitions |
| `dbgap_live_check.csv` | 20 | Random reviewed rows checked against live dbGaP pages |
| `crosswalk_by_element.json` | 13 elements | NHANES by cycle, PhenX items and dbGaP counts for each element |

## Rebuild

```
py -3.12 scripts/evidence/nhanes_rhq.py            # codebooks (cached under scripts/evidence/cache/, not committed)
py -3.12 scripts/evidence/phenx.py                 # PhenX pages, same cache; --refresh to fetch again
py -3.12 scripts/evidence/dbgap_menopause.py --variables variables.parquet --studies studies.parquet
py -3.12 scripts/evidence/dbgap_live_check.py      # optional: 20 rows against live dbGaP
py -3.12 scripts/evidence/crosswalk.py
py -3.12 scripts/evidence/page.py
```

`dbgap_menopause.py` needs DuckDB (`pip install duckdb`); the other scripts use the standard library only.
