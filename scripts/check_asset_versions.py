#!/usr/bin/env python3
"""A changed script or stylesheet has to change the version the page asks for.

The app asks for `./assets/app.js?v=21`, and that query string is the only thing
standing between a returning visitor and the copy their browser cached last
week. The number was maintained by hand, so a commit that changed the script and
not the number shipped a fix nobody who had visited before would ever run - which
is exactly what happened to the change that gives a visitor's own result its own
place on screen: the deployed file was correct and the browser kept the old one.

The token is now the first eight hex characters of the file's SHA-256, and this
guard recomputes it, so a version cannot be forgotten: change the file and the
page's query string has to change with it.

    python3 scripts/check_asset_versions.py
"""

from __future__ import annotations

import glob
import hashlib
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bytes_match import content_hash  # noqa: E402
PAGES = sorted(glob.glob(os.path.join(ROOT, "*.html")))
REF = re.compile(r'(?:src|href)="(\.?/?[^"?#:]+)\?v=([^"]+)"')


def token(path: str) -> str:
    # Content hash: the ?v= token is compared with one recorded in the page, and a raw-byte
    # hash would differ between a CRLF checkout and an LF one for the same file.
    with open(path, "rb") as fh:
        return content_hash(fh.read())[:8]


def main() -> int:
    problems: list[str] = []
    checked = 0
    for page in PAGES:
        with open(page, encoding="utf-8", newline="") as fh:
            markup = fh.read()
        for rel, version in REF.findall(markup):
            target = os.path.normpath(os.path.join(os.path.dirname(page), rel))
            if not os.path.exists(target):
                problems.append(f"{os.path.basename(page)} asks for {rel}, which does not exist")
                continue
            checked += 1
            expected = token(target)
            if version != expected:
                problems.append(
                    f"{os.path.basename(page)} asks for {rel}?v={version}; "
                    f"the file hashes to {expected}"
                )
    if problems:
        for problem in problems:
            print(f"FAIL {problem}")
        print(f"{len(problems)} version token(s) are stale; run scripts/check_asset_versions.py --write")
        return 1
    print(f"ok {checked} versioned asset references match their file hashes")
    return 0


def write() -> int:
    changed = 0
    for page in PAGES:
        with open(page, encoding="utf-8", newline="") as fh:
            markup = fh.read()

        def replace(match: "re.Match[str]") -> str:
            nonlocal changed
            rel, version = match.group(1), match.group(2)
            target = os.path.normpath(os.path.join(os.path.dirname(page), rel))
            if not os.path.exists(target):
                return match.group(0)
            expected = token(target)
            if version != expected:
                changed += 1
                return f'{match.group(0)[:match.start(2) - match.start(0)]}{expected}"'
            return match.group(0)

        updated = REF.sub(replace, markup)
        if updated != markup:
            with open(page, "w", encoding="utf-8", newline="") as fh:
                fh.write(updated)
    print(f"updated {changed} version token(s)")
    return 0


if __name__ == "__main__":
    if "--write" in sys.argv:
        raise SystemExit(write())
    raise SystemExit(main())
