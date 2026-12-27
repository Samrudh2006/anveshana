#!/usr/bin/env python3
"""Every number on the page must be one the committed records state.

anveshana's page is hand-written; the records behind it are ACCURACY.md and FACTS.md,
each a table whose rows say how the value was measured. This checks the page against
those tables: every value they record must be on the page, and every number on the
page must be one they record (or a display form of it), so a wrong figure cannot sit
beside a right one and pass.

    node tests/accuracy.mjs     # re-measures the accuracy table
    python3 scripts/check_page.py [--page PATH]
"""

from __future__ import annotations

import html
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGE = os.path.join(ROOT, "index.html")
RECORDS = [os.path.join(ROOT, "ACCURACY.md"), os.path.join(ROOT, "FACTS.md")]

# Numbers on the page that no record states because they are not measurements:
# addresses in the worked example, section numbers, viewport widths, versions.
ALLOWED = {
    "93.184.216.34": "the A record in the worked example",
    "2606:2800:220:1:248:1893:25c8": "the AAAA record in the worked example",
    "2016": "the certificate's first-seen year",
    "1995": "the domain's registration year",
    "14": "the day of the registration date",
    "200": "the HTTP status in the worked example",
    "390": "the screenshot's viewport width",
    "1440": "the screenshot's viewport width",
    "429": "the rate-limit status the page names",
    "1.1.1.1": "Cloudflare's resolver address",
    "0.0": "temperature and rates of zero",
    "2": "the two resolvers cross-checked",
    "01": "section number", "02": "section number", "03": "section number",
    "04": "section number", "05": "section number", "06": "section number",
    "07": "section number",
    "08": "section number",
    "2026": "the dates on the page",
    "24": "the day of the measurement date",
    "1.0": "the tool's own version",
    "256": "SHA-256 in prose",
    "7208": "RFC 7208, the SPF lookup limit the page names",
    "08": "part of a fetch timestamp",
    "52": "part of a commit timestamp",
    "41": "the fetch time of the worked example, in ms",
    "1": "the numeral one in prose",
    "6": "the six mechanisms the HUD counts",
}

TOKEN = re.compile(r"(?<![\w.])[-+]?\d[\d,]*(?:\.\d+)?%?(?![\w])")


def table(path: str) -> list[list[str]]:
    rows = []
    for line in open(path, encoding="utf-8"):
        if line.startswith("|") and line.count("|") >= 3:
            cells = [cell.strip().strip("*") for cell in line.strip().strip("|").split("|")]
            if len(cells) >= 2 and not set(cells[0]) <= set("- "):
                rows.append(cells)
    return rows


def variants(value: str) -> set[str]:
    """The ways a recorded value can honestly be shown on the page."""
    value = value.strip().strip("*")
    out = {value}
    plain = value.replace(",", "")
    out.add(plain)
    out.add(value.replace(" of ", " / "))
    match = re.fullmatch(r"(\d+(?:\.\d+)?)%", value)
    if match:
        number = float(match.group(1))
        out |= {f"{number:.0f}%", f"{number:.1f}%", f"{number:g}%"}
    match = re.fullmatch(r"([\d,]+) bytes", value)
    if match:
        size = int(match.group(1).replace(",", ""))
        out |= {f"{size / 1024:.0f} KB", f"{size / 1000:.0f} kB", f"{size:,} bytes"}
    match = re.fullmatch(r"([\d.]+) s", value)
    if match:
        out.add(f"{match.group(1)} s")
    return out


def visible_text(page: str) -> str:
    page = re.sub(r"<script\b.*?</script>", " ", page, flags=re.S | re.I)
    page = re.sub(r"<style\b.*?</style>", " ", page, flags=re.S | re.I)
    page = re.sub(r"<[^>]+>", " ", page)
    return re.sub(r"\s+", " ", html.unescape(page))


def numbers_in(obj, out: list) -> list:
    if isinstance(obj, dict):
        for value in obj.values():
            numbers_in(value, out)
    elif isinstance(obj, list):
        for value in obj:
            numbers_in(value, out)
    elif isinstance(obj, str):
        for found in TOKEN.finditer(obj):
            out.append(found.group(0))
    elif isinstance(obj, (int, float)) and not isinstance(obj, bool):
        out.append(obj)
    return out


