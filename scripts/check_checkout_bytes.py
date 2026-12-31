#!/usr/bin/env python3
"""The checkout is byte-exact, and no tracked text file carries a CRLF.

Six repositories spent this morning normalising line endings inside every guard that
compared two files, because a Windows checkout holds CRLF where a Linux one holds LF and
each comparison then reported a difference that was not one. The smaller fix is to pin the
bytes once: `.gitattributes` with `* -text`, so git stores and checks out exactly what was
committed. This keeps that decision true.

Two failures:

  UNPINNED  `.gitattributes` does not carry `* -text`, so a checkout on another platform
            converts line endings and the comparisons named above start lying;
  CRLF      a tracked text file contains a CRLF, which a byte comparison would read as a
            change. A file with a NUL in its first 8 KB is binary and is not read as text.

    python3 scripts/check_checkout_bytes.py
"""

from __future__ import annotations

import os
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ATTRIBUTES = os.path.join(ROOT, ".gitattributes")
NUL_SCAN = 8192


def tracked() -> list:
    """Tracked paths, from git when it can answer and from the tree when it cannot.

    A mutation harness copies this repository to a scratch directory, and a copy without
    .git would otherwise make this check examine nothing and exit 3 on every case.
    """
    out = subprocess.run(["git", "-C", ROOT, "ls-files", "-z"], capture_output=True)
    if out.returncode == 0 and out.stdout.strip():
        return [p for p in out.stdout.decode("utf-8", "replace").split("\0") if p]
    found = []
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in (".git", "node_modules")]
        for name in files:
            found.append(os.path.relpath(os.path.join(base, name), ROOT))
    return sorted(found)


def pinned() -> bool:
    try:
        with open(ATTRIBUTES, encoding="utf-8") as fh:
            lines = [line.strip() for line in fh]
    except OSError:
        return False
    for line in lines:
        if line.startswith("#") or not line:
            continue
        fields = line.split()
        if fields[0] == "*" and "-text" in fields[1:]:
            return True
    return False


def main() -> int:
    problems = []
    if not pinned():
        problems.append("UNPINNED .gitattributes does not carry `* -text`, so a checkout on "
                        "another platform converts line endings and the asset tokens, the "
                        "build stamp and the served-vs-tree comparison all compare the "
                        "checkout rather than the file")
    examined = 0
    for rel in tracked():
        path = os.path.join(ROOT, rel)
        try:
            with open(path, "rb") as fh:
                data = fh.read()
        except OSError:
            continue
        if b"\0" in data[:NUL_SCAN]:
            continue  # binary: compared as it is downloaded, never normalised
        examined += 1
        if b"\r\n" in data:
            problems.append("CRLF %s carries a CRLF, so a byte comparison reads it as changed "
                            "on a checkout that stores LF" % rel)

    for problem in problems[:20]:
        print("FAIL " + problem)
    if len(problems) > 20:
        print("FAIL ... and %d more" % (len(problems) - 20))
    if examined == 0:
        print("cannot decide: no text file was read, so this run is not a pass")
        return 3
    if problems:
        print("%d problem(s) in the checkout's bytes" % len(problems))
        return 1
    print("ok   %d tracked text file(s), none carrying a CRLF, and .gitattributes pins the "
          "checkout with `* -text`" % examined)
    return 0


if __name__ == "__main__":
    sys.exit(main())
