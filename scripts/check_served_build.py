#!/usr/bin/env python3
"""The live site is serving the commit this checkout is at.

A screenshot is evidence only if it shows the build being described. Two lanes reported a
rendered result from an image taken an hour before the change, and the image was relayed as
though it had been checked - worse than no image, because it turns an unverified claim into
an apparently verified one. docs/build.json is served beside the page and names the commit
it was built from, so the question "is what I am looking at this commit?" has an answer that
does not depend on a timestamp.

    0  the served page is byte-identical to this checkout's page
    3  it is not, or the site did not answer: the deploy is behind, so a screenshot taken now
       is of a different build. Not a fault - a deploy is not instant - and not a pass either.
    1  the served build stamp names a commit this repository does not have

The comparison is the page's content, not the stamp's commit line: a stamp names the commit
the page was built from, and a later commit that does not touch the page leaves it pointing
at an older one on purpose. What a screenshot has to match is the page.

Excluded from the landing and CI gates for the same reason the deployed-asset check is: a
push races the deploy that publishes it. Run it before attaching a screenshot.
"""

from __future__ import annotations

import json
import os
import subprocess
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from bytes_match import content_hash  # noqa: E402
BASE = "https://samrudh2006.github.io/anveshana/"


def head() -> str:
    return subprocess.run(["git", "-C", ROOT, "rev-parse", "HEAD"], capture_output=True,
                          text=True).stdout.strip()


def served(url: str = BASE) -> dict:
    request = urllib.request.Request(url + "docs/build.json",
                                     headers={"User-Agent": "anveshana-served-build"})
    with urllib.request.urlopen(request, timeout=20) as response:
        return json.loads(response.read().decode("utf-8"))


def main(url: str = BASE) -> int:
    here = head()
    if not here:
        print("cannot decide: this checkout has no HEAD to compare with")
        return 3
    try:
        build = served()
    except (urllib.error.URLError, urllib.error.HTTPError, ValueError, OSError) as exc:
        print("cannot decide: the served build stamp could not be read (%s)" % exc)
        return 3
    live = str(build.get("commit") or "")
    try:
        request = urllib.request.Request(url + "index.html",
                                         headers={"User-Agent": "anveshana-served-build"})
        with urllib.request.urlopen(request, timeout=20) as response:
            served_page = response.read()
    except (urllib.error.URLError, urllib.error.HTTPError, OSError) as exc:
        print("cannot decide: the served page could not be read (%s)" % exc)
        return 3
    with open(os.path.join(ROOT, "index.html"), "rb") as fh:
        local_page = fh.read()
    if content_hash(served_page) == content_hash(local_page):
        print("ok   the live page is byte-identical to this checkout's page (%s)" % here[:7])
        return 0
    known = subprocess.run(["git", "-C", ROOT, "cat-file", "-e", live + "^{commit}"],
                           capture_output=True).returncode == 0
    if not known:
        print("FAIL the live site serves %s, which is not a commit in this repository"
              % (live[:7] or "(none)"))
        return 1
    print("cannot decide: the live page differs from this checkout's page (served build %s, "
          "this checkout %s) - the deploy is behind, so a screenshot now is of the older build"
          % (live[:7], here[:7]))
    return 3


if __name__ == "__main__":
    sys.exit(main())
