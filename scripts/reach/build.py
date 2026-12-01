"""Build the reach county table, its findings and the reach page's data from evidence/reach/sources/.

Reads the source extracts (see extract_sources.py and fetch_reporter.py) and the Census Bureau's 2024 cartographic
boundary files, which it downloads once into --cache and checks by SHA-256. Writes:

    evidence/reach/county_table.csv      one row per county or county equivalent
    evidence/reach/nih_projects.csv      one row per NIH core project that mentions menopause, with its county
    evidence/reach/findings.json         the plain findings and their definitions
    evidence/reach/manifest.json         dataset version, inputs and outputs with SHA-256
    site/reach/data/counties.json        the table's figures for the page, with the findings
    site/reach/data/map.json             county and state outlines as SVG paths, already projected
    site/reach/data/state/XX.json        each state's health center sites and NIH projects, by county

Run from the repository root:  py -3.12 scripts/reach/build.py --cache DIR
"""
import argparse
import collections
import csv
import datetime
import hashlib
import json
import math
import pathlib
import urllib.request

import duckdb

VERSION = "0.1.0"
SRC = pathlib.Path("evidence/reach/sources")
EVID = pathlib.Path("evidence/reach")
SITE = pathlib.Path("site/reach/data")
SHAPES = "https://www2.census.gov/geo/tiger/GENZ2024/shp/"
# Census Bureau 2024 cartographic boundary files: 500k to place organizations, 20m to draw the map
SHAPE_FILES = ("cb_2024_us_county_500k", "cb_2024_us_county_20m", "cb_2024_us_state_20m")
PLACES = {"DEPRESSION": "depression", "SLEEP": "short_sleep", "BPHIGH": "high_blood_pressure",
          "ACCESS2": "no_health_insurance"}
NONMETRO = range(4, 10)  # USDA ERS: Rural-Urban Continuum Codes 4 to 9 are nonmetro counties
# Equal-area Albers projections: the lower 48 states and DC, then insets moved below them, as d3's geoAlbersUsa does.
PROJ = {
    "main": ("+proj=aea +lat_1=29.5 +lat_2=45.5 +lat_0=37.5 +lon_0=-96 +datum=NAD83 +units=m +no_defs", 1.0),
    "02": ("+proj=aea +lat_1=55 +lat_2=65 +lat_0=50 +lon_0=-154 +datum=NAD83 +units=m +no_defs", 0.35),
    "15": ("+proj=aea +lat_1=8 +lat_2=18 +lat_0=13 +lon_0=-157 +datum=NAD83 +units=m +no_defs", 1.0),
    "72": ("+proj=aea +lat_1=18 +lat_2=18.5 +lat_0=18.2 +lon_0=-66.4 +datum=NAD83 +units=m +no_defs", 1.5),
}
MAP_W = 20000  # SVG units across the lower 48; one unit is about 230 m


def sha256(path):
    return hashlib.sha256(pathlib.Path(path).read_bytes()).hexdigest()


def shape(cache, name):
    path = cache / f"{name}.zip"
    if not path.exists():
        urllib.request.urlretrieve(SHAPES + f"{name}.zip", path)
    return path, sha256(path)


def utc_day(path):
    return datetime.datetime.fromtimestamp(path.stat().st_mtime, datetime.timezone.utc).date().isoformat()


def read_csv(name):
    with open(SRC / name, encoding="utf-8", newline="") as f:
        return list(csv.DictReader(f))


def num(v):
    return None if v in ("", None) else float(v)


def pct(a, b):
    return None if a is None or not b else round(100 * a / b, 1)


