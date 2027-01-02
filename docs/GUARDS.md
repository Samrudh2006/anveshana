# Guards: how to run them, and the four things that make one lie

`scripts/check_all.py` runs every guard the repository has: it enumerates `scripts/check_*.py`,
every `render_*.py` or `build_*.py` that answers `--check`, and every `readme_*_report.py` that
answers `--self-test`, then the test suite. A guard added tomorrow is picked up without editing
a list. The floor in `scripts/check_all.json` stops a guard being dropped from the repository;
the enumeration stops one being dropped from the list.

    python3 scripts/check_all.py               # local
    python3 scripts/check_all.py --profile land   # before a commit (excludes what a landing cannot answer)
    python3 scripts/check_all.py --profile ci     # in the workflow

## Exit codes

    0  verified: the question was asked and the answer is good
    1  the thing is wrong, and the guard names what
    2  usage error: argparse owns this code, and no guard returns it by hand
    3  cannot decide: no network, no credential, an absent fixture, a deploy behind this checkout

The aggregate answers in the same codes: a fault exits 1 and outranks an unknown; nothing
failed but something could not be decided exits 3; 0 only when every check decided and agreed.
`scripts/check_exit_codes.py` keeps that true, including that no checker claims 2.

## Read the exit code without a pipe

    python3 scripts/check_thing.py > /tmp/out.txt 2>&1; rc=$?      # then read $rc and the file
    set -o pipefail; python3 scripts/check_thing.py 2>&1 | tail -3 # the left side's status survives

`cmd | tail -3; echo $?` reports **tail's** status, which is almost always 0, so a failing guard
reads as a pass. When an exit code is reported, say how it was captured.

## A guard must not write what it checks

A check that mutates the tree it is checking is not idempotent: two runs of the same gate on the
same commit can disagree, and the second run's green says nothing about the first run's red.

The sweep, run on a clean tree:

    for f in scripts/check_*.py; do python3 "$f" >/dev/null 2>&1; git status --porcelain; done

Anything printed by `git status` was written by a check. Measured here on 2026-12-31: 26 of 26
checks ran and left the tree clean. The mutation harness mutates a copy in a temporary directory,
so it has no restore to get right and no window in which a kill leaves the tree corrupted.

## What makes a mutation case prove nothing

A fail case is only evidence if the guard could have failed:

* the planted value must be absent from **the source the guard reads**, not merely from the tree,
  and the answer must be printed before the case runs (`check_guards_fail.py` greps for its
  sentinel and fails the run if the tree carries it);
* the source must have **resolved** - a row that never found its file compares nothing, and a
  guard that compares nothing says nothing;
* the planted fault must be **where the guard looks**: a guard that reads HEAD cannot see a
  working-tree edit, one that reads the index cannot see an untracked file;
* a case that plants a `+-1` becomes vacuous the moment the source grows into that value.

## Delta guards compare the working tree with a commit

The "now" side must be the working tree and the "before" side the commit, so the movement is
visible before it is committed; in CI the working tree is the commit and the number is the same.
`scripts/check_suite_count.py` had this backwards on its first run and passed over its own case.

FLEET-GATE-REFERENCE: docs/check-all-timings.md — the fleet reference for what a gate costs, what a green is worth, and the three outcomes (red, cannot-decide, green). Canonical copy: https://github.com/Samrudh2006/soc-suite/blob/main/docs/check-all-timings.md. This repository carries a pointer, not a copy.
