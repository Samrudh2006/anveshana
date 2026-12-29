#!/usr/bin/env python3
"""The figures drawn into the README header must be the figures results/figures.json publishes.

docs/img/anveshana-header.svg is the first thing anyone sees on the repository page
and on every page that embeds the README. Its numbers are drawn as SVG text, so no
page guard reads them and no token sweep sees them: the header could say "14 handle
services probed" while FACTS.md said 12, and nothing would fail.

This reads the figures out of the SVG's own text nodes, in the order they are drawn,
matches each to the label under it, and compares it with results/figures.json - the
file that already owns every published number and checks it against its source. A
number drawn into the header that no label here knows about fails too, because an
unchecked figure is how the header and the records drift apart.

    python3 scripts/check_header_svg.py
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

# The label the header draws under each figure, and the figure in results/figures.json
# it is. The label is what makes the figure's meaning unambiguous; a bare number
# could be any of the counts in this repository.
LABELS = (
    ("HANDLE SERVICES PROBED", "Handle services probed"),
    ("PUBLIC ENDPOINTS QUERIED", "Public endpoints queried"),
    ("SERVICES IN THE 100% ACCURACY", "Services in the accuracy run"),
)

# Text the header draws under a figure that carries more than one claim. Each is
# checked against the figures rather than trusted: "0 KEYS, 0 PAID" has two numbers,
# and "TWO ADDED 27 DEC" is a subtraction the records already contain.
SUB_LABELS = {
    "REAL AND INVENTED": [],
    "0 KEYS, 0 PAID": ["API keys required", "Paid services used"],
    "TWO ADDED AFTER THE RUN: UNSCORED": [],
}


def main() -> int:
    with open(FIGURES, encoding="utf-8") as fh:
        published = {f["name"]: f["value"] for f in json.load(fh)["figures"]}
    with open(SVG, encoding="utf-8") as fh:
        svg = fh.read()
    with open(README, encoding="utf-8") as fh:
        readme = fh.read()

    texts = [text.strip() for text in re.findall(r">([^<>]{1,160})<", svg) if text.strip()]
    problems = []
    drawn = set()
    for label, figure in LABELS:
        if label not in texts:
            problems.append("the header no longer draws the label %r, so its figure cannot be checked" % label)
            continue
        at = texts.index(label)
        shown = texts[at - 1] if at else ""
        drawn.add(shown)
        want = published.get(figure)
        if want is None:
            problems.append("%r is drawn into the header and results/figures.json does not publish it" % figure)
        elif shown.replace(",", "") != str(want).replace(",", ""):
            problems.append("the header draws %r above %r; results/figures.json publishes %s for %r"
                            % (shown, label, want, figure))

    # "0 KEYS, 0 PAID": every number in the line is one of the named figures.
    if "0 KEYS, 0 PAID" in texts:
        numbers = re.findall(r"\d[\d,]*", "0 KEYS, 0 PAID")
        for number, figure in zip(numbers, SUB_LABELS["0 KEYS, 0 PAID"]):
            if number.replace(",", "") != str(published.get(figure, "")).replace(",", ""):
                problems.append("the header says %s for %r; results/figures.json publishes %s"
                                % (number, figure, published.get(figure)))

    # "TWO ADDED AFTER THE RUN: UNSCORED" is probed minus scored, and the words say it.
    if "TWO ADDED AFTER THE RUN: UNSCORED" in texts:
        try:
            unscored = int(published["Handle services probed"]) - int(published["Services in the accuracy run"])
        except (KeyError, ValueError):
            unscored = None
        if unscored != 2:
            problems.append("the header says two services were added and are unscored; the records give "
                            "%s probed minus %s scored" % (published.get("Handle services probed"),
                                                           published.get("Services in the accuracy run")))

    # Any other number drawn into the header is a figure nothing owns.
    for text in texts:
        if re.fullmatch(r"\d[\d,]*", text) and text not in drawn:
            problems.append("the header draws %r, which no label in this check accounts for" % text)

    # A reader who cannot see the image gets the figures from the alt text, so it has
    # to state them too.
    for label, figure in LABELS:
        value = published.get(figure)
        if value is None:
            continue
        if not re.search(r"\b%s\b" % re.escape(str(value)), readme):
            problems.append("the README does not state %s anywhere, and the header draws it for %r"
                            % (value, figure))

    if problems:
        for problem in problems:
            print("header: " + problem, file=sys.stderr)
        return 1
    print("header: %d drawn figures match results/figures.json, and the README states every one"
          % len(LABELS))
    return 0


if __name__ == "__main__":
    sys.exit(main())
