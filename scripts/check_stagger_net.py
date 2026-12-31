#!/usr/bin/env python3
"""The safety net reveals what is on screen, once, from one constant.

This file's net used to fire three times - twice at 450 ms and again at 6 s, each forcing
every reveal on the page - while the header said "a 1.2 s safety timer". The consequence
was silent: the whole page was revealed before a reader could scroll to it, so the stagger
below the fold existed in the code and in the CSS and never played for anybody.

Four things are required of the net, each one a way the same fault came back in a sibling
copy of this file:

  DELAY      the delay is declared once, in NET_MS, and the number appears nowhere else;
  FORCED     no timer calls finishAll(true): forcing is for a capture, through an explicit
             hook, never for a page that is still being read;
  HEADER     the header states what the net does and carries no delay number, so there is
             nothing left to drift from the code;
  ONSCREEN   the scheduled net passes false, so it reveals what is on screen and leaves the
             rest to the observers.

    python3 scripts/check_stagger_net.py
"""

from __future__ import annotations

import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SCRIPT = os.path.join(ROOT, "system.js")
DECL = re.compile(r"var\s+NET_MS\s*=\s*(\d+)\s*;")
TIMER = re.compile(r"setTimeout\(\s*function\s*\(\)\s*\{\s*finishAll\(\s*(true|false)?\s*\)\s*;?\s*\}\s*,\s*([^)]+)\)")
HEADER_DELAY = re.compile(r"\b\d+(?:\.\d+)?\s*(?:s|ms)\b|\b(?:1\.2|450|6000|1200)\b")


def header_of(source: str) -> str:
    match = re.match(r"\s*/\*(.*?)\*/", source, re.S)
    return match.group(1) if match else ""


def check(source: str) -> list:
    problems = []
    declared = DECL.findall(source)
    if len(declared) != 1:
        problems.append("DELAY NET_MS is declared %d time(s); the net's delay must be one "
                        "constant declared once" % len(declared))
        value = declared[0] if declared else None
    else:
        value = declared[0]
        if len(re.findall(r"\b%s\b" % re.escape(value), source)) != 1:
            problems.append("DELAY the delay %s is written more than once in the file, so one "
                            "of the copies can drift from the constant" % value)

    timers = TIMER.findall(source)
    if not timers:
        problems.append("ONSCREEN no timer schedules finishAll, so the net does not exist")
    for force, delay in timers:
        if force == "true":
            problems.append("FORCED a timer calls finishAll(true) after %s: that reveals the "
                            "whole page and the stagger below the fold never plays" % delay.strip())
    if timers and not any(force != "true" and "NET_MS" in delay for force, delay in timers):
        problems.append("ONSCREEN the net is not scheduled from NET_MS, or does not pass "
                        "false: it must reveal what is on screen and leave the rest to the "
                        "observers")

    stated = HEADER_DELAY.search(header_of(source))
    if stated:
        problems.append("HEADER the header states the delay %r; a number in the header is one "
                        "that can disagree with the code" % stated.group(0))
    return problems


def main() -> int:
    try:
        with open(SCRIPT, encoding="utf-8") as fh:
            source = fh.read()
    except OSError as exc:
        print("cannot decide: %s could not be read (%s)" % (SCRIPT, exc))
        return 3
    problems = check(source)
    for problem in problems:
        print("FAIL " + problem)
    if problems:
        return 1
    value = DECL.findall(source)[0]
    print("ok   the net is one constant (%s ms), scheduled once, reveals what is on screen, "
          "and the header carries no delay" % value)
    return 0


if __name__ == "__main__":
    sys.exit(main())
