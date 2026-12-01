"""Every check in one command.

    py -3.12 scripts/check.py            (Windows)
    python3 scripts/check.py             (elsewhere)

Options: --no-pages skips the headless page check; --codes also re-checks every code against UMLS
(needs MCDE_UMLS_META or MCDE_UMLS_SSH and MCDE_UMLS_META; see scripts/check_codes.py).

The official HL7 FHIR validator runs on every FHIR export when MCDE_FHIR_VALIDATOR names validator_cli.jar
(https://github.com/hapifhir/org.hl7.fhir.core/releases) and Java 17 or later is on PATH or named by MCDE_JAVA. It
checks codes against https://tx.fhir.org, so it needs the network; the first run downloads FHIR packages. Without the
jar or Java the check is reported as SKIP, never as passed.
"""
import hashlib
import json
import os
import pathlib
import re
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import mcde  # noqa: E402
import translations  # noqa: E402

ROOT = mcde.ROOT


def check_elements(elements):
    from jsonschema import Draft202012Validator

    schema = json.loads((ROOT / "schema" / "element.schema.json").read_text(encoding="utf-8"))
    Draft202012Validator.check_schema(schema)
    validator = Draft202012Validator(schema)
    errors = []
    by_id = {}
    order = {}
    for i, e in enumerate(elements):
        for err in validator.iter_errors(mcde.clean(e)):
            errors.append("%s: schema: %s at %s" % (e["_file"], err.message, "/".join(map(str, err.absolute_path))))
        if e.get("id") + ".json" != e["_file"]:
            errors.append("%s: file name does not match id %s" % (e["_file"], e.get("id")))
        if e["id"] in by_id:
            errors.append("%s: duplicate id" % e["id"])
        by_id[e["id"]] = e
        order[e["id"]] = i
        tier_letter = mcde.ID_RE.match(e["id"]).group(1)
        expected = {"c": "core", "k": "core", "s": "supplemental", "x": "exploratory"}[tier_letter]
        # Ids are never reused or renamed, so a supplemental element moved up to the core keeps its s id.
        if e["tier"] != expected and not (tier_letter == "s" and e["tier"] == "core"):
            errors.append("%s: id letter says %s, tier is %s" % (e["id"], expected, e["tier"]))
        if tier_letter == "k" and e["type"] != "computed":
            errors.append("%s: k ids are computed elements" % e["id"])
        values = [a["value"] for a in e.get("answers", [])]
        if len(values) != len(set(values)):
            errors.append("%s: answer values repeat" % e["id"])
        if e["type"] not in ("single", "multiple", "computed") and "answers" in e:
            errors.append("%s: %s elements have no answers" % (e["id"], e["type"]))
        for c in e.get("codes", []) + [c for a in e.get("answers", []) for c in a.get("codes", [])]:
            if not c.get("verified_in", {}).get("source") or not c["verified_in"].get("date"):
                errors.append("%s: code %s %s has no verified_in" % (e["id"], c.get("system"), c.get("code")))
            if c.get("system") == "LOINC" and not c["code"].startswith("LA") and "status" not in c:
                errors.append("%s: LOINC %s has no LOINC status" % (e["id"], c["code"]))
        if e["type"] == "reference" and ("question" in e or "answers" in e or "help" in e):
            errors.append("%s: reference elements carry no question, help or answers" % e["id"])

    for e in elements:
        _, conds = mcde.conditions(e.get("show_if"))
        for c in conds:
            target = by_id.get(c["q"])
            if not target:
                errors.append("%s: show_if refers to unknown %s" % (e["id"], c["q"]))
                continue
            if order[c["q"]] >= order[e["id"]]:
                errors.append("%s: show_if refers to %s, which is not earlier" % (e["id"], c["q"]))
            if target["module"] != e["module"]:
                errors.append("%s: show_if refers to %s in another module (REDCap readers drop cross-form rules)" % (e["id"], c["q"]))
            if target["type"] in ("single", "multiple"):
                if c["op"] not in ("=", "answered", "unanswered"):
                    errors.append("%s: show_if uses %s on a choice question" % (e["id"], c["op"]))
                if c["op"] == "=" and c["value"] not in [a["value"] for a in target["answers"]]:
                    errors.append("%s: show_if value %s is not an answer of %s" % (e["id"], c["value"], c["q"]))
            elif target["type"] not in ("integer", "decimal"):
                if c["op"] not in ("answered", "unanswered"):
                    errors.append("%s: show_if on a %s question can only test answered" % (e["id"], target["type"]))
        for src in e.get("computed", {}).get("from", []):
            if src not in by_id:
                errors.append("%s: computed from unknown %s" % (e["id"], src))
    return errors


