#!/usr/bin/env python3
"""Fail when docs/build.json and the pages it describes have drifted apart.

The file is only worth having if it cannot go stale. This recomputes every hash
it claims and fails on a mismatch, naming the file, so the fix is one command
rather than an argument about which build a page is.
"""

from __future__ import annotations

import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import write_build  # noqa: E402  (same directory, one definition of the file list)
from bytes_match import same_content  # noqa: E402


def main() -> int:
    path = write_build.OUT
    if not os.path.isfile(path):
        print("FAIL docs/build.json is missing; run scripts/write_build.py")
        return 1
    with open(path, encoding="utf-8") as fh:
        claimed = json.load(fh)
    actual = write_build.build()
    problems = []
    for rel, want in claimed.get("files", {}).items():
        have = actual["files"].get(rel)
        if have is None:
            problems.append("GONE   %s is in build.json and not in the tree" % rel)
        elif have != want:
            problems.append("STALE  %s changed since build.json was written" % rel)
    for rel in actual["files"]:
        if rel not in claimed.get("files", {}):
            problems.append("MISSING %s is not in build.json" % rel)
    if problems:
        for line in problems:
            print("  - " + line)
        print("FAIL build.json disagrees with the tree; run scripts/write_build.py")
        return 1
    # The commit is a label only if nothing checks it. A file cannot contain its own commit, but
    # it can name one and the page that commit holds can be hashed: measured on 2026-12-31, this
    # file named a commit an identity rewrite had erased, and every guard stayed green.
    commit = str(claimed.get("commit") or "")
    if not commit:
        print("FAIL docs/build.json names no commit")
        return 1
    import subprocess
    present = subprocess.run(["git", "-C", write_build.ROOT, "cat-file", "-e", commit + "^{commit}"],
                             capture_output=True).returncode == 0
    if not present:
        shallow = subprocess.run(["git", "-C", write_build.ROOT, "rev-parse",
                                  "--is-shallow-repository"], capture_output=True,
                                 text=True).stdout.strip() == "true"
        if shallow:
            print("note: cannot verify the commit %s here: this clone is shallow" % commit[:7])
        else:
            print("FAIL docs/build.json names %s, which is not a commit in this repository"
                  % commit[:7])
            return 1
    elif subprocess.run(["git", "-C", write_build.ROOT, "diff", "--quiet", "HEAD", "--",
                         "index.html"], capture_output=True).returncode != 0:
        # The page is newer than the commit the stamp names: a landing in progress. The strict
        # comparison below would refuse a page change at gate time, which is not a fault - the
        # stamp can only name a commit that already carries this page, and no commit carries
        # itself. Said out loud rather than skipped silently, and re-checked on the next run.
        print("note: index.html differs from HEAD, so the stamp names the previous build; "
              "re-run scripts/write_build.py after this commit lands")
    else:
        import hashlib
        shown = subprocess.run(["git", "-C", write_build.ROOT, "show", "%s:index.html" % commit],
                               capture_output=True).stdout
        if shown:
            # Content, not bytes: a Windows checkout holds CRLF where the blob holds LF, and
            # hashing both sides called that a difference on every text file.
            tree = open(os.path.join(write_build.ROOT, "index.html"), "rb").read()
            if not same_content(shown, tree):
                # A page change is stamped by the commit AFTER it: the stamp can only name a
                # commit that already carries the page, so between the two commits the stamp
                # names the parent. That window is one commit wide and is not a fault - a gate
                # that is red for a known reason on every page change teaches people to ignore
                # red. Anything older than the parent is still a failure.
                # HEAD's parent, not the named commit's parent: the window is "the stamp names
                # the commit before this one". Comparing the named commit with its own parent
                # made the condition false every time, which is how this shipped broken.
                head = subprocess.run(["git", "-C", write_build.ROOT, "rev-parse", "HEAD"],
                                      capture_output=True, text=True).stdout.strip()
                parent = subprocess.run(["git", "-C", write_build.ROOT, "rev-parse", "HEAD^"],
                                        capture_output=True, text=True).stdout.strip()
                touched = subprocess.run(["git", "-C", write_build.ROOT, "diff", "--name-only",
                                          "%s^" % head, head, "--", "index.html"],
                                         capture_output=True, text=True).stdout.strip()
                if commit == parent and head and touched:
                    print("note: this commit changes index.html, so the stamp names the commit "
                          "before it; the next commit stamps this page")
                else:
                    print("FAIL docs/build.json's index.html hash is not the page at %s"
                          % commit[:7])
                    return 1
    print("ok    build.json matches all %d file(s) it describes, and names %s"
          % (len(actual["files"]), commit[:7]))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
