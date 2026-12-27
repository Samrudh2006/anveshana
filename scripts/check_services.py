#!/usr/bin/env python3
"""Every handle service in the registry has to be probed, and has to be honest.

Two failures this catches:

  * a service added to assets/core/username.js and never probed - so nobody knows
    whether its endpoint answers, or answers the same for a name nobody owns
  * a service whose probe says it reports an absent name as found, which turns
    "found" into noise and is worse than not checking that service at all

The record is written by `node scripts/probe_services.mjs --write`, which asks each
endpoint with an Origin header (the browser path), a handle that exists and a name
that cannot. Re-run it when a service is added or when a probe goes stale.

    python3 scripts/check_services.py
"""

from __future__ import annotations

import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
REGISTRY = os.path.join(ROOT, "assets", "core", "username.js")
RECORD = os.path.join(ROOT, "tests", "results", "services-probe.json")
ALLOWED_VERDICTS = {"distinct", "absent-side-only", "undecided"}


def registry_ids() -> list:
    with open(REGISTRY, encoding="utf-8") as fh:
        source = fh.read()
    start = source.index("export const SITES = [") + len("export const SITES = [")
    depth, end = 1, start
    while depth and end < len(source):
        depth += {"[": 1, "]": -1}.get(source[end], 0)
        end += 1
    block = source[start:end]
    return re.findall(r"id:\s*'([^']+)'", block)


def main() -> int:
    if not os.path.exists(RECORD):
        print("no probe record: run node scripts/probe_services.mjs --write")
        return 1
    with open(RECORD, encoding="utf-8") as fh:
        record = json.load(fh)
    probed = {entry["id"]: entry for entry in record["services"]}
    problems = []
    ids = registry_ids()
    for service in ids:
        entry = probed.get(service)
        if entry is None:
            problems.append("%s is in the registry and has never been probed" % service)
            continue
        if entry["verdict"] == "undecided":
            # Not a pass: printed every run so the half-guard cannot be forgotten.
            print("note: %s is undecided - %s" % (service, entry.get("reason") or "no reason recorded"))
        if entry["verdict"] not in ALLOWED_VERDICTS:
            problems.append("%s answered a name nobody owns as found (%s): that service is not "
                            "usable and the page has to say so" % (service, entry["verdict"]))
        if not entry.get("cors"):
            problems.append("%s sent no Access-Control-Allow-Origin, so the browser cannot use it"
                            % service)
    for service in probed:
        if service not in ids:
            problems.append("%s was probed and is no longer in the registry; re-run the probe"
                            % service)
    if problems:
        for problem in problems:
            print("FAIL " + problem)
        return 1
    print("%d services, every one probed on %s: %d with both sides proven, %d with the absent "
          "side only" % (len(ids), record["probed_at"][:10],
                         sum(1 for e in probed.values() if e["verdict"] == "distinct"),
                         sum(1 for e in probed.values() if e["verdict"] == "absent-side-only")))
    return 0


if __name__ == "__main__":
    sys.exit(main())
