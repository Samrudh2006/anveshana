"""Check that every MISP event Anveshana writes is one MISP can read.

The export is built by assets/core/misp.js from real recorded runs; this is the
other half. It asks PyMISP - the library MISP itself ships - to do three things
with each event:

1. parse it into a MISPEvent without an error,
2. read back every attribute with the same type, category and value, and
3. accept every (type, category) pair against MISP's own matrix, which PyMISP
   ships as data/describeTypes.json.

That is not the same as importing it into a live instance, and this file says so:
an import needs a MISP server, which is not available in this environment.

    pip install pymisp
    python scripts/check_misp_export.py --require           # measure, compare with the committed file
    python scripts/check_misp_export.py --require --write   # re-record it
"""

from __future__ import annotations

import argparse
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
EVENTS = os.path.join(ROOT, "docs", "interop", "misp-events.jsonl")
SUMMARY = os.path.join(ROOT, "docs", "interop", "misp-summary.json")
REQUIRED_EVENT_KEYS = ("uuid", "info", "distribution", "threat_level_id", "analysis", "Attribute")


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--require", action="store_true",
                        help="fail when PyMISP is not installed instead of skipping")
    parser.add_argument("--write", action="store_true", help="record the measurement")
    args = parser.parse_args()

    try:
        import pymisp
        from pymisp import MISPEvent
    except ImportError as exc:
        if args.require:
            print("PyMISP is not installed, so nothing was measured: %s" % exc)
            return 2
        print("PyMISP is not installed; the MISP export check did not run")
        return 0

    if not os.path.exists(EVENTS):
        print("no exported events at docs/interop/misp-events.jsonl; run node tests/misp.mjs --write")
        return 2

    matrix = json.load(open(os.path.join(os.path.dirname(pymisp.__file__), "data", "describeTypes.json"),
                            encoding="utf-8"))["result"]["category_type_mappings"]

    events = attributes = 0
    failures: list[str] = []
    for line in open(EVENTS, encoding="utf-8"):
        line = line.strip()
        if not line:
            continue
        event = json.loads(line)["Event"]
        name = event.get("info", "unnamed event")
        missing = [key for key in REQUIRED_EVENT_KEYS if key not in event]
        if missing:
            failures.append("%s: event is missing %s" % (name, ", ".join(missing)))
            continue
        try:
            parsed = MISPEvent()
            # from_dict pops the keys it reads, so it gets a copy.
            parsed.from_dict(**{"Event": json.loads(json.dumps(event))})
        except Exception as exc:  # noqa: BLE001 - PyMISP's own exception types
            failures.append("%s: PyMISP could not parse the event: %s" % (name, str(exc).splitlines()[0]))
            continue
        events += 1
        written = event["Attribute"]
        read_back = parsed.attributes
        if len(read_back) != len(written):
            failures.append("%s: wrote %d attributes, PyMISP read back %d"
                            % (name, len(written), len(read_back)))
            continue
        for original, back in zip(written, read_back):
            if (back.type, back.category, back.value) != (original["type"], original["category"], original["value"]):
                failures.append("%s: attribute changed on the round trip: %s" % (name, original["value"]))
                break
            if original["type"] not in matrix.get(original["category"], []):
                failures.append("%s: MISP does not allow %s in category %s"
                                % (name, original["type"], original["category"]))
                break
            attributes += 1

    measured = {
        "events": events,
        "attributes": attributes,
        "events_from": "docs/interop/misp-events.jsonl",
        "validated_against": "pymisp data/describeTypes.json category_type_mappings",
    }
    print("events: %d, attributes round-tripped and type-checked: %d" % (events, attributes))
    for failure in failures:
        print("  - " + failure)
    if failures:
        return 1
    if args.write:
        with open(SUMMARY, "w", encoding="utf-8") as fh:
            json.dump(measured, fh, indent=2, sort_keys=True)
            fh.write("\n")
        print("recorded docs/interop/misp-summary.json")
        return 0
    if not os.path.exists(SUMMARY):
        print("docs/interop/misp-summary.json does not exist; run this script with --write")
        return 1
    committed = json.load(open(SUMMARY, encoding="utf-8"))
    if committed != measured:
        print("docs/interop/misp-summary.json is stale: committed %s, measured %s"
              % (json.dumps(committed, sort_keys=True), json.dumps(measured, sort_keys=True)))
        return 1
    print("docs/interop/misp-summary.json matches the measurement")
    return 0


if __name__ == "__main__":
    sys.exit(main())