def _norm(text):
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9 ]", " ", text.lower())).strip().split()


def check_licensed_text(elements):
    lines = (ROOT / "scripts" / "licensed_shingles.txt").read_text(encoding="utf-8").splitlines()
    guard = {l.strip() for l in lines if l.strip() and not l.startswith("#")}
    errors = []
    for e in elements:
        texts = [e.get("question", ""), e.get("help", ""), e.get("group", {}).get("stem", "")]
        texts += [a["label"] for a in e.get("answers", [])]
        for t in texts:
            w = _norm(t)
            for i in range(len(w) - 3):
                if hashlib.sha256(" ".join(w[i:i + 4]).encode()).hexdigest()[:16] in guard:
                    errors.append("%s: text matches licensed item wording: %r" % (e["id"], t))
                    break
    return errors


def check_coverage(elements):
    """Every concept the notice names is its own words and maps to elements, a response box or a stated reason."""
    cov = json.loads((ROOT / "coverage" / "notice-concepts.json").read_text(encoding="utf-8"))
    flat = lambda t: re.sub(r"\s+", " ", t)  # noqa: E731
    notice = flat((ROOT / cov["text"]).read_text(encoding="utf-8"))
    ids = {e["id"] for e in elements}
    errors, seen = [], set()
    for i, c in enumerate(cov["concepts"]):
        where = "coverage concept %d (%s)" % (i + 1, c.get("concept"))
        kinds = [k for k in ("elements", "response", "left_out") if k in c]
        if len(kinds) != 1:
            errors.append("%s: needs exactly one of elements, response or left_out, has %s" % (where, kinds or "none"))
        if c.get("topic") not in range(1, 7) or not c.get("list"):
            errors.append("%s: topic must be 1 to 6 and list must be named" % where)
        if flat(c.get("concept", "")) not in notice:
            errors.append("%s: not word for word in %s" % (where, cov["text"]))
        if (c.get("topic"), c.get("list"), c.get("concept")) in seen:
            errors.append("%s: listed twice" % where)
        seen.add((c.get("topic"), c.get("list"), c.get("concept")))
        if "elements" in c and not c["elements"]:
            errors.append("%s: elements is empty" % where)
        for x in c.get("elements", []):
            if x not in ids:
                errors.append("%s: names %s, which does not exist" % (where, x))
        if "response" in c and c["response"] not in cov["responses"]:
            errors.append("%s: response box %r is not one of %s" % (where, c["response"], cov["responses"]))
        if "left_out" in c and not re.fullmatch(r"[A-Z][^.]*(\.[^ .][^.]*)*\.", c["left_out"]):
            errors.append("%s: left_out needs a one-sentence reason" % where)
    return errors


def check_exports():
    """Regenerate every export into a temporary folder and compare byte for byte."""
    build = ROOT / "scripts" / "build.py"
    if not build.exists():
        return ["scripts/build.py missing"]
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="mcde-build-"))
    try:
        r = subprocess.run([sys.executable, str(build), "--out", str(tmp)], capture_output=True, text=True)
        if r.returncode:
            return ["build failed: " + (r.stderr or r.stdout)[-2000:]]
        errors = []
        for f in sorted(p for p in tmp.rglob("*") if p.is_file()):
            rel = f.relative_to(tmp)
            committed = ROOT / rel
            if not committed.exists():
                errors.append("%s is not committed; run scripts/build.py" % rel.as_posix())
            elif committed.read_bytes() != f.read_bytes():
                errors.append("%s differs from a fresh build; run scripts/build.py" % rel.as_posix())
        return errors
    finally:
        shutil.rmtree(tmp, ignore_errors=True)


def run(cmd):
    r = subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
    out = (r.stdout + r.stderr).strip()
    return [] if r.returncode == 0 else [" ".join(cmd) + " failed:\n" + out[-4000:]]


