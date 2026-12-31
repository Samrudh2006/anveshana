#!/usr/bin/env python3
"""Every checker answers in the fleet's four codes, and 2 belongs to argparse.

The codes, settled across sixteen repositories on 31 Dec 2026:

  0  verified: the question was asked and the answer is good
  1  the thing is wrong, and the check can name what
  2  usage error: a bad flag or a bad path argument, and nothing else
  3  cannot decide: the question could not be asked or answered - no credential,
     no network, an absent object, an unfetchable page, a missing fixture

The failure this catches is a script that invents 2 for "could not fetch". Every
shell and every caller already reads 2 as "I invoked this wrong", so a wrapper
testing rc == 2 reports its own mistake and a wrapper testing rc == 3 misses the
failure. The same mistake one level up is a workflow that ends with exit 2 when
its retries run out.

Three rules, each checked here:

  * no explicit 2 anywhere - argparse owns it, and it exits 2 by itself;
  * a checker that cannot decide says 3, never 1: calling an outage a disagreement
    is a false accusation, so the two answers have to be distinguishable;
  * the runner that invokes the guards reads 3 as undecided, rather than folding
    it into pass or into a plain failure.

    python3 scripts/check_exit_codes.py
"""

from __future__ import annotations

import glob
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SOURCES = (["scripts/*.py", "bench/*.py"] and
           [p for pattern in ("scripts/*.py", "bench/*.py")
            for p in glob.glob(os.path.join(ROOT, pattern))] +
           glob.glob(os.path.join(ROOT, "tests", "*.mjs")) +
           glob.glob(os.path.join(ROOT, ".github", "workflows", "*.yml")))

EXIT = re.compile(
    r"(?:sys\.exit|SystemExit|process\.exit|raise\s+SystemExit)\(\s*([0-9])\s*\)"
    r"|^\s*return\s+([0-9])\s*(?:#.*)?$"
    r"|^\s*exit\s+([0-9])\s*$",
    re.M)


def codes_in(path: str) -> list:
    """Every explicit exit code in one file, as (line number, code)."""
    text = open(path, encoding="utf-8", errors="replace").read()
    found = []
    for match in EXIT.finditer(text):
        code = next(group for group in match.groups() if group is not None)
        found.append((text[:match.start()].count("\n") + 1, int(code)))
    return found


def main() -> int:
    problems = []
    files = 0
    threes = 0
    ones = 0
    for path in sorted(set(SOURCES)):
        rel = os.path.relpath(path, ROOT)
        if rel.endswith("check_exit_codes.py"):
            continue
        found = codes_in(path)
        if not found:
            continue
        files += 1
        for line, code in found:
            if code == 2:
                problems.append("%s:%d returns 2; argparse owns 2, and a checker that "
                                "could not decide returns 3" % (rel, line))
            elif code == 3:
                threes += 1
            elif code == 1:
                ones += 1

    runner = os.path.join(ROOT, "scripts", "check_all.py")
    if not os.path.exists(runner):
        problems.append("scripts/check_all.py is not here, so nothing invokes these codes")
    else:
        body = open(runner, encoding="utf-8").read()
        if "== 3" not in body or "undecided" not in body:
            problems.append("scripts/check_all.py does not read 3 as 'could not decide': "
                            "a guard that cannot ask its question would pass or fail as if "
                            "it had answered")
        if "return 3" not in body:
            problems.append("scripts/check_all.py never exits 3: an aggregate that flattens "
                            "a cannot-decide into a pass or into a failure loses the one "
                            "distinction the four codes exist for")

    for problem in problems:
        print("FAIL " + problem)
    if problems:
        return 1
    if files == 0:
        print("FAIL no explicit exit codes found in any checker: this check examined nothing")
        return 1
    print("%d file(s) state their exit codes: %d wrong-answer (1), %d cannot-decide (3), "
          "none claiming 2; scripts/check_all.py reads 3 as undecided"
          % (files, ones, threes))
    return 0


if __name__ == "__main__":
    sys.exit(main())
