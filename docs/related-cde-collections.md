# Related menopause CDE collections

Checked on 2026-12-01. Element ids are this set's (`elements/`).

## DiscoverWHR

DiscoverWHR (Discover Women's Health Research, https://discoverwhr.nih.gov/) is a website of NIH's Office of Research
on Women's Health (ORWH) and the National Library of Medicine (NLM), launched in September 2024. In late 2025 it began
showing common data elements (CDEs) from the NIH CDE Repository (NLM Technical Bulletin, January-February 2026,
https://www.nlm.nih.gov/pubs/techbull/jf26/jf26_DWHR_launch.html).

Its page "Menopause CDEs (Common Data Elements)", https://discoverwhr.nih.gov/research/menopause/cder/, says: "Browse
this list of CDEs that are commonly used in menopause research". The list is a saved search of the NIH CDE Repository,
not a reviewed collection. The page's settings hold the query `"menopause" OR "perimenopause" OR "postmenopausal" OR
"hot flashes"`. On 2026-12-01 that query returned 21 elements, and none was flagged NIH-endorsed. The page also links
ORWH's webinar of 6 October 2026 on menopause CDEs, https://videocast.nih.gov/watch/f5313751-bcc6-11f1-82c0-124f0a52e769.
ORWH's newsletter sends researchers to this page: "Researchers can explore menopause-related common data elements on
DiscoverWHR" (https://content.govdelivery.com/accounts/USNIHORWH/bulletins/42f7919).

We found no ORWH-recommended or NIH-endorsed menopause CDE collection.

## The 21 elements and this set

Repository ids link as `https://cde.nlm.nih.gov/deView?tinyId=<id>`.

| Steward | Element (Repository id) | This set |
| --- | --- | --- |
| NINDS | Hot flash 6 month status (7ylsSPKaTU) | `mcde-c12` count and `mcde-c13` bother, past 2 weeks |
| NINDS | Postmenopausal last menstruation date (DEzpoIIqD) | `mcde-c03` |
| NINDS | Menopause indicator (tvvUXe3Cced) | `mcde-k01`, worked out from `mcde-c02` to `mcde-c08` |
| NINDS | Post-menopausal indicator (mH5BwACy5F8) | `mcde-k01` |
| NINDS | Menopause begin age value (QkKlFkdc0qm) | `mcde-k03` |
| NINDS | Post-menopausal cause type (cw7bCMmA8p5) | `mcde-c06`, `mcde-k02` |
| LOINC | Cause of menopause, PhenX (QkXMO9s3og) | `mcde-c06` (PhenX 70501 item 3 in `evidence/crosswalk/`) |
| LOINC | Cause of menopause if other (71Nz_5o2ol) | `mcde-c06` answer "Other"; no free-text field |
| NINDS | Menopause treatment type (OmRUOMpBoE) | `mcde-c09`, `mcde-c10`, `mcde-c11` |
| NINDS | Menopause treatment type other text (3qN5LIDW6k) | `mcde-c11` answer "Other"; no free-text field |
| NINDS | Post-menopausal surgery date (AxG3THRRwKZ) | `mcde-c07a`, `mcde-c08a` record age, not date |
| LOINC | Ever estrogen, California Teachers Study (Q1wmvci3se) | none: `mcde-c09` is current use, `mcde-s93` years of use |
| LOINC | Ever progesterone or progestin, California Teachers Study (71El7Pqs3ie) | none, as above |
| LOINC | Sleep difficulty begun or worse during menopause (XkReS35snoe) | `mcde-c14`, `mcde-s20` |
| PROMIS / Neuro-QOL | Hot flashes and satisfaction with sex life, past 30 days (XJ7ldkuhkQx) | none; `mcde-c16` and `mcde-s26` ask about sex |
| NHLBI | Female of childbearing potential (TkyeJjdLsD) | none (trial eligibility) |
| NINDS | Childbearing potential sterile reason (bg87mAJ0UkB) | none (trial eligibility) |
| NINDS | Pregnancy test not applicable reason (QSE1rr59phM) | none (trial eligibility) |
| NINDS | Gonadal female status (7TcJuEYR6hp) | not compared |
| NINDS | Rome III constipation item on pain during menstrual bleeding (kNs2ckCSgY_) | not menopause |
| NINDS | Animal stabilization surface material type (X9MmQ1Oq) | not menopause (search match only) |

Overlap: each of the 12 menopause elements in the list has a counterpart here, at times worked out from other answers
or recorded as an age rather than a date.

They have, and this set does not: ever-use of estrogen and of a progestogen as yes or no questions; dates of surgery;
free text after "Other"; and childbearing potential for trial screening.

This set has, and the list does not: the bleeding questions STRAW+10 staging needs (`mcde-c04`, `mcde-c05`), the route
of hormone therapy, non-hormonal treatments by name, hot flash count, the bother of genitourinary symptoms, PHQ-2 and
GAD-2, and stage, type and years since menopause worked out from the answers.

## Other searches of the NIH CDE Repository

Searches run on 2026-12-01 through the Repository's public search (published elements only). None of the results
was NIH-endorsed.

- "hysterectomy": 9 elements, among them LOINC "Have you had a hysterectomy (womb removed)?" (7JNbXDcj2jx).
  This set: `mcde-c07`.
- "oophorectomy": 3 elements, among them LOINC "Had both ovaries removed" (Rn48GR5Ee). This set: `mcde-c08`, which
  also records removal of one ovary.

## PhenX

PhenX protocols 70501 (Ovulation History) and 101101 (Menstrual History) are mapped item by item in
`evidence/crosswalk/README.md`.

## Cohorts ORWH names

ORWH's menopause page, https://orwh.od.nih.gov/menopause-midlife-health, says: "NIH has supported several major
research initiatives on menopause, notably the Women's Health Initiative (WHI) and the Study of Women's Health Across
the Nation (SWAN)". It also describes the MsFLASH and MsBRAIN studies. `site/check/cohorts.json` holds Check a study
run on the public dbGaP data dictionaries of WHI (phs000200), the SWAN Repository (phs001470), MESA (phs000209) and
CARDIA (phs000285). We found no MsFLASH study on dbGaP.
