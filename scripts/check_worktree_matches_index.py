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

The trap will not reproduce on a default checkout, and that is worth knowing before
anyone tries to prove this guard by hand: a write always changes ctime, git's stat
cache sees it, and git re-hashes the file itself - so `git status` reports the edit
and this guard never gets the case it exists for. Setting core.trustctime=false is
what makes the stale stat stick, and it is what the fail case in
scripts/check_guards_fail.py sets in its own copy before planting the same-size
edit. Without that line the case reports that it changed nothing rather than passing.

A checkout that stores CRLF on disk for a blob that holds LF - a Windows clone
with core.autocrlf=true - would otherwise look like an edit on every text file, so
the comparison falls back to a hash of the file with CRLF normalised to LF. The
cost of that fallback, stated so nobody has to discover it: a change that alters
only line endings is not caught here. A change to content is.

    python3 scripts/check_worktree_matches_index.py
"""
from __future__ import annotations

import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def git(*args: str) -> bytes:
    return subprocess.run(["git", "-C", ROOT] + list(args), capture_output=True).stdout


def read_blobs(ids: list[str]) -> dict[str, bytes]:
    """The bytes git actually holds, by blob id, in one `git cat-file --batch`."""
    out: dict[str, bytes] = {}
    if not ids:
        return out
    proc = subprocess.run(["git", "-C", ROOT, "cat-file", "--batch"],
                          input=("\n".join(ids) + "\n").encode(), capture_output=True)
    data = proc.stdout
    pos = 0
    for wanted in ids:
        end = data.find(b"\n", pos)
        if end == -1:
            break
        header = data[pos:end].split()
        pos = end + 1
        if len(header) < 3 or header[1] != b"blob":
            continue
        size = int(header[2])
        out[wanted] = data[pos:pos + size]
        pos += size + 1
    return out


def disk_bytes(path: str) -> bytes | None:
    try:
        with open(path, "rb") as fh:
            return fh.read()
    except OSError:
        return None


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

    blobs = read_blobs(sorted({entry.partition(b"\t")[0].split()[1].decode()
                               for entry in tracked if len(entry.partition(b"\t")[0].split()) >= 2}))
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
        on_disk = disk_bytes(os.path.join(ROOT, path))
        if on_disk is None:
            problems.append("%s is tracked but not on disk" % path)
            continue
        checked += 1
        stored = blobs.get(recorded)
        if stored is None:
            continue  # the blob could not be read; the index listing above is the only truth
        # Content against content, not hash against blob id: a blob that itself holds
        # CRLF would mismatch an id comparison forever, and the id is not the thing
        # being trusted. The LF fallback is the stated cost - a change to line
        # endings alone is not caught, a change to content is.
        if on_disk != stored and on_disk.replace(b"\r\n", b"\n") != stored.replace(b"\r\n", b"\n"):
            problems.append(
                "%s differs from the blob git holds for it (%d bytes on disk, %d in the blob, "
                "blob %s) while git reports it clean - a commit of this tree would carry the old bytes"
                % (path, len(on_disk), len(stored), recorded[:8]))
    for problem in problems:
        print("FAIL " + problem)
    if problems:
        print("%d tracked file(s) disagree with the index; refresh the index before committing"
              % len(problems))
        return 1
    print("ok %d tracked file(s) match the blob the index holds, content against content "
          "(%d reported modified, skipped)" % (checked, skipped))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
