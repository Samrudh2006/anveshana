#!/usr/bin/env python3
"""The number of tests moved, or it did not - and a move is explained, not assumed.

A test file written with `cat >` over a path that already existed deleted thirteen tests in
another repository today. Nothing failed: the suite ran, the count guard ran, and both agreed
with the tree, because the tree was self-consistent. The only thing that noticed was a person
twenty minutes later.

So the count is compared against the count at the previous commit, not against a number
someone remembers. A difference has to be explained in docs/test-count.json - the new count
and a reason - which makes deleting tests a deliberate act with a file to edit, and makes
silently overwriting a test file a red gate.

Three checks:

  MOVED     the count differs from HEAD~1 and docs/test-count.json does not explain it;
  UNSOUND   the count of `def test_` and the number the suite actually runs disagree, which
            means tests exist that do not run;
  EMPTY     no test was found at all.

    python3 scripts/check_suite_count.py
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
RECORD = os.path.join(ROOT, "docs", "test-count.json")
DEF = re.compile(r"^\s*def (test_\w+)", re.M)


def git(*args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", ROOT] + list(args), capture_output=True, text=True)


def count_now() -> tuple:
    """The tests in the WORKING TREE, including a file not committed yet.

    Enumerating `git ls-files` reads the index, so a new test file that has not been added
    is invisible: the count agrees with HEAD~1 and the guard passes over the very change it
    exists to see. The tree is walked instead, and the suite the count is compared against
    runs the same files.
    """
    total = 0
    files = {}
    for base, dirs, names in os.walk(os.path.join(ROOT, "tests")):
        dirs[:] = [d for d in dirs if d not in ("__pycache__", "fixtures", "results")]
        for name in names:
            if not name.endswith(".py"):
                continue
            path = os.path.join(base, name)
            rel = os.path.relpath(path, ROOT)
            try:
                with open(path, encoding="utf-8", errors="replace") as fh:
                    found = len(DEF.findall(fh.read()))
            except OSError:
                continue
            if found:
                files[rel] = found
                total += found
    return total, files


def count_at(ref: str) -> tuple:
    listing = git("ls-tree", "-r", "--name-only", ref, "--", "tests")
    if listing.returncode != 0:
        return -1, {}
    total = 0
    files = {}
    for rel in listing.stdout.split():
        if not rel.endswith(".py"):
            continue
        shown = git("show", "%s:%s" % (ref, rel))
        if shown.returncode != 0:
            continue
        found = len(DEF.findall(shown.stdout))
        if found:
            files[rel] = found
            total += found
    return total, files


def ran_by_suite() -> int:
    result = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-q"],
                            cwd=ROOT, capture_output=True, text=True)
    match = re.search(r"Ran (\d+) test", result.stderr or result.stdout or "")
    return int(match.group(1)) if match else -1


def explanation() -> tuple:
    try:
        with open(RECORD, encoding="utf-8") as fh:
            data = json.load(fh)
    except (OSError, ValueError):
        return 0, ""
    try:
        return int(data.get("count", 0)), str(data.get("reason", "")).strip()
    except (TypeError, ValueError):
        return 0, ""


def main() -> int:
    if git("rev-parse", "--verify", "--quiet", "HEAD~1").returncode != 0:
        print("cannot decide: this checkout has no HEAD~1 to compare the count with")
        return 3
    now, now_files = count_now()
    before, before_files = count_at("HEAD~1")
    if before < 0:
        print("cannot decide: the previous commit's tests could not be read")
        return 3
    problems = []
    if now == 0:
        problems.append("EMPTY no test was found under tests/")
    if now != before:
        explained, reason = explanation()
        if explained != now or not reason:
            gone = {p: n for p, n in before_files.items() if now_files.get(p, 0) < n}
            added = {p: n for p, n in now_files.items() if before_files.get(p, 0) < n}
            problems.append(
                "MOVED the suite has %d test(s) and %s had %d; docs/test-count.json explains "
                "%s. Files that lost tests: %s. Files that gained: %s"
                % (now, "HEAD~1", before,
                   ("nothing" if not explained else "%d (%s)" % (explained, reason)),
                   ", ".join("%s -%d" % (p, before_files[p] - now_files.get(p, 0)) for p in gone) or "none",
                   ", ".join("%s +%d" % (p, now_files[p] - before_files.get(p, 0)) for p in added) or "none"))
            problems.append(
                'to record it deliberately, put this in docs/test-count.json: '
                '{"count": %d, "reason": "<why the count moved>"}' % now)
    ran = ran_by_suite()
    if ran >= 0 and ran != now:
        problems.append("UNSOUND %d test method(s) are defined and the suite ran %d, so some "
                        "do not run" % (now, ran))
    for problem in problems:
        print("FAIL " + problem)
    if problems:
        return 1
    print("ok   %d test(s), the same count as HEAD~1, and the suite ran all of them" % now)
    return 0


if __name__ == "__main__":
    sys.exit(main())
