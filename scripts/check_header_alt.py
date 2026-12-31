#!/usr/bin/env python3
"""What the shared SVG check cannot see in this header: the alt text, and one subtraction.

scripts/check_svg_claims.py owns the drawn numbers: it binds each one to the group its
label sits in and compares it with results/figures.json. Two claims about this header
are outside that reach:

* the README's alt text, which is what a reader who cannot see the image gets, so it
  has to state the same figures the picture draws;
* "TWO ADDED AFTER THE RUN", which is arithmetic on two published figures (probed
  minus scored) rather than a number drawn anywhere, so no drawn number can be
  compared with it.

    python3 scripts/check_header_alt.py
"""
from __future__ import annotations

import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SVG = os.path.join(ROOT, "docs", "img", "anveshana-header.svg")
README = os.path.join(ROOT, "README.md")
FIGURES = os.path.join(ROOT, "results", "figures.json")

# The figure each drawn label stands for, in the order the header draws them.
LABELS = (
    ("HANDLE SERVICES PROBED", "Handle services probed"),
    ("PUBLIC ENDPOINTS QUERIED", "Public endpoints queried"),
    ("SERVICES IN THE 100% ACCURACY", "Services in the accuracy run"),
)
ADDED_AFTER_THE_RUN = "TWO ADDED AFTER THE RUN: UNSCORED"


def main() -> int:
    with open(FIGURES, encoding="utf-8") as fh:
        published = {f["name"]: f["value"] for f in json.load(fh)["figures"]}
    with open(SVG, encoding="utf-8") as fh:
        svg = fh.read()
    with open(README, encoding="utf-8") as fh:
        readme = fh.read()

    problems = []
    checked = 0
    for label, figure in LABELS:
        value = published.get(figure)
        if value is None:
            problems.append("%r is drawn into the header and results/figures.json does not "
                            "publish it" % figure)
            continue
        checked += 1
        if not re.search(r"\b%s\b" % re.escape(str(value)), readme):
            problems.append("the README states %s nowhere, and the header draws it for %r"
                            % (value, figure))
        if label not in svg:
            problems.append("the header no longer draws the label %r, so the README's figures "
                            "have no picture to match" % label)

    if ADDED_AFTER_THE_RUN in svg:
        checked += 1
        try:
            added = int(published["Handle services probed"]) - int(published["Services in the accuracy run"])
        except (KeyError, ValueError):
            added = None
        if added != 2:
            problems.append("the header says two services were added after the run; the records "
                            "give %s probed minus %s scored"
                            % (published.get("Handle services probed"),
                               published.get("Services in the accuracy run")))
    else:
        problems.append("the header no longer says %r; if that line is gone on purpose, remove "
                        "it from this check too" % ADDED_AFTER_THE_RUN)

    if not checked:
        print("header alt: examined nothing, so this is not a pass", file=sys.stderr)
        return 1
    if problems:
        for problem in problems:
            print("header alt: " + problem, file=sys.stderr)
        return 1
    print("header alt: %d figure(s) stated in the README and drawn in the header, and the "
          "added-after-the-run count is %s minus %s"
          % (checked - 1, published["Handle services probed"], published["Services in the accuracy run"]))
    return 0


if __name__ == "__main__":
    sys.exit(main())