def place_projects(c, county_zip):
    """One row per NIH core project at a US organization, with the county its organization is in."""
    nih = json.loads((SRC / "nih-reporter-menopause.json").read_text(encoding="utf-8"))
    title_ids = set(nih["title_appl_ids"])
    by_core = collections.defaultdict(list)
    for p in nih["projects"]:
        by_core[p["core_project_num"]].append(p)
    out, foreign = [], 0
    for core, recs in sorted(by_core.items()):
        # newest fiscal year first; the parent record before its subprojects
        recs.sort(key=lambda r: (-r["fiscal_year"], r["subproject_id"] is not None, -r["appl_id"]))
        if recs[0]["org_country"] != "UNITED STATES":
            foreign += 1
            continue
        loc = next((r for r in recs if r["lat"] is not None), None)
        out.append({"core_project_num": core, "appl_id": (loc or recs[0])["appl_id"], "title": recs[0]["title"],
                    "org_name": (loc or recs[0])["org_name"], "org_city": (loc or recs[0])["org_city"],
                    "org_state": (loc or recs[0])["org_state"], "zip": ((loc or recs[0])["org_zipcode"] or "")[:5],
                    "lat": loc and loc["lat"], "lon": loc and loc["lon"], "ic": recs[0]["ic"],
                    "activity_code": recs[0]["activity_code"],
                    "first_fy": min(r["fiscal_year"] for r in recs), "last_fy": recs[0]["fiscal_year"],
                    "title_match": any(r["appl_id"] in title_ids for r in recs)})
    pts = [(i, p["lon"], p["lat"]) for i, p in enumerate(out) if p["lat"] is not None]
    c.execute("create or replace table pts (i int, lon double, lat double)")
    c.executemany("insert into pts values (?, ?, ?)", pts)
    # The county polygon holding RePORTER's point for the organization, or else the nearest within 0.1 degree
    # (points just off a generalized coastline), with that county's state.
    point = {i: (g, st) for i, g, st in c.sql("""
        with inside as (select i, GEOID, STUSPS from pts join c500 on ST_Contains(geom, ST_Point(lon, lat))),
             near as (select i, arg_min(GEOID, ST_Distance(geom, ST_Point(lon, lat))) as GEOID,
                             arg_min(STUSPS, ST_Distance(geom, ST_Point(lon, lat))) as STUSPS from pts
                      join c500 on ST_DWithin(geom, ST_Point(lon, lat), 0.1)
                      where i not in (select i from inside) group by i)
        select * from inside union all select * from near""").fetchall()}
    agree = checked = 0
    for i, p in enumerate(out):
        z, (pg, pst) = county_zip.get(p["zip"]), point.get(i, (None, None))
        if z and p["org_state"] != "CT":  # the 2020 ZIP file uses Connecticut's old counties, not its regions
            p["county_fips"], p["placed_by"] = z, "ZIP code area"
            if pg:
                checked += 1
                agree += pg == z
        elif pg and pst == p["org_state"]:  # RePORTER's points are sometimes stale, so only in the stated state
            p["county_fips"], p["placed_by"] = pg, "organization point"
        else:
            p["county_fips"] = None
            p["placed_by"] = "not placed: RePORTER gives no address" if p["lat"] is None and not p["zip"] else \
                "not placed: point outside the organization's state"
    return out, foreign, {"checked": checked, "agree": agree}


def ring_path(ring, tx):
    """One ring as an SVG path: an absolute start, then relative steps, repeated points dropped."""
    pts = []
    for x, y in ring:
        q = tx(x, y)
        if not pts or q != pts[-1]:
            pts.append(q)
    if len(pts) > 1 and pts[0] == pts[-1]:
        pts.pop()
    if len(pts) < 3:
        return ""
    steps = " ".join(f"{x1 - x0} {y1 - y0}" for (x0, y0), (x1, y1) in zip(pts, pts[1:]))
    return f"M{pts[0][0]} {pts[0][1]}l{steps}z".replace(" -", "-")


def geom_path(gj, tx):
    polys = [gj["coordinates"]] if gj["type"] == "Polygon" else gj["coordinates"]
    return "".join(ring_path(r, tx) for poly in polys for r in poly)


