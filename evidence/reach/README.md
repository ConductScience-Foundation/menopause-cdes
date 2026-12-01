# Reach: midlife women, health centers and menopause research by county

Dataset version **0.1.0**, built 2026-12-01 (UTC). Public data, CC BY 4.0. Code in `scripts/reach/`, Apache-2.0.

One row per US county or county equivalent: how many women aged 45 to 64 live there, the HRSA health center sites
there, its rurality, poverty, four CDC PLACES adult health measures, and the NIH-funded projects that mention
menopause at an organization there. It answers the RFI's Population Considerations topic (women in rural or
underserved areas, low socioeconomic status) and its Engagement topic, which names HRSA's Federally Qualified Health
Centers. The page is `site/reach/`.

## Findings

Scope: 3,222 counties and county equivalents of the 50 states, DC and Puerto Rico; 42,506,668 women aged 45 to 64.

| Finding | Number | Definition |
| --- | --- | --- |
| Women aged 45 to 64 in counties with no NIH menopause project | 27,877,638, **65.6%**, in 3,087 counties | A county has no project when no core project in `nih_projects.csv` is placed in it. The 744 placed projects are in 135 counties. |
| Nonmetro counties: share of women aged 45 to 64 vs share of projects | **13.7%** of women, **1.1%** of projects (8 of 744) | Nonmetro is USDA ERS 2023 Rural-Urban Continuum Code 4 to 9 (1,970 counties). 7 nonmetro counties have a project. |
| Health center sites in counties with no project | **12,188**, 67.8% of 17,967 sites placed in a county | Sites in HRSA's file counted by the county HRSA gives each one. |

The ten counties with the most women aged 45 to 64 and no project: Queens County, NY (315,805); Clark County, NV
(289,759); Broward County, FL (271,133); San Bernardino County, CA (258,502); Middlesex County, MA (210,522); Palm
Beach County, FL (200,137); Sacramento County, CA (195,106); Nassau County, NY (193,052); Oakland County, MI (175,845);
Contra Costa County, CA (156,755). `findings.json` holds every number above with its definition.

These count where the funded organization is, not where a study recruits. A project at a university can enroll
women from other counties, and multi-site studies are counted once, at the awardee.

## Files

| File | Rows | Holds |
| --- | --- | --- |
| `county_table.csv` | 3,222 | The county table (columns below) |
| `nih_projects.csv` | 774 | Each NIH core project at a US organization, with the county it is placed in and how |
| `findings.json` | | The findings and their definitions |
| `manifest.json` | | This version, each input's public address, retrieval date and SHA-256, and each output's SHA-256 |
| `sources/` | | The extracts the build reads (below) |