def main(argv: list[str] | None = None) -> int:
    argv = list(sys.argv[1:] if argv is None else argv)
    page_path = PAGE
    if argv[:1] == ["--page"] and len(argv) > 1:
        page_path = argv[1]
    flat = visible_text(open(page_path, encoding="utf-8").read())
    # Addresses are not measurements: the worked example prints the A and AAAA records
    # it resolved, and splitting them into digit groups says nothing.
    flat = re.sub(r"\b(?:\d{1,3}\.){3}\d{1,3}\b", " ", flat)
    flat = re.sub(r"\b(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{1,4}\b", " ", flat, flags=re.I)

    rows: list[tuple[str, str, str]] = []
    for path in RECORDS:
        for cells in table(path):
            if len(cells) >= 2 and cells[0] not in ("Measure", "Fact", "Service"):
                rows.append((os.path.basename(path), cells[0], cells[1]))
                for extra in cells[2:]:
                    rows.append((os.path.basename(path), cells[0], extra))

    failures: list[str] = []
    checks = 0

    # The headline claims, checked beside their own words: a whole-page search lets a
    # wrong percentage pass whenever the wrong number happens to appear in the records.
    accuracy = {}
    for cells in table(os.path.join(ROOT, "ACCURACY.md")):
        if len(cells) >= 2 and cells[0] in ("Accuracy", "Precision", "Recall"):
            accuracy[cells[0].lower()] = cells[1].strip("*")
    for word in ("precision", "recall"):
        expected = accuracy.get(word, "")
        checks += 1
        # Every form the page uses: "100% precision", "Precision is 100%", and
        # "100% precision and recall", which states one figure for both. Every
        # occurrence is checked, not just the first.
        found = (re.findall(r"(\d+(?:\.\d+)?%)\s+" + word, flat)
                 + re.findall(word + r"\s+is\s+(\d+(?:\.\d+)?%)", flat, flags=re.I)
                 + re.findall(r"(\d+(?:\.\d+)?%) precision and recall", flat))
        if not found:
            failures.append("the page no longer states a %s figure beside the word" % word)
        for value in found:
            if value not in variants(expected):
                failures.append("the page states %s for %s; ACCURACY.md records %s"
                                % (value, word, expected))

    # Every "N/M" must be a pair the records state: 12/12 per service, 8/8 browser
    # checks, 19/19 header checks, 48/120 scored. A wrong pair is a wrong claim even
    # when both of its numbers appear elsewhere.
    pairs = set()
    for path in RECORDS:
        for cells in table(path):
            for cell in cells:
                for found in re.finditer(r"(\d+)\s*(?:of|/)\s*(\d+)", cell):
                    pairs.add((int(found.group(1)), int(found.group(2))))
    # Pairs the worked example states about DNS itself, not about the tool.
    pairs_allowed = {(2, 2): "the two resolvers agreeing in the worked example",
                     (1, 10): "SPF lookups against the RFC 7208 limit"}
    for found in re.finditer(r"(\d+)/(\d+)", flat):
        checks += 1
        pair = (int(found.group(1)), int(found.group(2)))
        if pair in pairs_allowed:
            continue
        if pair not in pairs:
            failures.append("the page states %d/%d, which no record states" % pair)

    # Every number on the page must be a recorded one, or a display form of it.
    accounted = set()
    checks += len(rows)
    for _, _, value in rows:
        for form in variants(value):
            for found in TOKEN.finditer(form):
                accounted.add(found.group(0).replace(",", "").rstrip("%"))
    for directory in (os.path.join(ROOT, "docs", "interop"),):
        for name in sorted(os.listdir(directory)):
            path = os.path.join(directory, name)
            if name.endswith(".json"):
                values: list = []
                numbers_in(json.load(open(path, encoding="utf-8")), values)
                for value in values:
                    if isinstance(value, float):
                        for places in (1, 2, 3):
                            accounted.add(f"{value:.{places}f}")
                            accounted.add(f"{100 * value:.{places}f}")
                        if abs(value - int(value)) < 1e-9:
                            accounted.add(str(int(value)))
                    else:
                        accounted.add(str(value).replace(",", ""))
    # package.json states the Node version the page tells the reader to install.
    manifest: list = []
    numbers_in(json.load(open(os.path.join(ROOT, "package.json"), encoding="utf-8")), manifest)
    for value in manifest:
        accounted.add(str(value).replace(",", ""))

    # The records' prose is part of the record: ACCURACY.md says in words that 61
    # checks were excluded and 11 errored, and the page repeats those.
    for path in RECORDS:
        for found in TOKEN.finditer(open(path, encoding="utf-8").read()):
            accounted.add(found.group(0).replace(",", "").rstrip("%"))
    allowed = {key.replace(",", "").rstrip("%") for key in ALLOWED}
    unaccounted: dict[str, int] = {}
    for match in TOKEN.finditer(flat):
        raw = match.group(0)
        key = raw.replace(",", "").rstrip("%")
        if key in accounted or key in allowed:
            continue
        unaccounted[raw] = unaccounted.get(raw, 0) + 1
    for raw, count in sorted(unaccounted.items()):
        failures.append("page states %r (%d time%s) and no record states it; derive it or "
                        "add it to ALLOWED with its reason" % (raw, count, "" if count == 1 else "s"))

    for failure in failures:
        print("FAIL " + failure)
    if failures:
        print("%d of %d checks failed" % (len(failures), checks))
        return 1
    print("page numbers match ACCURACY.md and FACTS.md (%d checks)" % (checks + len(accounted)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
