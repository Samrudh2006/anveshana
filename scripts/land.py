#!/usr/bin/env python3
"""Commit through the gate, so a red gate cannot become a commit.

The habit this replaces: run check_all, pipe its output through tail, read a
zero that belongs to tail, and commit anyway. That shipped a red commit tonight
on another lane, and on this one it produced a claims run that printed two
failures while its exit line said zero.

A rule you have to remember is not a guarantee. This script runs the gate as a
subprocess, reads its returncode in Python, and stages nothing when it is
non-zero - no matter what happens to the output afterwards, because the decision
is made before any output is printed. It then pins the author and committer to
the repository owner and reads the identity back out of the new commit.

    python3 scripts/land.py --message-file /tmp/msg.txt
    python3 scripts/land.py --gate-only                  # just run the gate
    python3 scripts/land.py --gate 'false' --message-file /tmp/msg.txt   # prove it refuses
"""

from __future__ import annotations

import argparse
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OWNER = ("Venkata Satya Samrudh Dwivedula", "samrudhdwivedula12@gmail.com")


def run(cmd, **kwargs):
    return subprocess.run(cmd, cwd=ROOT, capture_output=True, text=True, **kwargs)


def gate(command: str) -> int:
    result = subprocess.run(command, cwd=ROOT, shell=True, capture_output=True, text=True)
    lines = (result.stdout + result.stderr).strip().splitlines()
    for line in lines[-6:]:
        print("  " + line)
    print("gate exit %d: %s" % (result.returncode, command))
    return result.returncode


def main() -> int:
    ap = argparse.ArgumentParser(description="Run the gate, then commit only if it passed.")
    ap.add_argument("--message-file", default="", help="file holding the commit message")
    ap.add_argument("--gate", default="%s scripts/check_all.py --profile land" % sys.executable)
    ap.add_argument("--gate-only", action="store_true", help="run the gate and stop")
    args = ap.parse_args()

    # Stage first, then gate, because one of the guards compares the index with
    # the working tree and refuses a commit that would not include an edit. That
    # guard caught this script on its second use. Staging is reversible and
    # committing is not, so a red gate unstages and leaves the tree exactly as it
    # was found: content untouched, nothing committed.
    run(["git", "add", "-A"])
    if gate(args.gate) != 0:
        if args.gate_only:
            run(["git", "reset", "-q"])
        else:
            run(["git", "reset", "-q"])
        print("REFUSED: the gate failed, nothing was committed and the index was reset")
        return 1
    if args.gate_only:
        run(["git", "reset", "-q"])
        return 0
    if not args.message_file:
        print("REFUSED: no --message-file, so there is nothing to commit with")
        run(["git", "reset", "-q"])
        return 1

    staged = run(["git", "diff", "--cached", "--name-only"]).stdout.strip()
    if not staged:
        print("nothing staged after the gate; no commit made")
        return 0

    env = dict(os.environ)
    env.update({
        "GIT_AUTHOR_NAME": OWNER[0], "GIT_AUTHOR_EMAIL": OWNER[1],
        "GIT_COMMITTER_NAME": OWNER[0], "GIT_COMMITTER_EMAIL": OWNER[1],
    })
    hook = os.path.join(ROOT, ".githooks", "pre-commit")
    result = subprocess.run(["git", "-c", "core.hooksPath=.githooks", "commit", "-F", args.message_file],
                            cwd=ROOT, capture_output=True, text=True, env=env)
    if result.returncode != 0:
        print((result.stdout + result.stderr).strip()[-800:])
        print("REFUSED: git commit failed; the tree is staged, not committed")
        return 1

    identity = run(["git", "log", "-1", "--format=%an <%ae> / %cn <%ce>"]).stdout.strip()
    print("committed: " + run(["git", "log", "-1", "--format=%h %s"]).stdout.strip())
    print("identity:  " + identity)
    if identity != "%s <%s> / %s <%s>" % (OWNER[0], OWNER[1], OWNER[0], OWNER[1]):
        print("WARNING: identity is not the repository owner; fix it before pushing")
        return 1
    print("hook:      " + ("present" if os.path.isfile(hook) else "MISSING"))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
