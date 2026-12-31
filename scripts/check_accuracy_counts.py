#!/usr/bin/env python3
"""Fail when the accuracy numbers in ACCURACY.md or the README stop matching the run record.

The numbers are computed from the committed run at tests/results/accuracy-*.json,
never retyped: scored checks, true positives, true negatives, excluded and errored
all come from that file, and every per-service row is checked against it too.
"""
import json
import pathlib
import re
import sys

root = pathlib.Path(__file__).resolve().parent.parent
runs = sorted((root / "tests/results").glob("accuracy-*.json"))
if not runs:
    sys.exit("no run record at tests/results/accuracy-*.json - refusing to pass without one")
data = json.loads(runs[-1].read_text(encoding="utf-8"))
summary = data.get("summary", data)
rows = data["rows"]
checks = summary["checksRun"]
scored = sum(1 for r in rows if r.get("truth") in ("exists", "absent"))
errors = sum(1 for r in rows if r.get("tool") == "error")
unverifiable = sum(1 for r in rows if r.get("truth") == "unverifiable" and r.get("tool") != "error")
by = data["bySite"]
tp = sum(v["tp"] for v in by.values())
tn = sum(v["tn"] for v in by.values())

doc = (root / "ACCURACY.md").read_text(encoding="utf-8")
readme = (root / "README.md").read_text(encoding="utf-8")
bad = []
def want(text, needle, label):
    if needle not in text:
        bad.append(f"{label}: expected {needle!r}")

want(doc, f"| Scored checks | {scored} of {checks} |", "ACCURACY.md")
want(doc, f"| True positives / true negatives | {tp} / {tn} |", "ACCURACY.md")
want(doc, f"| Unverifiable | {unverifiable} |", "ACCURACY.md")
want(doc, f"100% over {scored}.", "ACCURACY.md")
want(readme, f"over {checks} checks, {scored} of them scoreable", "README.md")
want(readme, f"dumps all {checks} rows", "README.md")
want(readme, f"{unverifiable} checks were excluded", "README.md")
want(readme, f"Another {errors} errored", "README.md")
# The bar colour belongs to theme.css, not to this guard and not to the page. The
# chart names the token; the hex lives in one place. Read it there and fail loudly
# if it is missing - a hardcoded hex here turns a palette change into a red check,
# and an empty read would turn a wrong chart into a green one.
theme = (root / "theme.css").read_text(encoding="utf-8")
_accent = re.search(r"--accent:\s*(#[0-9A-Fa-f]{6})", theme)
if not _accent:
    sys.exit("theme.css defines no --accent - cannot check the chart's bar colour")
accent = _accent.group(1).lower()
BAR = 'style="fill:var(--accent)"' 
page = (root / "index.html").read_text(encoding="utf-8")
app = (root / "assets/app.js").read_text(encoding="utf-8")
want(page, f"{scored} scored of {checks}", "index.html")
want(page, f"{tp} true positives, 0 false positives over {scored} scored checks", "index.html")
want(page, f"{tn} true negatives, 0 false negatives", "index.html")
want(page, f"0 false positives of {scored}", "index.html")
want(app, f"over {scored}\n        scored checks of {checks}", "assets/app.js")
# The chart draws a bar per scored service, so a scored service missing a bar is
# the chart being wrong. 470 is the track width and 12 the checks per service.
for site, v in by.items():
    n = v["tp"] + v["fp"] + v["fn"] + v["tn"]
    if n != 12:
        continue
    want(page, f">{site}</text>", f"index.html chart bar for {site}")
    width = round(470 * n / 12, 1)
    want(page, f'width="{width}" height="14" {BAR}', f"index.html bar width for {site}")
# And the chart itself must not paint a literal: a chart that names the hex passes a
# colour check while ignoring the palette it is supposed to read. This reads the
# chart's own subtree, not the page - the first version tested the hex against the
# whole document and went red on the comment above the chart that explains why the
# fills are tokens. A guard that cannot tell a note from a violation gets turned
# off the first time it is inconvenient.
chart = re.search(r'<svg\b[^>]*aria-label="Correct verdicts[^"]*".*?</svg>', page, re.S)
if not chart:
    sys.exit("index.html has no accuracy chart for this guard to read")
chart_svg = chart.group(0)
if re.search(r"#[0-9a-fA-F]{3,8}\b", chart_svg):
    bad.append("index.html: the accuracy chart paints a colour literal; every fill and "
               "stroke in it must name a token from theme.css")
if BAR not in chart_svg:
    bad.append(f"index.html: the accuracy chart does not name {BAR}")
want(page, ">all six</button>", "index.html service filter")
# The repo facts are filled from the GitHub API by system.js, which is the only
# script index.html loads. A loader in a file the page never loads looks fine and
# does nothing, which is how this went out wrong once.
sysjs = (root / "system.js").read_text(encoding="utf-8")
want(page, 'id="fact-commit"', "index.html repo facts")
want(sysjs, "fact-commit", "system.js repo facts loader")
want(sysjs, "api.github.com/repos/Samrudh2006/anveshana", "system.js repo facts source")
for site, v in by.items():
    n = v["tp"] + v["fp"] + v["fn"] + v["tn"]
    want(doc, f"| {site} | {v['tp']} | {v['fp']} | {v['fn']} | {v['tn']} | {n}/{n} |", "ACCURACY.md table")
if bad:
    print("\n".join(bad))
    print(f"from {runs[-1].name}: scored={scored} tp={tp} tn={tn} unverifiable={unverifiable} errors={errors}")
    raise SystemExit(1)
print(f"{runs[-1].name}: {scored} of {checks} scored, {tp} tp, {tn} tn, {unverifiable} excluded, {errors} errored - ACCURACY.md and README agree")
