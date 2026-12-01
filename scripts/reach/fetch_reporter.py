"""Save NIH RePORTER projects that mention menopause, fiscal years 2022-2026.

Writes evidence/reach/sources/nih-reporter-menopause.json: the exact queries, the retrieval time and
the selected fields of every matching project record. Run from the repository root:

    py -3.12 scripts/reach/fetch_reporter.py
"""
import datetime
import json
import pathlib
import time
import urllib.request

API = "https://api.reporter.nih.gov/v2/projects/search"
OUT = pathlib.Path("evidence/reach/sources/nih-reporter-menopause.json")
FISCAL_YEARS = [2022, 2023, 2024, 2025, 2026]
TERMS = ('menopause OR menopausal OR perimenopause OR perimenopausal OR postmenopause OR postmenopausal '
         'OR "hot flashes" OR "hot flash" OR "vasomotor symptoms"')
FIELDS = ["ApplId", "SubprojectId", "FiscalYear", "ProjectNum", "CoreProjectNum", "ProjectTitle",
          "Organization", "GeoLatLon", "AgencyIcAdmin", "ActivityCode", "AwardAmount", "ProjectStartDate",
          "ProjectEndDate"]
PAGE = 500


def criteria(search_field):
    return {"fiscal_years": FISCAL_YEARS,
            "advanced_text_search": {"operator": "advanced", "search_field": search_field, "search_text": TERMS}}


def post(body):
    req = urllib.request.Request(API, data=json.dumps(body).encode(), method="POST",
                                 headers={"Content-Type": "application/json", "Accept": "application/json"})
    with urllib.request.urlopen(req, timeout=120) as r:
        return json.load(r)


def fetch(search_field):
    rows, offset, total = [], 0, None
    while total is None or offset < total:
        page = post({"criteria": criteria(search_field), "include_fields": FIELDS, "offset": offset,
                     "limit": PAGE, "sort_field": "appl_id", "sort_order": "asc"})
        total = page["meta"]["total"]
        assert total < 15000, "RePORTER pages stop at offset 14,999; split the query"
        rows += page["results"]
        offset += PAGE
        time.sleep(1.5)  # RePORTER asks for no more than one request per second
    assert len(rows) == total, (len(rows), total)
    return rows, total


def keep(p):
    o = p.get("organization") or {}
    return {
        "appl_id": p["appl_id"], "subproject_id": p.get("subproject_id"), "fiscal_year": p["fiscal_year"],
        "project_num": p.get("project_num"), "core_project_num": p.get("core_project_num"),
        "title": p.get("project_title"), "org_name": o.get("org_name"), "org_city": o.get("org_city"),
        "org_state": o.get("org_state"), "org_zipcode": o.get("org_zipcode"), "org_country": o.get("org_country"),
        "lat": (p.get("geo_lat_lon") or {}).get("lat"), "lon": (p.get("geo_lat_lon") or {}).get("lon"),
        "ic": (p.get("agency_ic_admin") or {}).get("abbreviation"), "activity_code": p.get("activity_code"),
        "award_amount": p.get("award_amount"), "start": p.get("project_start_date"), "end": p.get("project_end_date"),
    }


def main():
    retrieved = datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")
    broad, broad_total = fetch("projecttitle,abstracttext")
    title, title_total = fetch("projecttitle")
    title_ids = sorted({p["appl_id"] for p in title})
    broad_ids = {p["appl_id"] for p in broad}
    assert set(title_ids) <= broad_ids, "a title match must also be a title-or-abstract match"
    OUT.write_text(json.dumps({
        "source": "NIH RePORTER API v2, " + API,
        "retrieved": retrieved,
        "query": {"criteria": criteria("projecttitle,abstracttext"), "include_fields": FIELDS},
        "title_query": {"criteria": criteria("projecttitle")},
        "totals": {"title_or_abstract": broad_total, "title": title_total},
        "title_appl_ids": title_ids,
        "projects": sorted((keep(p) for p in broad), key=lambda r: r["appl_id"]),
    }, indent=1, ensure_ascii=False) + "\n", encoding="utf-8", newline="\n")
    print(f"{broad_total} records match in title or abstract, {title_total} in title; wrote {OUT}")


if __name__ == "__main__":
    main()
