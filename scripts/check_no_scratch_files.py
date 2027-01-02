#!/usr/bin/env python3
"""No dot-prefixed working file may be tracked in this repository.

Twice now a local working file has reached a public repository here: first a
folder of browser-paste snippets, then two single-file ones (.paste5.js and
.paste6.js), both committed by accident beside a real change. A file that starts
with a dot is a file someone was working in, not a file the project publishes,
and deleting it later does not remove it from the history - which is why this
guard exists rather than a note in a checklist.

    python3 scripts/check_no_scratch_files.py             # fail if one is tracked
    python3 scripts/check_no_scratch_files.py --self-test # prove the check can fail

The allow-list is deliberately short: .gitignore, .gitattributes, and anything under
.github/. A new dotfile is a decision, so it goes in this list on purpose -
.gitattributes is a project file, and it is the one that pins the checkout's bytes
(scripts/check_checkout_bytes.py); .nojekyll is the marker that tells GitHub Pages to
publish the tree as it is instead of running Jekyll over it.
"""

from __future__ import annotations

import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ALLOWED_FILES = {".gitignore", ".gitattributes", ".nojekyll"}
ALLOWED_DIRS = (".github/",)


def problems(paths: list) -> list:
    """Every tracked path that looks like a working file rather than a project file."""
    found = []
    for path in paths:
        name = os.path.basename(path)
        if not name.startswith("."):
            continue
        if name in ALLOWED_FILES or path.startswith(ALLOWED_DIRS):
            continue
        found.append(path)
    return found


def tracked() -> list:
    out = subprocess.run(["git", "ls-files", "-z"], cwd=ROOT, capture_output=True)
    if out.returncode != 0:
        raise SystemExit("git ls-files failed: " + out.stderr.decode("utf-8", "replace").strip())
    return [p for p in out.stdout.decode("utf-8", "replace").split("\0") if p]


def main(argv: list) -> int:
    if "--self-test" in argv:
        # A real dot-prefixed working file is caught; the two allowed shapes are not.
        caught = problems([".paste5.js", ".github/workflows/browser.yml", ".gitignore", "assets/app.js"])
        if caught == [".paste5.js"]:
            print("ok self-test: a dot-prefixed working file is rejected, .github/ and .gitignore are not")
            return 0
        print(f"FAIL self-test: expected only .paste5.js to be rejected, got {caught}")
        return 1

    found = problems(tracked())
    if found:
        for path in found:
            print(f"FAIL {path} is tracked, and a dot-prefixed file is a working file")
        print(f"{len(found)} scratch file(s) tracked; git rm --cached them and add the pattern to .gitignore")
        return 1
    count = len(tracked())
    print(f"ok {count} tracked file(s), none of them a dot-prefixed working file")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
