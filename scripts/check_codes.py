"""Re-check every LOINC, SNOMED CT, RxNorm, ICD-10-CM and UMLS code in elements/ against a UMLS release (MRCONSO.RRF).

    MCDE_UMLS_META=/path/to/2026AA/META py -3.12 scripts/check_codes.py
    MCDE_UMLS_SSH=host MCDE_UMLS_META=/path/on/host/META py -3.12 scripts/check_codes.py

A UMLS license is needed to hold the files (https://www.nlm.nih.gov/research/umls/). For each code the check
needs an English atom in the right source (LNC, SNOMEDCT_US, RXNORM, ICD10CM) that is not suppressed, and the
recorded display must be one of that code's English names. A UMLS code is a CUI; its display must be one of the CUI's
English names. CDC Race and Ethnicity is not in the UMLS; those codes are listed as not checked here (each records
where it was looked up in verified_in).
"""
import os
import pathlib
import subprocess
import sys

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import mcde  # noqa: E402

SAB = {"LOINC": "LNC", "SNOMED CT": "SNOMEDCT_US", "RxNorm": "RXNORM", "ICD-10-CM": "ICD10CM"}


def all_codes(elements):
    for e in elements:
        for c in e["codes"]:
            yield e["id"], c
        for a in e.get("answers", []):
            for c in a.get("codes", []):
                yield "%s answer %s" % (e["id"], a["value"]), c


def mrconso_lines(patterns):
    meta = os.environ.get("MCDE_UMLS_META")
    if not meta:
        sys.exit("Set MCDE_UMLS_META to the UMLS META folder (and MCDE_UMLS_SSH to read it on another host).")
    path = meta.rstrip("/\\") + "/MRCONSO.RRF"
    host = os.environ.get("MCDE_UMLS_SSH")
    cmd = ["ssh", host, "grep -F -f - '%s'" % path] if host else ["grep", "-F", "-f", "-", path]
    # Bytes in and out: text mode on Windows would send CRLF patterns.
    r = subprocess.run(cmd, input=("\n".join(sorted(patterns)) + "\n").encode(), capture_output=True)
    if r.returncode not in (0, 1):
        sys.exit("grep failed: " + r.stderr.decode("utf-8", "replace")[-500:])
    return r.stdout.decode("utf-8").splitlines()


def main():
    codes = list(all_codes(mcde.load()))
    elsewhere = [(w, c) for w, c in codes if c["system"] not in SAB and c["system"] != "UMLS"]
    codes = [(w, c) for w, c in codes if (w, c) not in elsewhere]
    patterns = set()
    for _, c in codes:
        patterns.add("%s|ENG|" % c["code"] if c["system"] == "UMLS" else "|%s|" % c["code"])
    by_code, by_cui = {}, {}
    for line in mrconso_lines(patterns):
        f = line.split("|")
        if len(f) < 17 or f[1] != "ENG":
            continue
        by_cui.setdefault(f[0], set()).add(f[14].lower())
        by_code.setdefault((f[11], f[13]), []).append((f[14].lower(), f[16]))
    errors = []
    for where, c in codes:
        if c["system"] == "UMLS":
            names = by_cui.get(c["code"])
            if not names:
                errors.append("%s: UMLS %s not found" % (where, c["code"]))
            elif c["display"].lower() not in names:
                errors.append("%s: UMLS %s display %r is not one of its names" % (where, c["code"], c["display"]))
            continue
        atoms = by_code.get((SAB[c["system"]], c["code"]))
        if not atoms:
            errors.append("%s: %s %s not found" % (where, c["system"], c["code"]))
        elif all(s != "N" for _, s in atoms):
            errors.append("%s: %s %s is suppressed or obsolete" % (where, c["system"], c["code"]))
        elif not c["verified_in"]["source"].startswith("UMLS"):
            continue  # display was read in a newer release (verified_in names it); the UMLS copy may lag
        elif c["display"].lower() not in {n for n, s in atoms if s == "N"}:  # a current name, not a retired one
            errors.append("%s: %s %s display %r is not one of its names" % (where, c["system"], c["code"], c["display"]))
    for e in errors:
        print(e)
    print("%d codes checked against MRCONSO, %d problems; %d codes not in the UMLS, not checked here"
          % (len(codes), len(errors), len(elsewhere)))
    sys.exit(1 if errors else 0)


if __name__ == "__main__":
    main()
