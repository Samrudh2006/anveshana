#!/usr/bin/env python3
"""Publish every figure this tool stands behind as a file a reader can open at HEAD.

A figure used to be cited by the commit that produced it. A commit is provenance:
it says where a number came from, and it stops being a useful gate the moment a
history is rewritten or a clone is shallow, because then a correct number looks
untraceable. This file is the gate instead. Each figure names the file it lives in
and the key inside it, so anyone - a person, a hub page, a guard - can read the
value at HEAD and compare.

Two kinds of owner file, because this repository has both:

* a JSON record (tests/results/accuracy-*.json): keys are dot paths into it;
* a markdown table (FACTS.md): keys are the row's first cell, and the value is
  the row's second cell. A prose claim with no cell to read is not published
  here at all - it belongs in the prose, where it already is.

    python3 scripts/render_figures.py            # write results/figures.json
    python3 scripts/render_figures.py --check    # fail when a value disagrees
"""

from __future__ import annotations

import glob
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, "results", "figures.json")

# The newest committed run record, which is what ACCURACY.md is written from.
def run_record() -> str:
    runs = sorted(os.path.relpath(p, ROOT) for p in glob.glob(os.path.join(ROOT, "tests", "results", "accuracy-*.json")))
    if not runs:
        raise SystemExit("no run record at tests/results/accuracy-*.json")
    return runs[-1]


RECORD = run_record()
HEAD_TO_HEAD = "tests/results/head-to-head-2026-12-27.json"
ORACLE = "tests/results/oracles-2026-12-30.json"

# (name, file, keys, note). The value is read from the file, never typed here.
FIGURES = [
    ("Handle module accuracy", RECORD, ["summary.accuracy"], "correct verdicts over the scored checks"),
    ("Handle module precision", RECORD, ["summary.precision"], "of the accounts reported, the profile page confirmed"),
    ("Handle module recall", RECORD, ["summary.recall"], "of the accounts that exist, the tool found"),
    ("Scored checks", RECORD, ["summary.scored"], "the checks a profile page could settle"),
    ("Checks run", RECORD, ["summary.checksRun"], "every check the harness attempted"),
    ("True positives", RECORD, ["summary.tp"], "accounts the tool found that exist"),
    ("True negatives", RECORD, ["summary.tn"], "absences the tool reported that are absent"),
    ("Unverifiable checks", RECORD, ["summary.unverifiable"], "the profile page could not settle the question either way"),
    ("Errored checks", RECORD, ["summary.toolErrors"], "rate limits and refusals, reported as failed checks, never as absence"),
    ("Handle services probed", "FACTS.md", ["Handle services probed"], "every service whose public API answers without a key"),
    ("Services in the accuracy run", RECORD, ["summary.services"], "the services the accuracy run scored"),
    ("Paid services used", "FACTS.md", ["Paid services used"], "every endpoint is free and keyless"),
    ("Modules", "FACTS.md", ["Modules"], "the six the console lists and the landing page counts; an ASN lookup runs inside the IP module"),
    ("Public endpoints queried", "FACTS.md", ["Public endpoints queried"], "grep over assets/, keeping the endpoints the tool fetches from"),
    ("API keys required", "FACTS.md", ["API keys required"], "no request carries a key, a token or a cookie"),
    ("Source requests in a full test run", "FACTS.md", ["Source requests in a full test run"], "npm test, summed across the subjects"),
    ("Total payload gzipped", "FACTS.md", ["Total payload gzipped"], "gzip -9 over the first-party files and the vendored libraries"),
    ("Server-side storage", "FACTS.md", ["Server-side storage"], "there is no backend; cases live in the browser"),
    ("Anveshana accuracy, head to head", HEAD_TO_HEAD, ["scores.anveshana.accuracy"],
     "the same twelve handles through this tool, Sherlock and Maigret on one machine"),
    ("Sherlock accuracy, head to head", HEAD_TO_HEAD, ["scores.sherlock.accuracy"],
     "its two misses are Hacker News accounts that never posted, where its API answers null"),
    ("Maigret accuracy, head to head", HEAD_TO_HEAD, ["scores.maigret.accuracy"],
     "over the 45 of 59 rows it could check; the rest were rate limits and a challenge, not wrong verdicts"),
    ("Checks settled since the run", ORACLE, ["settled"],
     "Twenty-four of those are settled now"),
    ("Scorable checks after the oracles", ORACLE, ["scorable_total"],
     "That takes the scorable set from 59 to 83 of 144"),
    ("Oracle agreement", ORACLE, ["agreement"],
     "all twenty-four agree with what the tool reported"),
    ("Accuracy over the scorable set", ORACLE, ["accuracy"],
     "Twenty-four of those are settled now"),
    ("Unverifiable checks remaining", ORACLE, ["unverifiable_remaining"],
     "The other 50 stay unscored"),
]

