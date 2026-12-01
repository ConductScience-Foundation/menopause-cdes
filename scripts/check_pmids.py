"""Check every PubMed ID cited in elements/ against PubMed (NCBI E-utilities esummary).

Each cite is "First author initials, Journal, Year". The check needs the ID to exist and its first author, journal
abbreviation and year to match the cite. Requests carry tool=menopause-cdes and no email; set NCBI_API_KEY to use a key.
"""
import json
import os
import pathlib
import sys
import unicodedata
import urllib.parse
import urllib.request

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import mcde  # noqa: E402

URL = "https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi"


def plain(s):
    return unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower().strip()


def cited(elements):
    refs = {}
    for e in elements:
        groups = [e.get("references", [])] + [t["references"] for t in e.get("rodent", [])]
        for r in (r for g in groups for r in g):
            refs.setdefault(r["pmid"], {})[r["cite"]] = e["id"]
    return refs


def main():
    refs = cited(mcde.load())
    params = {"db": "pubmed", "id": ",".join(sorted(refs)), "retmode": "json", "tool": "menopause-cdes"}
    if os.environ.get("NCBI_API_KEY"):
        params["api_key"] = os.environ["NCBI_API_KEY"]
    data = urllib.parse.urlencode(params).encode()
    with urllib.request.urlopen(urllib.request.Request(URL, data=data), timeout=60) as r:
        result = json.load(r)["result"]
    errors = []
    for pmid, cites in sorted(refs.items()):
        d = result.get(pmid)
        if not d or "error" in d:
            errors.append("%s: not found in PubMed (%s)" % (pmid, ", ".join(cites.values())))
            continue
        author = plain((d.get("authors") or [{}])[0].get("name", ""))
        years = d.get("pubdate", "")[:4] + " " + d.get("epubdate", "")[:4]
        for cite, where in cites.items():
            parts = [p.strip() for p in cite.split(",")]
            if len(parts) < 3:
                errors.append("%s %s: cite %r is not 'Author, Journal, Year'" % (where, pmid, cite))
                continue
            first, journal, year = parts[0], ", ".join(parts[1:-1]), parts[-1]
            if plain(first.split()[0]) != author.split()[0]:
                errors.append("%s %s: first author %r, PubMed has %r" % (where, pmid, first, author))
            if plain(journal) != plain(d.get("source", "")):
                errors.append("%s %s: journal %r, PubMed has %r" % (where, pmid, journal, d.get("source")))
            if year not in years:
                errors.append("%s %s: year %s, PubMed has %s" % (where, pmid, year, years.strip()))
    for e in errors:
        print(e)
    print("%d PubMed IDs checked, %d problems" % (len(refs), len(errors)))
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
