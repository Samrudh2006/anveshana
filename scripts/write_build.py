#!/usr/bin/env python3
"""Name the build in a file that sits beside the pages, so a served page can be identified.

Every argument about this page this morning came from nobody being able to say
which build a checker had measured. A cache-buster helps a person and tells a
checker nothing. This repository has no deploy job - Pages publishes from the
branch - so there is no workflow to stamp the commit in.

The answer needs nothing from the platform: a small JSON file next to the pages,
carrying the sha256 of each one. A checker fetches docs/build.json, fetches
index.html, hashes it, and compares. No repo access, no credential, no workflow.
The file does not hash itself, and the commit line is a label rather than a gate,
because a file cannot contain its own commit.

    python3 scripts/write_build.py     # after changing a page or a stylesheet
    python3 scripts/check_build.py     # fails when the file and the pages disagree
"""

from __future__ import annotations

import hashlib
import re
import json
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bytes_match import content_hash  # noqa: E402
OUT = os.path.join(ROOT, "docs", "build.json")

# The pages a reader can land on. Everything they load is derived from them below rather than
# listed by hand, because a hand list is what left art/ out: a drawing that changes without the page
# changing is exactly the swap this record is supposed to catch, and the picture guard is about
# whether a drawing is *right*, not whether it is the drawing that was recorded.
PAGES = ["index.html", "app.html", "phone.html"]
FILES = ["index.html", "app.html", "system.css", "theme.css", "system.js"]

# A reference that leaves the site is not this repository's to record.
LOCAL = re.compile(r'(?:src|href)="([^"]+)"')


def referenced() -> list:
    """Every local file the pages load, in a stable order, with the cache-buster stripped."""
    found = []
    for page in PAGES:
        path = os.path.join(ROOT, page)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8") as fh:
            for ref in LOCAL.findall(fh.read()):
                ref = ref.split("?")[0].strip()
                if not ref or ref.startswith(("http://", "https://", "data:", "mailto:", "#")):
                    continue
                ref = ref[2:] if ref.startswith("./") else ref
                if ref in ("", "/"):
                    ref = "index.html"
                if ref.endswith("/"):
                    ref = ref + "index.html"
                if ref not in found:
                    found.append(ref)
    return found


def digest(rel: str) -> str:
    # Content hash, not raw bytes: a Windows checkout holds CRLF where this one holds LF, and
    # a recorded hash that depends on that reads as stale in the other checkout.
    with open(os.path.join(ROOT, rel), "rb") as fh:
        return content_hash(fh.read())


def commit() -> str:
    try:
        return subprocess.run(["git", "-C", ROOT, "rev-parse", "HEAD"], capture_output=True,
                              text=True, check=True).stdout.strip()
    except (OSError, subprocess.CalledProcessError):
        return ""


def build() -> dict:
    return {
        "_comment": "The build a served page is. sha256 of each file the page is made of, so a "
                    "checker can fetch this and index.html and compare without access to the "
                    "repository. Regenerate with scripts/write_build.py; scripts/check_build.py "
                    "fails when this and the pages disagree.",
        "commit": commit(),
        "generated": "scripts/write_build.py",
        "files": {rel: digest(rel) for rel in (FILES + referenced())
                  if os.path.isfile(os.path.join(ROOT, rel))},
    }


def main() -> int:
    doc = build()
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(doc, fh, indent=1)
        fh.write("\n")
    print("wrote docs/build.json at %s over %d file(s)" % (doc["commit"][:9], len(doc["files"])))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
