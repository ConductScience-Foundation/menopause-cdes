"""Write the reach map's public source extracts from cleaned copies of the public files.

ConductScience keeps a dated copy of each public file and a cleaned Parquet table of it. This script reads those
tables and writes the few columns the reach map needs to evidence/reach/sources/, with each original file's public
address, retrieval date and SHA-256 in sources.json. Anyone can rebuild the extracts from the public addresses there.
build.py reads only the extracts. Run from the repository root:

    py -3.12 scripts/reach/extract_sources.py --acs DIR --places DIR --rucc DIR --hrsa DIR --zcta DIR
"""
import argparse
import json
import pathlib

import duckdb

OUT = pathlib.Path("evidence/reach/sources")
NIH = OUT / "nih-reporter-menopause.json"
ACS_YEAR = 2024
ACS_BASE = f"https://www2.census.gov/programs-surveys/acs/summary_file/{ACS_YEAR}/table-based-SF"
# B01001 Sex by Age: 26 female total; 39-43 female 45-49, 50-54, 55-59, 60-61, 62-64.
# B17001 Poverty Status by Sex by Age: 1 total, 2 below poverty; 27-28 female 45-54 and 55-64 below poverty;
# 56-57 female 45-54 and 55-64 at or above poverty.
ACS_CELLS = {"B01001": [26, 39, 40, 41, 42, 43], "B17001": [1, 2, 27, 28, 56, 57]}
PLACES_MEASURES = ["DEPRESSION", "SLEEP", "BPHIGH", "ACCESS2"]


def sources_row(c, parquet, url, page, name, vintage):
    shas = c.sql(f"select distinct file_sha256, file_date from '{parquet}'").fetchall()
    assert len(shas) == 1, (parquet, shas)
    return {"name": name, "vintage": vintage, "url": url, "page": page, "retrieved": str(shas[0][1]),
            "sha256": shas[0][0]}


def main():
    ap = argparse.ArgumentParser()
    for k in ("acs", "places", "rucc", "hrsa", "zcta"):
        ap.add_argument(f"--{k}", required=True, type=pathlib.Path)
    a = ap.parse_args()
    c = duckdb.connect()
    src = {}

    est = (a.acs / "estimate.parquet").as_posix()
    place = (a.acs / "place.parquet").as_posix()
    cols = ", ".join(
        f"max(case when e.table_id='{t}' and e.cell={n} then e.{v} end) as {t}_{n:03d}{s}"
        for t, cells in ACS_CELLS.items() for n in cells for v, s in (("estimate", "E"), ("moe", "M")))
    c.sql(f"""copy (select p.geoid, p.name, p.state_fips, {cols}
                    from '{place}' p join '{est}' e on e.geoid = p.geoid and e.level = 'county'
                    where p.level = 'county' and e.table_id in ('B01001', 'B17001')
                    group by all order by p.geoid) to '{(OUT / "acs-county.csv").as_posix()}' (header)""")
    for t in ACS_CELLS:
        tab = (a.acs / "acs_table.parquet").as_posix()
        sha, day = c.sql(f"select file_sha256, file_date from '{tab}' where table_id = '{t}'").fetchone()
        src[f"acs-{t}"] = {"name": f"ACS 2020-2024 5-year estimates, table {t}", "vintage": "2020-2024",
                           "url": f"{ACS_BASE}/data/5YRData/acsdt5y{ACS_YEAR}-{t.lower()}.dat",
                           "page": "https://www.census.gov/programs-surveys/acs/data/summary-file.html",
                           "retrieved": str(day), "sha256": sha}
    src["acs-geos"] = sources_row(c, place, f"{ACS_BASE}/documentation/Geos{ACS_YEAR}5YR.txt",
                                  "https://www.census.gov/programs-surveys/acs/data/summary-file.html",
                                  "ACS 2020-2024 5-year geography file", "2020-2024")

    pm = (a.places / "county_measure.parquet").as_posix()
    pc = (a.places / "county.parquet").as_posix()
    ids = ", ".join(f"'{m}'" for m in PLACES_MEASURES)
    c.sql(f"""copy (select m.fips, p.state, p.name, m.measure, m.crude, m.crude_low, m.crude_high,
                           m.adjusted, m.adjusted_low, m.adjusted_high
                    from '{pm}' m join '{pc}' p using (fips) where m.measure in ({ids}) order by 1, 4)
              to '{(OUT / "places-county.csv").as_posix()}' (header)""")
    src["places"] = sources_row(
        c, pc, "https://data.cdc.gov/api/views/i46a-9kgh/rows.csv?accessType=DOWNLOAD",
        "https://data.cdc.gov/500-Cities-Places/PLACES-County-Data-GIS-Friendly-Format-2025-release/i46a-9kgh",
        "CDC PLACES: County Data (GIS Friendly Format), 2025 release", "2025 release")

    rc = (a.rucc / "county.parquet").as_posix()
    c.sql(f"""copy (select fips, state, county_name, rucc_2023, description from '{rc}' order by 1)
              to '{(OUT / "rucc-county.csv").as_posix()}' (header)""")
    src["rucc"] = sources_row(c, rc, "https://www.ers.usda.gov/media/5768/2023-rural-urban-continuum-codes.csv",
                              "https://www.ers.usda.gov/data-products/rural-urban-continuum-codes",
                              "USDA ERS Rural-Urban Continuum Codes", "2023")

    hs = (a.hrsa / "site.parquet").as_posix()
    hc = (a.hrsa / "health_center.parquet").as_posix()
    c.sql(f"""copy (select s.health_center_number, h.name as health_center, h.program,
                           s.name, s.city, s.state, left(s.zip, 5) as zip, s.county_fips, s.location_type, s.setting
                    from '{hs}' s left join '{hc}' h on h.number = s.health_center_number order by 1, 4, 5)
              to '{(OUT / "hrsa-sites.csv").as_posix()}' (header)""")
    src["hrsa"] = sources_row(c, hs, "https://data.hrsa.gov/DataDownload/DD_Files/"
                              "Health_Center_Service_Delivery_and_LookAlike_Sites.csv",
                              "https://data.hrsa.gov/data/download",
                              "HRSA Health Center Service Delivery and Look-Alike Sites", "file of the retrieval date")

    # Only the ZIP codes of NIH organizations: each organization is placed in a county by its ZIP code area.
    zips = sorted({(p["org_zipcode"] or "")[:5] for p in json.loads(NIH.read_text(encoding="utf-8"))["projects"]} - {""})
    zc = (a.zcta / "zcta.parquet").as_posix()
    c.sql(f"""copy (select zcta, county_fips, county_name, land_share from '{zc}'
                    where zcta in ({", ".join(f"'{z}'" for z in zips)}) order by 1)
              to '{(OUT / "zcta-county-nih.csv").as_posix()}' (header)""")
    src["zcta"] = sources_row(c, zc, "https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/"
                              "tab20_zcta520_county20_natl.txt",
                              "https://www.census.gov/geographies/reference-files/time-series/geo/"
                              "relationship-files.2020.html",
                              "Census 2020 ZCTA to county relationship file", "2020")

    (OUT / "sources.json").write_text(json.dumps(src, indent=1) + "\n", encoding="utf-8", newline="\n")
    for f in sorted(OUT.glob("*.csv")):
        print(f.name, sum(1 for _ in f.open(encoding="utf-8")) - 1, "rows")


if __name__ == "__main__":
    main()