# A figure that is superseded on purpose, kept because the correction is the point:
# the first run's accuracy is in ACCURACY.md's prose, and a reader comparing the two
# runs needs it to stay there. It is not derivable from a cell, so the check is that
# the value still appears in the file that explains it.
SUPERSEDED = [
    ("Accuracy before the profile-page fallback", "95.0%", "ACCURACY.md",
     "the first run, 24 December, published 95.0% accuracy and 82.4% recall over 60 scored checks; "
     "the current run is 100.0% over 59, after two real fixes and a measurement that stopped counting "
     "unverifiable wins as wins"),
]

# The label the hub publishes this figure under, where it differs from ours. The hub
# reads this file by name; a label here is the one place the two vocabularies meet.
HUB_NAME = {
    "Handle module recall": "Username recall",
    "Scored checks": "Checks that can be scored",
    "Accuracy before the profile-page fallback": "Accuracy before the fix",
}


def read(rel: str) -> str:
    with open(os.path.join(ROOT, rel), encoding="utf-8") as handle:
        return handle.read()


def resolve_json(document, key: str):
    node = document
    for part in key.split("."):
        node = node[part]
    return node


def resolve_markdown(body: str, row: str):
    """The second cell of the table row whose first cell is `row`, or None."""
    for line in body.splitlines():
        if not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) >= 2 and cells[0] == row:
            return cells[1]
    return None


def resolve(rel: str, key: str):
    body = read(rel)
    if rel.endswith(".json"):
        return resolve_json(json.loads(body), key)
    return resolve_markdown(body, key)


# The note a figure carries is not written here. It is the condition that belongs to
# the number, copied verbatim from the file that states it: the third cell of the
# figure's row in FACTS.md, or a cell of ACCURACY.md's table for the accuracy run.
# A hub that prints these figures copies the note at the pin and checks it is a
# substring of the record, so a note cannot describe a run other than the one the
# value came from. A figure with no condition worth stating carries an empty note,
# which is honest; a sentence invented to fill the field is not.
ACCURACY_NOTE = {
    "Handle module accuracy": "correct verdicts over scored checks",
    "Handle module precision": "of the accounts the tool reported, how many the profile page confirmed",
    "Handle module recall": "of the accounts that exist, how many the tool found",
    "Scored checks": "the rest were unverifiable or the service errored",
    "Checks run": "144 rows are committed",
    "True positives": "accounts the tool found that exist, and absences it reported that are absent",
    "True negatives": "accounts the tool found that exist, and absences it reported that are absent",
    "Unverifiable checks": "the profile page could not settle the question either way",
    "Errored checks": "the rest were unverifiable or the service errored",
    "Services in the accuracy run": "The accuracy numbers above were measured on **12 services**",
    "Checks settled since the run": "Twenty-four of those are settled now",
    "Scorable checks after the oracles": "That takes the scorable set from 59 to 83 of 144",
    "Oracle agreement": "all twenty-four agree with what the tool reported",
    "Accuracy over the scorable set": "Twenty-four of those are settled now",
    "Unverifiable checks remaining": "The other 50 stay unscored",
}


def facts_note(row: str) -> str:
    """The third cell of the row in FACTS.md, verbatim, or empty."""
    for line in read("FACTS.md").splitlines():
        if not line.startswith("|"):
            continue
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) >= 3 and cells[0] == row:
            return cells[2]
    return ""


# The comparison figures are conditions from COMPARISON.md, not ACCURACY.md: a note
# has to come from the file that ran the measurement it describes.
COMPARISON_NOTE = (
    "A 10-second timeout on every request, 10 concurrent connections, one egress with "
    "no proxy and no browser bypass"
)
COMPARISON_FIGURES = {"Anveshana accuracy, head to head", "Sherlock accuracy, head to head",
                      "Maigret accuracy, head to head"}


