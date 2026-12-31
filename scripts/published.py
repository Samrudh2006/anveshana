#!/usr/bin/env python3
"""The commit this site was published from, written where a reader can check it.

anveshana is served by Pages from the branch, so nothing is written at deploy time: the bytes a
reader gets are the committed bytes. The stamp therefore has to be committed too - and that walks
into the rule pramana found, which is that the stamp's own files cannot count as published. If they
did, the newest commit that changed a published file would always be the stamp commit and the stamp
could name nothing but itself.

Two files carry the stamp, from one source: the `meta[name=build]` tag in each page, and `build.json`
at the site root with `commit`, `short` and `html_sha256` - the sha256 of the served index.html - so
a reader can check the claim with two curls and a hash, with no clone and no tool.

The stamp commit is recognised rather than guessed at: a commit that touched only pages and
build.json, and whose page diff is nothing but the tag line, is a stamp commit and is skipped when
looking for the newest commit that actually changed what a reader reads.

    python3 scripts/published.py --commit    # the commit to name
    python3 scripts/published.py --write     # write the tag and build.json
    python3 scripts/published.py --verify    # the three facts must agree, or exit 1
"""

from __future__ import annotations

import hashlib
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PAGES = ["index.html", "app.html", "phone.html"]
PUBLISHED = PAGES + ["system.css", "system.js", "theme.css", "favicon.svg", "assets", "vendor",
                     "fonts", "art", "docs", "FACTS.md", "ACCURACY.md", "COMPARISON.md",
                     "README.md"]
STAMP_FILES = {"build.json"}
TAG = re.compile(r'<meta name="build" content="([^"]*)">')


def git(*args: str, root: str | None = None) -> str:
    out = subprocess.run(["git", "-C", root or ROOT] + list(args), capture_output=True, text=True)
    return out.stdout


def is_stamp_commit(sha: str, root: str | None = None) -> bool:
    """True when this commit changed nothing a reader reads except the stamp itself."""
    changed = [p for p in git("show", "--format=", "--name-only", sha, root=root).split() if p]
    if not changed or not set(changed) <= (set(PAGES) | STAMP_FILES):
        return False
    # Compare the page with its tag line removed on both sides, rather than reading the diff:
    # inserting the tag also rewrites the line it is inserted into, so a diff-line test sees an
    # ordinary edit and calls the stamp commit a real one.
    def body(text: str) -> str:
        # The tag goes in on its own line, so removing it leaves whitespace behind that the page
        # before the stamp never had. Compare the bytes with whitespace removed: any real edit to
        # the page survives that, and the stamp's own newline does not.
        return "".join(TAG.sub("", text).split())

    for name in sorted(set(changed) & set(PAGES)):
        if body(git("show", "%s^:%s" % (sha, name), root=root)) != \
                body(git("show", "%s:%s" % (sha, name), root=root)):
            return False
    return True


def newest_published_commit(root: str | None = None) -> str:
    """The newest commit that changed a published file, skipping the stamp commits themselves."""
    listing = git("log", "--max-count=200", "--format=%H", "--name-only", "HEAD", "--",
                 *PUBLISHED, root=root)
    commits, current = [], None
    for line in listing.splitlines():
        line = line.strip()
        if not line:
            continue
        if len(line) == 40 and all(c in "0123456789abcdef" for c in line):
            current = (line, [])
            commits.append(current)
        elif current is not None:
            current[1].append(line)
    for sha, files in commits:
        if not set(files) <= (set(PAGES) | STAMP_FILES):
            return sha
        if not is_stamp_commit(sha, root=root):
            return sha
    return ""


def sha256(path: str, root: str | None = None) -> str:
    with open(os.path.join(root or ROOT, path), "rb") as handle:
        return hashlib.sha256(handle.read()).hexdigest()


def write(commit: str, root: str | None = None) -> int:
    tag = '<meta name="build" content="%s">' % commit
    stamped = 0
    for name in PAGES:
        path = os.path.join(root or ROOT, name)
        if not os.path.exists(path):
            continue
        with open(path, encoding="utf-8") as handle:
            text = handle.read()
        if 'name="build"' in text:
            text = TAG.sub(tag, text)
        elif "<head>" in text:
            text = text.replace("<head>", "<head>\n" + tag, 1)
        else:
            continue
        with open(path, "w", encoding="utf-8") as handle:
            handle.write(text)
        stamped += 1
    with open(os.path.join(root or ROOT, "build.json"), "w", encoding="utf-8") as handle:
        json.dump({"commit": commit, "short": commit[:7], "html_sha256": sha256("index.html", root=root),
                   "note": "the newest commit that changed a published file; html_sha256 is the "
                           "served index.html, so a reader can check the tag with two curls"},
                  handle, indent=1, sort_keys=True)
        handle.write("\n")
    print("stamped %s into %d page(s) and build.json" % (commit, stamped))
    return 0


def verify() -> int:
    problems = []
    with open(os.path.join(ROOT, "build.json"), encoding="utf-8") as handle:
        manifest = json.load(handle)
    commit = manifest.get("commit", "")
    with open(os.path.join(ROOT, "index.html"), encoding="utf-8") as handle:
        found = TAG.search(handle.read())
    served = sha256("index.html")
    if not found:
        problems.append("index.html carries no meta[name=build] tag")
    elif found.group(1) != commit:
        problems.append("the meta tag names %s and build.json names %s"
                        % (found.group(1) or "(nothing)", commit or "(nothing)"))
    if manifest.get("short") != commit[:7]:
        problems.append("build.json short is %r and the commit is %r"
                        % (manifest.get("short"), commit[:7]))
    if manifest.get("html_sha256") != served:
        problems.append("build.json html_sha256 does not match the served index.html")
    if commit:
        present = subprocess.run(["git", "-C", ROOT, "cat-file", "-e", commit + "^{commit}"],
                                 capture_output=True).returncode == 0
        if not present:
            shallow = git("rev-parse", "--is-shallow-repository").strip() == "true"
            problems.append("cannot verify: this clone is shallow and does not contain %s" % commit
                            if shallow else
                            "the commit this page names, %s, is not in this repository" % commit)
    print("compared: meta tag %s | build.json commit %s | index.html sha256 %s"
          % (found.group(1) if found else "(no tag)", commit or "(none)", served[:16]))
    for problem in problems:
        print("FAIL " + problem)
    if not problems:
        print("stamp ok: meta tag, build.json and html_sha256 name %s" % commit)
    return 1 if problems else 0


def main() -> int:
    if "--write" in sys.argv:
        return write(os.environ.get("STAMP_COMMIT") or newest_published_commit())
    if "--verify" in sys.argv:
        return verify()
    commit = newest_published_commit()
    if not commit:
        print("cannot read the newest published commit from this clone", file=sys.stderr)
        return 2
    print(commit)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
