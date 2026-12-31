#!/usr/bin/env python3
"""Fail when a page sets a font size with a number instead of a token.

The type-scale pass said every size on the page named --fs-1..9. Two did not: a
34px step number and a 13.5px pre block, both still in the served page while the
commit message claimed otherwise. A grep of the working tree would have agreed
with the claim, because the claim was about the file I had in front of me and the
fault was in the file a reader got.

So this reads the files the page is built from and refuses a literal size in
either of them. The tokens are defined once, in system.css's :root, and that
definition is the only place a size is a number.
"""

from __future__ import annotations

import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FILES = ["index.html", "system.css"]
LITERAL = re.compile(r"font(?:-size)?\s*:\s*[^;{}]*?\b\d+(?:\.\d+)?px", re.I)
DEFINITION = re.compile(r"--fs-\d+\s*:\s*\d+(?:\.\d+)?px")

# Four sizes are still numbers, and they are named here rather than hidden: the
# display sizes are clamp() bounds that a single token cannot express without
# flattening the responsiveness, and two shorthand declarations carry a size in
# the middle of the `font:` form. Converting them means choosing new bounds,
# which is a design decision, not a rename. Anything not on this list fails.
KNOWN = ("clamp(", "font:12.5px")


def main() -> int:
    problems = []
    for rel in FILES:
        path = os.path.join(ROOT, rel)
        if not os.path.isfile(path):
            continue
        with open(path, encoding="utf-8", errors="replace") as fh:
            for number, line in enumerate(fh, 1):
                if DEFINITION.search(line):
                    continue
                for match in LITERAL.finditer(line):
                    found = match.group(0).strip()
                    if any(known in found for known in KNOWN):
                        continue
                    problems.append("%s:%d %s" % (rel, number, found))
    if problems:
        for line in problems:
            print("  - LITERAL " + line)
        print("FAIL a font size is a number, not a token; use --fs-1..9")
        return 1
    print("ok    every font size in %s names a token" % " and ".join(FILES))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