def hl7_validator():
    """Errors from the HL7 FHIR validator on every FHIR export, or a string saying why it could not run."""
    jar = os.environ.get("MCDE_FHIR_VALIDATOR")
    java = os.environ.get("MCDE_JAVA") or shutil.which("java")
    if not jar or not pathlib.Path(jar).is_file():
        return "MCDE_FHIR_VALIDATOR is not set to validator_cli.jar"
    if not java:
        return "no Java found (put java on PATH or set MCDE_JAVA)"
    files = sorted(str(p) for d in ("fhir", "valuesets") for p in (ROOT / "exports" / d).rglob("*.json"))
    tmp = pathlib.Path(tempfile.mkdtemp(prefix="mcde-hl7-"))
    try:
        # The validator reads a Bundle as one resource, so the local CodeSystems go in one file each; then it checks
        # every answer code against its CodeSystem.
        (tmp / "cs").mkdir()
        bundle = json.loads((ROOT / "exports" / "valuesets" / "menopause-cdes-codesystems.json").read_text(encoding="utf-8"))
        for entry in bundle["entry"]:
            (tmp / "cs" / (entry["resource"]["id"] + ".json")).write_text(json.dumps(entry["resource"]), encoding="utf-8")
        out = tmp / "outcome.json"
        r = subprocess.run([java, "-jar", jar, *files, "-version", "4.0.1", "-ig", str(ROOT / "exports" / "fhir" / "extensions"),
                            "-ig", str(tmp / "cs"), "-ig", "hl7.fhir.uv.sdc#3.0.0", "-output", str(out)],
                           cwd=ROOT, capture_output=True, text=True, encoding="utf-8", errors="replace")
        if not out.exists():
            return ["validator gave no result: " + (r.stdout + r.stderr)[-3000:]]
        outcome = json.loads(out.read_text(encoding="utf-8"))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    errors = []
    for entry in outcome.get("entry", [{"resource": outcome}]):
        oo = entry["resource"]
        where = next((x.get("valueString") for x in oo.get("extension", []) if x.get("url", "").endswith("-file")), "")
        for i in oo.get("issue", []):
            if i["severity"] in ("error", "fatal"):
                errors.append("%s %s: %s" % (pathlib.Path(where).name, (i.get("expression") or [""])[0],
                                              i.get("details", {}).get("text", "")))
    return errors


def main():
    args = sys.argv[1:]
    elements = mcde.load()
    checks = [
        ("elements: schema, ids, branching, codes", lambda: check_elements(elements)),
        ("no licensed item wording", lambda: check_licensed_text(elements)),
        ("every notice concept mapped (coverage/notice-concepts.json)", lambda: check_coverage(elements)),
        ("translations cover their elements and match the current English", lambda: translations.check(elements)),
        ("translations test", lambda: run([sys.executable, "scripts/test/test_translations.py"])),
        ("exports regenerate byte-identical", check_exports),
        ("reading level test", lambda: run([sys.executable, "scripts/test/test_reading_level.py"])),
        ("FHIR R4 Questionnaire, structural", lambda: run([sys.executable, "scripts/check_fhir.py"])),
        ("HL7 FHIR validator, every FHIR export", hl7_validator),
        ("stage calculator tests", lambda: run(["node", "--test", "scripts/test/"])),
        ("PubMed IDs and cites", lambda: run([sys.executable, "scripts/check_pmids.py"])),
        ("pooled NHANES harmonizer tests", lambda: run([sys.executable, "scripts/pooled/test_harmonize.py"])),
    ]
    if "--no-pages" not in args:
        checks.append(("pages at 375, 768 and 1440 px", lambda: run(["node", "scripts/check_pages.mjs"])))
        checks.append(("Check a study page, end to end", lambda: run(["node", "scripts/check_study/check_page.mjs"])))
    if "--codes" in args:
        checks.append(("codes against UMLS", lambda: run([sys.executable, "scripts/check_codes.py"])))
    failed = skipped = 0
    for name, fn in checks:
        errs = fn()
        if isinstance(errs, str):  # could not run: say so, never count it as passed
            print("SKIP  %s: %s" % (name, errs))
            skipped += 1
            continue
        print(("PASS  " if not errs else "FAIL  ") + name)
        for e in errs[:40]:
            print("      " + e)
        if len(errs) > 40:
            print("      ... %d more" % (len(errs) - 40))
        failed += bool(errs)
    print("%d element files; %d of %d checks failed%s" % (len(elements), failed, len(checks) - skipped,
                                                          "; %d not run (SKIP above)" % skipped if skipped else ""))
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()
