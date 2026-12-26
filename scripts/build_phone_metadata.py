#!/usr/bin/env python3
"""Rebuild assets/phone-metadata.json from libphonenumber's metadata.

The page parses phone numbers offline, which needs the numbering plan of every
country: calling code, region and the published national lengths per line type.
That data is Google's libphonenumber metadata, Apache-2.0. This script fetches
it, derives only the fields the page uses, and writes a 20 KB file, so the
provenance of what ships is one command rather than a vendored blob of unknown
origin.

    python3 scripts/build_phone_metadata.py
"""

from __future__ import annotations

import json
import os
import re
import sys
import urllib.request

SRC = "https://raw.githubusercontent.com/google/libphonenumber/master/resources/PhoneNumberMetadata.xml"
OUT = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "assets", "phone-metadata.json")
CARRIER_OUT = os.path.join(os.path.dirname(OUT), "carrier-metadata.json")
CARRIER_SRC = "https://raw.githubusercontent.com/google/libphonenumber/master/resources/carrier/en/%s.txt"


def lengths(block: str) -> list[int]:
    m = re.search(r'<possibleLengths national="([^"]+)"', block)
    if not m:
        return []
    out: list[int] = []
    for part in m.group(1).split(","):
        part = part.strip().strip("[]")
        if not part:
            continue
        if "-" in part:
            a, b = part.split("-", 1)
            try:
                out.extend(range(int(a), int(b) + 1))
            except ValueError:
                pass
        else:
            try:
                out.append(int(part))
            except ValueError:
                pass
    return sorted(set(out))


def main() -> int:
    with urllib.request.urlopen(SRC, timeout=60) as fh:
        xml = fh.read().decode("utf-8", "replace")
    out: dict[str, list[dict]] = {}
    for m in re.finditer(r'<territory id="([A-Z]{2})"(.*?)</territory>', xml, re.S):
        region, body = m.group(1), m.group(2)
        cc = re.search(r'countryCode="(\d+)"', body)
        if not cc:
            continue
        entry = {"region": region, "code": cc.group(1)}
        for kind, tag in (("mobile", "mobile"), ("fixed", "fixedLine"), ("voip", "voip")):
            block = re.search(r"<%s>(.*?)</%s>" % (tag, tag), body, re.S)
            entry[kind] = lengths(block.group(1)) if block else []
        entry["any"] = lengths(body)
        out.setdefault(cc.group(1), []).append(entry)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(out, fh, separators=(",", ":"))
    print("%d territories over %d calling codes written to %s" % (
        sum(len(v) for v in out.values()), len(out), os.path.relpath(OUT)))
    carriers: dict[str, dict[str, str]] = {}
    for code in sorted(out):
        try:
            with urllib.request.urlopen(CARRIER_SRC % code, timeout=20) as fh:
                text = fh.read().decode("utf-8", "replace")
        except Exception:
            continue
        pairs = {}
        for line in text.splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "|" not in line:
                continue
            prefix, name = line.split("|", 1)
            if prefix.strip().isdigit() and name.strip():
                pairs[prefix.strip()] = name.strip()
        if pairs:
            carriers[code] = pairs
    with open(CARRIER_OUT, "w", encoding="utf-8") as fh:
        json.dump(carriers, fh, separators=(",", ":"))
    print("%d calling codes with a carrier prefix table, %d prefixes, written to %s" % (
        len(carriers), sum(len(v) for v in carriers.values()), os.path.relpath(CARRIER_OUT)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
