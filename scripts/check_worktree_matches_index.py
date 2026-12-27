#!/usr/bin/env python3
"""A file git calls clean whose content differs from the blob it holds is a trap.

Git decides a path is unmodified from its stat cache - size, ctime, mtime. When
those match what the index recorded it never hashes the file, so an edit that keeps
the size and lands inside the same second can be committed as "unmodified": the
commit message describes a change the commit does not contain. That happened on
28 December in another repository - a guard floor was edited, `git add -A` said
nothing, and the pushed commit did not carry the change. A fresh clone of the
pushed sha ran fourteen guards against a floor of thirteen.

This hashes every tracked file against the blob git holds for it and fails when a
file git reports as clean differs. Ordinary unstaged edits are not failures - git
reports those itself - so they are skipped by name, and the coverage line says how
many were skipped.

    python3 scripts/check_worktree_matches_index.py
"""
from __future__ import annotations

import hashlib
import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", ROOT] + list(args), capture_output=True).stdout


def blob_hash(path: str) -> str | None:
    try:
        with open(path, "rb") as fh:
            data = fh.read()
    except OSError:
        return None
    head = b"blob %d\0" % len(data)
    return hashlib.sha1(head + data).hexdigest()


def main() -> int:
    tracked = [entry for entry in git("ls-files", "-s", "-z").split(b"\0") if entry]
    if not tracked:
        print("FAIL no tracked files could be read; is this a git checkout?", file=sys.stderr)
        return 1
    modified = set()
    for entry in git("status", "--porcelain", "-z").split(b"\0"):
        if not entry:
            continue
        text = entry.decode("utf-8", "replace")
        if len(text) > 3:
            modified.add(text[3:])

    problems = []
    checked = skipped = 0
    for entry in tracked:
        meta, _, raw_path = entry.partition(b"\t")
        fields = meta.split()
        if len(fields) < 2:
            continue
        recorded = fields[1].decode()
        path = raw_path.decode("utf-8", "replace")
        if path in modified:
            skipped += 1
            continue
        actual = blob_hash(os.path.join(ROOT, path))
        if actual is None:
            problems.append("%s is tracked but not on disk" % path)
            continue
        checked += 1
        if actual != recorded:
            problems.append(
                "%s differs from the blob git holds for it (%s on disk, %s in the index) "
                "while git reports it clean - a commit of this tree would carry the old bytes"
                % (path, actual[:8], recorded[:8]))
    for problem in problems:
        print("FAIL " + problem)
    if problems:
        print("%d tracked file(s) disagree with the index; refresh the index before committing"
              % len(problems))
        return 1
    print("ok %d tracked file(s) hash to the blob the index holds (%d reported modified, skipped)"
          % (checked, skipped))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
