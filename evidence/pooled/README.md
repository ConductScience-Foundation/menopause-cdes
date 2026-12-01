# Pooled NHANES

Release 0.3.0. NHANES files retrieved 2026-11-30.

Twelve public NHANES files, 1999-2000 to August 2021-August 2023, mapped onto the core menopause elements: 21,176
women aged 40 and over in 23,053 records (the 2017-March 2020 pre-pandemic file holds the 2017-2018 sample again,
under new respondent numbers). Element ids follow `elements/`; NHANES variables per element and cycle follow
`evidence/crosswalk/nhanes_crosswalk.csv`. The page is `site/pooled/index.html`.

## Findings

- No cycle asks about a change in cycle length (`mcde-c04`) or a gap of 60 days or more (`mcde-c05`), so no cycle
  can separate the reproductive years from the early and late menopausal transition. 4 of the 21 elements mapped
  here are missing in 1999-2000 and 9 in August 2021-August 2023; elements asked the same way fall from 5 to 2.
- Current use of menopausal hormone pills or patches among women 50 to 64, survey-weighted:

  | Cycle | Percent (95% CI) | Women | Using |
  | --- | ---: | ---: | ---: |
  | 1999-2000 | 39.8 (33.5 to 46.2) | 455 | 143 |
  | 2001-2002 | 35.4 (29.2 to 41.6) | 473 | 156 |
  | 2003-2004 | 21.4 (15.4 to 27.4) | 464 | 93 |
  | 2005-2006 | 13.1 (9.2 to 17.1) | 445 | 49 |
  | 2007-2008 | 7.2 (4.3 to 10.2) | 661 | 42 |
  | 2009-2010 | 6.8 (4.0 to 9.6) | 631 | 32 |
  | 2011-2012 | 8.0 (3.9 to 12.1) | 632 | 26 |
  | 2013-2014 to 2017-March 2020 | Only ever use is asked | | |
  | August 2021-August 2023 | No hormone therapy questions | | |

- Check against a published estimate. Sprague and colleagues counted current use of hormone pills only, not
  patches, among women who answered yes or no, in their age groups (40 to 49, 50 to 59, 60 to 69, 70 to 79, 80 and
  over) and six cycles (1999-2000 to 2009-2010). Counted the same way, all 30 of our estimates fall inside their 95%
  intervals and differ from theirs by at most 0.2 percentage points. Women 50 to 59 in 1999-2000: 38.2% (29.9 to
  46.6) here, 38.3% (30.1 to 46.5) in the paper. The pills-or-patches figure for women 50 to 64 above was not part
  of this check.
  Sprague BL, Trentham-Dietz A, Cronin KA. A sustained decline in postmenopausal hormone use: results from the
  National Health and Nutrition Examination Survey, 1999-2010. Obstet Gynecol 2012;120(3):595-603. PubMed 22914469
  (checked in NCBI E-utilities on 2026-11-30), Table 2, read from PubMed Central PMC3607288.
- Stage by age, 1999-2000 to 2011-2012 combined: 4.5% of women 55 to 59 still had periods and 37.4% could not be
  staged from bleeding: 94.0% of them after a hysterectomy or with hormone therapy that may hide the final period,
  and 4.8% because periods stopped before age 40, which STRAW+10 does not stage. From 2007-2008 age at first hormone
  therapy (`mcde-c20`) is not asked, so no woman who ever used it is staged: that is at most 8.2 of the 37.4 points
  (users barred by nothing else, 2007-2012), and about 0.9 if the 1999-2006 share of such users whose therapy began
  after the final period held.
- Order of events: across all cycles (distinct women), 221 women whose ovaries were removed 12 months or more after
  a natural final period are staged from that period. Of 1,488 women 65 and over with a hysterectomy and ovaries
  kept, 115 are staged from a final period that came first; all 1,373 others are postmenopausal by the Nurses'
  Health Study age convention (`mcde-k07`), kept apart from the STRAW+10 stage. All numbers: `results.json`.