def note_for(name: str, rel: str) -> str:
    if rel == "FACTS.md":
        return facts_note(name)
    if name in COMPARISON_FIGURES:
        return COMPARISON_NOTE
    return ACCURACY_NOTE.get(name, "")


def note_source(name: str, rel: str) -> str:
    if rel == "FACTS.md":
        return "FACTS.md"
    return "COMPARISON.md" if name in COMPARISON_FIGURES else "ACCURACY.md"


def display(value) -> str:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, int):
        return str(value)
    if isinstance(value, float):
        return ("%.1f" % value).rstrip("0").rstrip(".")
    return str(value)


def build() -> dict:
    figures = []
    for name, rel, keys, _authored in FIGURES:
        values = [resolve(rel, key) for key in keys]
        if any(v is None for v in values):
            raise SystemExit("figures: %r names a key that is not in %s: %s" % (name, rel, keys))
        computed = values[0] if len(values) == 1 else sum(values)
        entry = {
            "name": name,
            "value": display(computed),
            "file": rel,
            "keys": keys,
            "note": note_for(name, rel),
            "derivable": True,
            "hub_name": HUB_NAME.get(name, name),
        }
        figures.append(entry)
    for name, value, rel, _authored in SUPERSEDED:
        entry = {
            "name": name,
            "value": value,
            "file": rel,
            "keys": [],
            "computed": None,
            "note": "first run of this test, earlier on 24 December, published 95.0% accuracy and 82.4% recall over 60 scored checks",
            "derivable": False,
            "hub_name": HUB_NAME.get(name, name),
        }
        figures.append(entry)
    record = json.loads(read(RECORD))["summary"]
    return {
        "_comment": "Every figure this tool publishes, with the file it lives in and the key inside it. "
                    "A citation reads this file at HEAD; a commit is provenance, not the gate. Keys are dot "
                    "paths into a JSON record, or the first cell of a row in FACTS.md.",
        "tool": "anveshana",
        "version": json.loads(read("package.json"))["version"],
        "measurement_generated": record.get("date"),
        "figures": figures,
    }


def check() -> int:
    if not os.path.exists(OUT):
        print("results/figures.json is missing (run python3 scripts/render_figures.py)", file=sys.stderr)
        return 1
    published = json.loads(read(os.path.relpath(OUT, ROOT)))
    wanted = build()
    problems = []
    for figure in wanted["figures"]:
        match = next((f for f in published["figures"] if f["name"] == figure["name"]), None)
        if not match:
            problems.append("%r is not published in results/figures.json" % figure["name"])
            continue
        if match.get("value") != figure["value"]:
            problems.append("%r publishes %s; %s says %s"
                            % (figure["name"], match.get("value"), figure["file"], figure["value"]))
        if match.get("file") != figure["file"]:
            problems.append("%r publishes file %s; it is read from %s"
                            % (figure["name"], match.get("file"), figure["file"]))
        if match.get("note") != figure["note"]:
            problems.append("%r publishes note %r; the record says %r"
                            % (figure["name"], match.get("note"), figure["note"]))
        if figure["note"]:
            source = note_source(figure["name"], figure["file"])
            if figure["note"].replace("**", "") not in read(source).replace("**", ""):
                problems.append("%r carries a note that is not a substring of %s: %r"
                                % (figure["name"], source, figure["note"]))
        if match.get("hub_name") != figure.get("hub_name"):
            problems.append("%r publishes hub_name %r; it should be %r"
                            % (figure["name"], match.get("hub_name"), figure.get("hub_name")))
        if not figure["derivable"]:
            if figure["value"] not in read(figure["file"]):
                problems.append("%r is superseded prose in %s, and %s is no longer in it"
                                % (figure["name"], figure["file"], figure["value"]))
    extra = [f["name"] for f in published["figures"]
             if f["name"] not in {w["name"] for w in wanted["figures"]}]
    if extra:
        problems.append("results/figures.json publishes %s, which no longer resolves in any owner file"
                        % ", ".join(repr(name) for name in extra))
    if problems:
        for problem in problems:
            print("figures: " + problem, file=sys.stderr)
        return 1
    print("figures: %d published, every value matches its file at HEAD" % len(published["figures"]))
    return 0


def main() -> int:
    if "--check" in sys.argv[1:]:
        return check()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as handle:
        json.dump(build(), handle, indent=1)
        handle.write("\n")
    print("wrote results/figures.json")
    return 0


if __name__ == "__main__":
    sys.exit(main())