def build_map(c, county_20m, state_20m):
    def projected(src, key):
        rows = {}
        for k, (proj, _) in PROJ.items():
            where = "STATEFP not in ('02', '15', '72')" if k == "main" else f"STATEFP = '{k}'"
            for gid, gj, px, py in c.sql(f"""
                    select {key}, ST_AsGeoJSON(g), ST_X(ST_PointOnSurface(big)), ST_Y(ST_PointOnSurface(big)) from (
                        select *, list_reduce([d.geom for d in ST_Dump(g)],  -- the largest part, for the dot
                                              (a, b) -> case when ST_Area(a) >= ST_Area(b) then a else b end) big
                        from (select {key}, ST_Transform(geom, 'EPSG:4269', '{proj}', always_xy := true) g
                        from ST_Read('/vsizip/{src.as_posix()}/{src.stem}.shp') where {where}))""").fetchall():
                rows[gid] = (k, json.loads(gj), (px, py))
        return rows

    counties, states = projected(county_20m, "GEOID"), projected(state_20m, "STATEFP")

    def bbox(rows, k):
        xs, ys = [], []
        for kk, gj, _ in rows.values():
            if kk != k:
                continue
            polys = [gj["coordinates"]] if gj["type"] == "Polygon" else gj["coordinates"]
            for poly in polys:
                for x, y in poly[0]:
                    xs.append(x)
                    ys.append(y)
        return min(xs), max(xs), min(ys), max(ys)

    mx0, mx1, my0, my1 = bbox(states, "main")
    # inset offsets in metres of the main frame: Alaska bottom left, Hawaii beside it, Puerto Rico bottom right
    place, cursor = {"main": (1.0, 0.0, 0.0)}, mx0
    for k, anchor in (("02", "left"), ("15", "left"), ("72", "right")):
        s = PROJ[k][1]
        x0, x1, y0, y1 = bbox(states, k)
        if anchor == "left":
            dx = cursor - s * x0
            cursor = dx + s * x1 + 100_000
        else:
            dx = mx1 - 250_000 - s * x1
        place[k] = (s, dx, my0 - s * y0)
    k_svg = MAP_W / (mx1 - mx0)
    height = round((my1 - my0) * k_svg)

    def tx_for(k):
        s, dx, dy = place[k]
        return lambda x, y: (round((s * x + dx - mx0) * k_svg), round((my1 - (s * y + dy)) * k_svg))

    out = {"width": MAP_W, "height": height, "states": {}, "counties": {}, "dots": {}}
    for gid, (k, gj, _) in sorted(states.items()):
        out["states"][gid] = geom_path(gj, tx_for(k))
    for gid, (k, gj, pt) in sorted(counties.items()):
        out["counties"][gid] = geom_path(gj, tx_for(k))
        out["dots"][gid] = list(tx_for(k)(*pt))
    return out


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--cache", required=True, type=pathlib.Path, help="folder for the Census boundary downloads")
    a = ap.parse_args()
    a.cache.mkdir(parents=True, exist_ok=True)
    c = duckdb.connect()
    c.sql("INSTALL spatial; LOAD spatial;")
    shapes = {n: shape(a.cache, n) for n in SHAPE_FILES}
    c500 = shapes["cb_2024_us_county_500k"][0].as_posix()
    c.sql(f"create table c500 as select GEOID, STUSPS, geom from ST_Read('/vsizip/{c500}/cb_2024_us_county_500k.shp')")

    acs = read_csv("acs-county.csv")
    rucc = {r["fips"]: r for r in read_csv("rucc-county.csv")}
    places = collections.defaultdict(dict)
    for r in read_csv("places-county.csv"):
        places[r["fips"]][PLACES[r["measure"]]] = num(r["adjusted"])
    sites = read_csv("hrsa-sites.csv")
    county_zip = {r["zcta"]: r["county_fips"] for r in read_csv("zcta-county-nih.csv")}
    projects, foreign, zip_check = place_projects(c, county_zip)

    fips_all = {r["geoid"] for r in acs}
    sites_by = collections.defaultdict(list)
    for s in sites:
        if s["county_fips"] in fips_all:
            sites_by[s["county_fips"]].append(s)
    proj_by = collections.defaultdict(list)
    for p in projects:
        if p["county_fips"] in fips_all:
            proj_by[p["county_fips"]].append(p)

    table = []
    for r in acs:
        f = r["geoid"]
        women = sum(int(r[f"B01001_{n:03d}E"]) for n in (39, 40, 41, 42, 43))
        moe = round(math.sqrt(sum(int(r[f"B01001_{n:03d}M"]) ** 2 for n in (39, 40, 41, 42, 43))))
        below = int(r["B17001_027E"]) + int(r["B17001_028E"])
        w_pov = below + int(r["B17001_056E"]) + int(r["B17001_057E"])
        ru = rucc[f]
        row = {"fips": f, "county": r["name"].rsplit(", ", 1)[0], "state": r["name"].rsplit(", ", 1)[1],
               "state_abbr": ru["state"], "women_45_64": women, "women_45_64_moe": moe,
               "women_total": int(r["B01001_026E"]),
               "women_45_64_share_of_women_pct": pct(women, int(r["B01001_026E"])),
               "poverty_all_pct": pct(int(r["B17001_002E"]), int(r["B17001_001E"])),
               "poverty_women_45_64_pct": pct(below, w_pov),
               "rucc_2023": int(ru["rucc_2023"]), "rucc_description": ru["description"],
               "nonmetro": int(ru["rucc_2023"]) in NONMETRO,
               "health_center_sites": len(sites_by[f])}
        for k in PLACES.values():
            row[f"{k}_adj_pct"] = places[f].get(k)
        row["nih_menopause_projects"] = len(proj_by[f])
        row["nih_menopause_title_projects"] = sum(p["title_match"] for p in proj_by[f])
        table.append(row)

    # self-checks
    assert len(table) == len({r["fips"] for r in table}) == 3222, len(table)
    assert all(r["fips"] in rucc for r in table)
    us_projects = [p for p in projects if p["county_fips"]]
    in_table = sum(r["nih_menopause_projects"] for r in table)
    outside = [p for p in us_projects if p["county_fips"] not in fips_all]
    assert in_table + len(outside) == len(us_projects)
    placed_sites = sum(r["health_center_sites"] for r in table)
    abbr = {r["fips"]: r["state_abbr"] for r in table}
    assert all(abbr[p["county_fips"]] == p["org_state"] for p in us_projects), "a project placed outside its state"
    assert zip_check["agree"] >= 0.9 * zip_check["checked"], zip_check
    assert placed_sites == sum(len(v) for v in sites_by.values())

    # findings
    women_all = sum(r["women_45_64"] for r in table)
    none = [r for r in table if r["nih_menopause_projects"] == 0]
    nonmetro = [r for r in table if r["nonmetro"]]
    top = sorted(none, key=lambda r: -r["women_45_64"])[:10]
    findings = {
        "scope": "3,222 counties and county equivalents of the 50 states, the District of Columbia and Puerto Rico, "
                 "as the ACS 2020-2024 5-year estimates give them (Connecticut as its nine planning regions)",
        "women_45_64_total": women_all,
        "projects": {
            "core_projects_found": len({p["core_project_num"] for p in json.loads(
                (SRC / "nih-reporter-menopause.json").read_text(encoding="utf-8"))["projects"]}),
            "outside_us": foreign,
            "us_not_placed": len(projects) - len(us_projects),
            "us_placed_outside_table": len(outside),
            "placed_in_table": in_table,
            "zip_cross_check": zip_check,
        },
        "no_project_counties": {
            "definition": "Counties with no NIH core project that mentions menopause in its title or abstract, "
                          "fiscal years 2022 to 2026, at an organization in the county",
            "counties": len(none),
            "women_45_64": sum(r["women_45_64"] for r in none),
            "share_of_women_45_64_pct": pct(sum(r["women_45_64"] for r in none), women_all),
            "top_by_women_45_64": [{k: r[k] for k in ("fips", "county", "state", "women_45_64",
                                                      "health_center_sites", "nonmetro")} for r in top],
        },
        "nonmetro": {
            "definition": "Nonmetro counties are USDA ERS 2023 Rural-Urban Continuum Codes 4 to 9; shares are of all "
                          "women aged 45 to 64 in the table and of all projects placed in the table",
            "counties": len(nonmetro),
            "share_of_women_45_64_pct": pct(sum(r["women_45_64"] for r in nonmetro), women_all),
            "share_of_projects_pct": pct(sum(r["nih_menopause_projects"] for r in nonmetro), in_table),
            "projects": sum(r["nih_menopause_projects"] for r in nonmetro),
            "counties_with_a_project": sum(1 for r in nonmetro if r["nih_menopause_projects"]),
        },
        "health_centers_where_no_project": {
            "definition": "HRSA health center service delivery and look-alike sites in counties with no project",
            "sites": sum(r["health_center_sites"] for r in none),
            "share_of_placed_sites_pct": pct(sum(r["health_center_sites"] for r in none), placed_sites),
            "placed_sites": placed_sites,
            "sites_in_file": len(sites),
            "sites_without_county": sum(1 for s in sites if not s["county_fips"]),
            "sites_outside_table": sum(1 for s in sites if s["county_fips"] and s["county_fips"] not in fips_all),
        },
    }

    # evidence outputs
    EVID.mkdir(parents=True, exist_ok=True)
    with open(EVID / "county_table.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(table[0]), lineterminator="\n")
        w.writeheader()
        w.writerows(table)
    pcols = ["core_project_num", "appl_id", "title", "org_name", "org_city", "org_state", "zip", "county_fips",
             "placed_by", "ic", "activity_code", "first_fy", "last_fy", "title_match"]
    with open(EVID / "nih_projects.csv", "w", encoding="utf-8", newline="") as f:
        w = csv.DictWriter(f, fieldnames=pcols, extrasaction="ignore", lineterminator="\n")
        w.writeheader()
        w.writerows(projects)
    (EVID / "findings.json").write_text(json.dumps(findings, indent=1) + "\n", encoding="utf-8", newline="\n")

    # page data
    SITE.mkdir(parents=True, exist_ok=True)
    fields = ["fips", "county", "state_abbr", "women_45_64", "women_45_64_moe", "women_45_64_share_of_women_pct",
              "poverty_women_45_64_pct", "poverty_all_pct", "rucc_2023", "health_center_sites",
              "depression_adj_pct", "short_sleep_adj_pct", "high_blood_pressure_adj_pct",
              "no_health_insurance_adj_pct", "nih_menopause_projects", "nih_menopause_title_projects"]
    states = {}
    for r in table:
        states[r["fips"][:2]] = [r["state_abbr"], r["state"]]
    page = {"version": VERSION, "fields": fields, "rows": [[r[k] for k in fields] for r in table],
            "states": states, "rucc": {r["rucc_2023"]: r["rucc_description"] for r in table},
            "findings": findings}
    (SITE / "counties.json").write_text(json.dumps(page, separators=(",", ":")), encoding="utf-8", newline="\n")
    (SITE / "map.json").write_text(json.dumps(build_map(c, shapes["cb_2024_us_county_20m"][0],
                                                        shapes["cb_2024_us_state_20m"][0]),
                                              separators=(",", ":")), encoding="utf-8")
    (SITE / "state").mkdir(exist_ok=True)
    for st in sorted(states):
        hc, sv, pv = {}, {}, {}
        for f in sorted(x for x in fips_all if x[:2] == st):
            if sites_by[f]:
                sv[f] = [[s["name"], s["city"], s["location_type"], s["health_center_number"]]
                         for s in sorted(sites_by[f], key=lambda s: (s["city"], s["name"]))]
                hc.update({s["health_center_number"]: s["health_center"] for s in sites_by[f]})
            if proj_by[f]:
                pv[f] = [[p["appl_id"], p["core_project_num"], p["title"], p["org_name"], p["first_fy"], p["last_fy"],
                          p["title_match"]] for p in sorted(proj_by[f], key=lambda p: (-p["last_fy"], p["title"]))]
        (SITE / "state" / f"{st}.json").write_text(
            json.dumps({"health_centers": hc, "sites": sv, "projects": pv}, separators=(",", ":"),
                       ensure_ascii=False), encoding="utf-8", newline="\n")

    outputs = sorted([*EVID.glob("*.csv"), EVID / "findings.json", *SITE.rglob("*.json")])
    manifest = {
        "dataset": "menopause reach county table", "version": VERSION,
        "inputs": {**json.loads((SRC / "sources.json").read_text(encoding="utf-8")),
                   **{n: {"url": SHAPES + n + ".zip", "retrieved": utc_day(f), "sha256": h}
                      for n, (f, h) in shapes.items()}},
        "extracts": {p.name: sha256(p) for p in sorted(SRC.iterdir()) if p.name != "sources.json"},
        "outputs": {p.as_posix(): {"bytes": p.stat().st_size, "sha256": sha256(p)} for p in outputs},
        "rows": {"county_table": len(table), "nih_projects": len(projects)},
    }
    (EVID / "manifest.json").write_text(json.dumps(manifest, indent=1) + "\n", encoding="utf-8", newline="\n")
    print(json.dumps(findings, indent=1))
    print("page data bytes:", sum(p.stat().st_size for p in SITE.rglob("*.json")))


if __name__ == "__main__":
    main()