## What cannot be computed

- Reproductive, early transition and late transition stages, in any cycle (`mcde-c04`, `mcde-c05` never asked).
- Current hormone therapy (`mcde-c09`) and its route (`mcde-c10`) from 2013-2014: only ever use is asked, and August
  2021-August 2023 has no hormone therapy questions. NHANES prescription medicine files cover these cycles but
  measure prescriptions (see Yang L, Toriola AT, JAMA Health Forum 2024, PubMed 39331372).
- Stage from 2013-2014 is in the file but leaves out the hormone therapy and birth control checks, so women whose
  bleeding comes from hormones are staged as if it were natural. The page's stage figure stops at 2011-2012.
- Age at first hormone therapy (`mcde-c20`) is asked only in 1999-2000 to 2005-2006, so from 2007-2008 the final
  period of a woman who ever used hormone therapy cannot be confirmed and she is not staged from bleeding. Current
  birth control (`mcde-c21`) covers pills and injectables, 1999-2000 to 2011-2012 only.
- Month and year of birth (`mcde-c01`) and of the last period (`mcde-c03`): not released; age at the last period
  (`mcde-c22`) is. Ages are whole years, so years since the last period, and the +1b and +1c stages, can be off by up
  to a year.
- Non-hormonal treatment (`mcde-c11`): never asked. One ovary removed (`mcde-c08`): not recorded from 2007-2008. Age
  at hysterectomy (`mcde-c07a`): not in the 2017-March 2020 or August 2021-August 2023 public files.
- The symptom, mood and general health elements (`mcde-c12` to `mcde-c19d`) are outside the reproductive health
  questionnaire and are not mapped here.

## Files

| File | Holds |
| --- | --- |
| `core_from_nhanes.csv` | One row per woman per cycle: 23,053 rows |
| `coverage.json` | For each element and cycle: same, recoded or missing, the reason and the NHANES variables |
| `results.json` | Every number on the page, including all 30 rows of the published comparison |
| `sources.json` | Each NHANES file: URL, retrieval date, size and SHA-256 |

### Columns of `core_from_nhanes.csv`

| Column | Holds |
| --- | --- |
| `SEQN` | NHANES respondent number. Numbers repeat in no other cycle, but the 2017-March 2020 file renumbers the 2017-2018 sample |
| `cycle` | NHANES cycle |
| `age` | Age in years at screening (`RIDAGEYR`): top-coded at 85 to 2005-2006 and at 80 from 2007-2008 |
| `weight_mec` | The cycle's MEC examination weight: `WTMEC2YR`, or `WTMECPRP` for 2017-March 2020 |
| `weight_mec_4yr` | `WTMEC4YR`, 1999-2000 and 2001-2002 only |
| `SDMVSTRA`, `SDMVPSU` | Masked variance strata and primary sampling units |
| `mcde-c02` to `mcde-c22`, `mcde-k01` to `mcde-k07` | Element values, coded as the element's answers. Multiple choice values are joined with `;` |
| `<element>_q` | `same`, `recoded` or `missing` for that value |

`same`: NHANES asks the same fact with the same answers, perhaps renumbered or from two questions. `recoded`: the
value comes from a related question, with the loss named in `coverage.json` (for example "none" ovaries from
2007-2008 also holds women with one ovary removed). `missing`: no value, because the question was not asked, did not
apply, was refused or is not released. In top-coded cycles only the values 19 and 60 are flagged `recoded`.

There is no column for `mcde-c01` or `mcde-c03`, which are calendar months; `age` and `mcde-c22` (age at the last
period) hold what NHANES releases in their place.

## Method

- Women: female participants aged 40 and over with a record in the cycle's reproductive health file. That file is
  collected in the mobile examination center (MEC) interview, so every record has a MEC examination weight.