`county_table.csv` columns: `fips`; `county`; `state`; `state_abbr`; `women_45_64` and `women_45_64_moe` (90% margin
of error, the square root of the sum of the five age groups' squared margins); `women_total`;
`women_45_64_share_of_women_pct`; `poverty_all_pct` (B17001 below poverty / total); `poverty_women_45_64_pct` (women
45 to 64 below poverty / women 45 to 64 for whom poverty is determined); `rucc_2023`, `rucc_description`,
`nonmetro`; `health_center_sites`; `depression_adj_pct`, `short_sleep_adj_pct`, `high_blood_pressure_adj_pct`,
`no_health_insurance_adj_pct` (PLACES age-adjusted prevalence among adults, blank where CDC gives none);
`nih_menopause_projects` (title or abstract) and `nih_menopause_title_projects` (title alone).

## Sources

| Extract | Source and vintage | Public address | Retrieved | Original file SHA-256 |
| --- | --- | --- | --- | --- |
| `acs-county.csv` | US Census Bureau, ACS 2020-2024 5-year estimates, B01001 Sex by Age (cells 26, 39-43) and B17001 Poverty Status by Sex by Age (cells 1, 2, 27, 28, 56, 57), with the geography file | https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b01001.dat and https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b17001.dat, geography https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/documentation/Geos20245YR.txt | 2026-11-25 | b01001 `1637b18a96881b81e050df1cd3d5ac38a33208b9b69b40e1dbeb3c4e13718f0e`; b17001 `707adda8aaff136382f4fe0858617d09062da48b1a3d2ab2e9a1047def09b531` |
| `places-county.csv` | CDC PLACES: County Data (GIS Friendly Format), 2025 release; DEPRESSION "Depression among adults", SLEEP "Short sleep duration among adults", BPHIGH "High blood pressure among adults", ACCESS2 "Current lack of health insurance among adults aged 18-64 years"; BRFSS 2023 model-based estimates, 2022 for SLEEP | https://data.cdc.gov/500-Cities-Places/PLACES-County-Data-GIS-Friendly-Format-2025-release/i46a-9kgh | 2026-11-24 | `a47cad3a852c5b35a031d548bc6dd4e9b5f7836bb7c851b84382160beafe15ef` |
| `rucc-county.csv` | USDA ERS 2023 Rural-Urban Continuum Codes | https://www.ers.usda.gov/media/5768/2023-rural-urban-continuum-codes.csv | 2026-11-25 | `ec455ee2a8bc5fc8e070575ea5bee7dce46fc6037f8c3449cbf56e8b45331fa7` |
| `hrsa-sites.csv` | HRSA Health Center Service Delivery and Look-Alike Sites (active sites; street address, phone and web address left out) | https://data.hrsa.gov/DataDownload/DD_Files/Health_Center_Service_Delivery_and_LookAlike_Sites.csv | 2026-11-22 | `62e7beb7896df6bc96fe845bd842d22cfda5621f4c827c01327b32b7f4bbd0b9` |
| `zcta-county-nih.csv` | US Census Bureau 2020 ZCTA to county relationship file: for each ZIP code area, the county with most of its land; only the ZIP codes of NIH organizations | https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/tab20_zcta520_county20_natl.txt | 2026-11-22 | `3ed41278d637dc249e0323306f68be8a6c234e3090f4de88ef328dee71aeaaaf` |
| `nih-reporter-menopause.json` | NIH RePORTER API v2, the queries below, fiscal years 2022 to 2026 | https://api.reporter.nih.gov/v2/projects/search | 2026-12-01 00:03 UTC | the file itself, in `manifest.json` |
| (downloaded by `build.py`) | US Census Bureau 2024 cartographic boundary files: counties 1:500,000 (placing organizations), counties and states 1:20,000,000 (the map) | https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_500k.zip, https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_county_20m.zip, https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_state_20m.zip | 2026-12-01 | in `manifest.json` |

Terms: the Census Bureau, USDA ERS and HRSA files are US government works with no US copyright
(https://www.usa.gov/government-copyright); HRSA lists "Usage limitations: None" at https://data.hrsa.gov/data/download.
CDC's catalog entry names the license "Public Domain" and asks for the attribution "Centers for Disease Control and
Prevention, National Center for Chronic Disease Prevention and Health Promotion, Division of Population Health".
NIH RePORTER data are public.

Connecticut is its nine planning regions (FIPS 09110 to 09190) in every source used for the table: ACS, PLACES, the
continuum codes, HRSA's county field and the 2024 boundary files. The 2020 ZIP file uses the old counties, so
Connecticut organizations are placed by their point instead (below).

## NIH projects

Query, recorded in full in `sources/nih-reporter-menopause.json`: fiscal years 2022, 2023, 2024, 2025 and 2026;
advanced text search of project title and abstract for
`menopause OR menopausal OR perimenopause OR perimenopausal OR postmenopause OR postmenopausal OR "hot flashes" OR "hot flash" OR "vasomotor symptoms"`.
It matched 2,017 project records (411 in the title alone), of 779 core projects.

- Each core project counts once. Its organization is the one on its newest record that has an address, the parent
  record before its subprojects.
- 5 core projects are at organizations outside the US and 30 are NIH intramural projects with no address in RePORTER;
  neither is counted. 744 are counted.
- County: the county of the organization's ZIP code area (673 projects). In Connecticut, and where the ZIP code has no
  ZIP code area, the 1:500,000 county that holds RePORTER's map point for the organization, or the nearest within 0.1
  degree, accepted only when it is in the organization's stated state (71 projects). RePORTER's points are sometimes
  stale: one Charlotte, NC company's point is in Rhode Island, so ZIP codes come first.
- Check: where both exist, ZIP code and point agree for 648 of 673 projects; the build fails below 90%. Every placed
  project is in its organization's state.

## Health center sites

18,356 sites in HRSA's file: 17,967 placed in a county of the table, 344 with no county in the file (337 of them with
no address at all), and 45 in American Samoa, Guam, the Northern Mariana Islands, the US Virgin Islands, Micronesia and Palau, outside
the table. Sites include funded health
centers and look-alikes, and permanent, seasonal and mobile sites.

## Rebuild

From the repository root, with Python 3.12 and DuckDB (its spatial extension installs on first use):

```
py -3.12 scripts/reach/fetch_reporter.py          # NIH RePORTER, 6 requests
py -3.12 scripts/reach/extract_sources.py --acs DIR --places DIR --rucc DIR --hrsa DIR --zcta DIR
py -3.12 scripts/reach/build.py --cache DIR       # downloads the three boundary files once
```

`extract_sources.py` reads ConductScience's cleaned Parquet copies of the public files above; anyone without them can
rebuild the same extracts from the public addresses and the cells named here. `build.py` reads only `sources/` and
the boundary files, checks the table (3,222 unique counties, every county coded, every site and project accounted
for) and writes the table, the findings, the manifest and the page data in `site/reach/data/` (2.3 MB in all; the
page loads 0.75 MB first and one state's lists on demand).
