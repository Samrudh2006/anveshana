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
INDIA_SRC = "https://raw.githubusercontent.com/hstsethi/in-mob-prefix/main/data/%sxxx-in-mob-prefix.csv"
INDIA_OUT = os.path.join(os.path.dirname(OUT), "india-circle.json")


def pattern(block: str) -> str:
    """The national number pattern for one line type, when the metadata states one.

    Lengths alone accept 1234567890 as an Indian number: ten digits is a published
    length, but the plan says a mobile begins 6-9 and a fixed line begins with an
    area code. The pattern is the part that knows the difference.
    """
    m = re.search(r"<nationalNumberPattern>([^<]+)</nationalNumberPattern>", block)
    # The XML wraps a pattern over several indented lines; whitespace inside a
    # regular expression is literal, so it has to go before the pattern ships.
    return re.sub(r"\s+", "", m.group(1)) if m else ""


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
        entry["patterns"] = {}
        for kind, tag in (("mobile", "mobile"), ("fixed", "fixedLine"), ("voip", "voip")):
            block = re.search(r"<%s>(.*?)</%s>" % (tag, tag), body, re.S)
            entry[kind] = lengths(block.group(1)) if block else []
            pat = pattern(block.group(1)) if block else ""
            if pat:
                entry["patterns"][kind] = pat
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
    # India telecom circles: 4-digit series -> operator and licensed service area.
    # CC BY 4.0, hstsethi/in-mob-prefix, which compiles DoT, TRAI and Wikipedia
    # data; attribution travels on the page next to the figure.
    import csv
    import io
    operators = {"RJ": "Reliance Jio", "AR": "Airtel", "VF": "Vodafone Idea", "VI": "Vodafone Idea",
                 "BS": "BSNL", "BSNL": "BSNL", "MT": "MTNL", "TN": "Telenor", "AC": "Aircel",
                 "TT": "Tata Teleservices", "ID": "Idea", "VC": "Vodafone"}
    circles = {"AP": "Andhra Pradesh", "AS": "Assam", "BR": "Bihar", "CG": "Chhattisgarh", "DL": "Delhi",
               "GJ": "Gujarat", "HP": "Himachal Pradesh", "HR": "Haryana", "JK": "Jammu and Kashmir",
               "KA": "Karnataka", "KL": "Kerala", "KO": "Kolkata", "MH": "Maharashtra", "MP": "Madhya Pradesh",
               "MU": "Mumbai", "NE": "North East", "OR": "Odisha", "PB": "Punjab", "RJ": "Rajasthan",
               "TN": "Tamil Nadu", "UE": "Uttar Pradesh East", "UW": "Uttar Pradesh West", "WB": "West Bengal"}
    india: dict[str, list] = {}
    for first in "6789":
        try:
            with urllib.request.urlopen(INDIA_SRC % first, timeout=30) as fh:
                text = fh.read().decode("utf-8", "replace")
        except Exception:
            continue
        for row in csv.DictReader(io.StringIO(text)):
            series = (row.get("series") or "").strip()
            if not series.isdigit():
                continue
            op = (row.get("operator") or "").strip()
            ci = (row.get("circle") or "").strip()
            if not op and not ci:
                continue
            india[series] = [operators.get(op, op or None), circles.get(ci, ci or None)]
    with open(INDIA_OUT, "w", encoding="utf-8") as fh:
        json.dump(india, fh, separators=(",", ":"))
    print("%d India series written to %s (CC BY 4.0, hstsethi/in-mob-prefix)" % (
        len(india), os.path.relpath(INDIA_OUT)))
    return 0


if __name__ == "__main__":
    sys.exit(main())