- Mapping, by element (full reasons in `coverage.json`): `mcde-c02` from `RHQ031`, or in 1999-2002 from regular
  periods (`RHQ030`) and when the last period was (`RHQ050`); `mcde-c06` from the single reason asked (`RHQ040`,
  `RHD042`, `RHD043`), with "menopause/hysterectomy" (2003-2012) split by `RHD280` and other reasons as Other;
  `mcde-c07`, `mcde-c07a` from `RHD280`, `RHQ290`, `RHQ291`; `mcde-c08`, `mcde-c08a` from `RHQ300` to `RHQ340` or
  `RHQ305`, `RHQ332`; `mcde-c09` from ever use (`RHQ540`) and current estrogen, progestin and combined pills and
  patches (`RHQ558`, `RHQ566`, `RHQ574`, `RHQ584`, `RHQ600`), with ever use and none current as past use;
  `mcde-c10` from which of those is current; `mcde-c20` from the youngest age at first use of a pill or patch
  (`RHQ556`, `RHQ564`, `RHQ572`, `RHQ582`, `RHQ598`); `mcde-c21` from birth control pills now (`RHQ420`, `RHD440`,
  `RHD442`) and injectables now (`RHQ510`, `RHQ520`); `mcde-c22` from `RHQ060`, asked of women without a period in
  the past year (top-coded at 19 and 60 from 2015-2016).
- Computed elements: `scripts/pooled/stage_rows.mjs` runs `site/js/stage.js`, the site's calculator, on every row.
  NHANES gives whole years, so each woman's birth is placed at the middle of the year of age on a fixed reference
  month, and her age at the last period goes in as `mcde-c22`, the question the calculator asks when the month is not
  known.
- Weights: the reproductive health codebooks say MEC examination weights should be used, so this file carries those,
  not interview weights. One cycle: `weight_mec`. 2017-March 2020: its own `WTMECPRP`, never combined with
  2017-2018. Combining cycles, per the NHANES weighting tutorial
  (https://wwwn.cdc.gov/nchs/nhanes/tutorials/weighting.aspx): for 1999-2002 use `weight_mec_4yr` times 2/n and for
  each later cycle `weight_mec` times 1/n, with n the number of two-year cycles. The page's combined stage view uses
  n = 7 (1999-2000 to 2011-2012).
- Shares and intervals: weighted proportions with Taylor linearized standard errors over the cycle's strata and
  primary sampling units (every woman in the cycle kept in the design and the age group treated as a domain; every
  stratum and PSU of the full NHANES sample has women in this file), and 95%
  intervals from t with the number of PSUs minus strata as degrees of freedom (14 to 17), lower bounds cut at 0.
  Hormone therapy shares count women who answered yes or no.

## Source and data use

Centers for Disease Control and Prevention (CDC). National Center for Health Statistics (NCHS). National Health and
Nutrition Examination Survey Data. Hyattsville, MD: U.S. Department of Health and Human Services, Centers for Disease
Control and Prevention, 1999-2023, https://wwwn.cdc.gov/nchs/nhanes/. Citation style from
https://wwwn.cdc.gov/nchs/nhanes/NhanesCitation.aspx.

The public-use files are used under the NCHS Data User Agreement (https://www.cdc.gov/nchs/data_access/restrictions.htm):
for statistical reporting and analysis only, with no attempt to identify any person, no linkage to identifiable
data and no re-identification research. This file adds no identifiers beyond NHANES's own respondent number. NCHS is
not responsible for these analyses. The harmonized file and this text: CC BY 4.0.

## Rebuild

```
py -3.12 scripts/pooled/fetch.py            # NHANES files into tmp/nhanes/ (not committed); --refresh to fetch again
py -3.12 scripts/pooled/harmonize.py        # core_from_nhanes.csv and coverage.json; needs node
py -3.12 scripts/pooled/page.py             # results.json and site/pooled/index.html
py -3.12 scripts/pooled/test_harmonize.py   # mapping and variance on hand-made rows
node --test scripts/test/                   # includes the file checks in scripts/test/pooled.test.mjs
```

Needs pandas and numpy. `harmonize.py` stops if a cached file's SHA-256 differs from `sources.json`.
