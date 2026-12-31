#!/usr/bin/env python3
"""Fail when docs/build.json and the pages it describes have drifted apart.

The file is only worth having if it cannot go stale. This recomputes every hash
it claims and fails on a mismatch, naming the file, so the fix is one command
rather than an argument about which build a page is.
"""

from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import write_build  # noqa: E402  (same directory, one definition of the file list)


def main() -> int:
    path = write_build.OUT
    if not os.path.isfile(path):
        print("FAIL docs/build.json is missing; run scripts/write_build.py")
        return 1
    with open(path, encoding="utf-8") as fh:
        claimed = json.load(fh)
    actual = write_build.build()
    problems = []
    for rel, want in claimed.get("files", {}).items():
        have = actual["files"].get(rel)
        if have is None:
            problems.append("GONE   %s is in build.json and not in the tree" % rel)
        elif have != want:
            problems.append("STALE  %s changed since build.json was written" % rel)
    for rel in actual["files"]:
        if rel not in claimed.get("files", {}):
            problems.append("MISSING %s is not in build.json" % rel)
    if problems:
        for line in problems:
            print("  - " + line)
        print("FAIL build.json disagrees with the tree; run scripts/write_build.py")
        return 1
    print("ok    build.json matches all %d file(s) it describes" % len(actual["files"]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
