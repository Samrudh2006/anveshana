#!/usr/bin/env python3
"""The served page and the repository must be the same bytes.

A page that loads assets/app.js by a bare path, or with a ?v= nobody re-read, keeps
serving an old file to anyone whose browser cached it. Nothing local can show that:
the working tree is always current, and every guard reads the working tree. On
27 December five commits changed app.js while app.html still asked for ?v=15.

This fetches what the site actually serves and compares it with what is committed:

    python3 scripts/check_deployed_assets.py            # the live site
    python3 scripts/check_deployed_assets.py --base URL

It reports three things per reference and exits non-zero on a difference:

  ok        the served file is byte-identical to the repository
  STALE     the served file differs - the site is serving something else
  unverified  the request failed or was rate limited; not a failure, because a
             transient CDN or network fault must not turn the check red

A missing version query on a file that has changed is reported as a warning, not a
failure: adding one is a decision, and the file may be unchanged since the last
deploy.
"""

from __future__ import annotations

import argparse
import hashlib
import os
import re
import sys
import urllib.error
import urllib.request

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(ROOT, "scripts"))
from bytes_match import same_content  # noqa: E402
BASE = "https://samrudh2006.github.io/anveshana/"
PAGES = ["index.html", "app.html"]
# The token is the first 8 hex characters of the file's SHA-256 since 27 Dec, so a
# digits-only version group stopped matching and every versioned asset fell through
# to the "carries no ?v=" branch: the guard went quiet instead of red.
REF = re.compile(r'(?:src|href)="([^"]+\.(?:js|css))(?:\?v=([0-9a-f]+))?"')


def fetch(url: str, timeout: float = 20.0):
    req = urllib.request.Request(url, headers={"User-Agent": "anveshana-asset-check"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.read(), None
    except urllib.error.HTTPError as err:
        return None, "HTTP %d" % err.code
    except Exception as err:  # noqa: BLE001 - any transport failure is "unverified"
        return None, str(err)


def local(path: str):
    full = os.path.join(ROOT, path)
    if not os.path.isfile(full):
        return None
    with open(full, "rb") as fh:
        return fh.read()


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--base", default=BASE)
    args = ap.parse_args()

    failures, warnings, unverified, checked = [], [], [], 0
    for page in PAGES:
        body, err = fetch(args.base + page)
        if body is None:
            unverified.append("%s: could not fetch (%s)" % (page, err))
            continue
        html = body.decode("utf-8", "replace")
        seen = set()
        for ref in REF.finditer(html):
            path, ver = ref.group(1), ref.group(2)
            if path.startswith("http") or path in seen:
                continue
            seen.add(path)
            clean = path.lstrip("./")
            served, serr = fetch(args.base + clean)
            if served is None:
                unverified.append("%s: %s (%s)" % (page, clean, serr))
                continue
            mine = local(clean)
            if mine is None:
                failures.append("%s references %s, which is not in the repository" % (page, clean))
                continue
            checked += 1
            # Content, not bytes: the served copy holds LF and a Windows checkout holds CRLF,
            # which is the checkout's business and not a stale deploy.
            if not same_content(served, mine):
                failures.append("%s: served %s differs from the repository%s"
                                % (page, clean, "" if ver else " (and it carries no ?v=)"))
            elif ver is None:
                warnings.append("%s: %s matches but has no ?v= - a cached copy cannot be invalidated"
                                % (page, clean))

    for item in unverified:
        print("skip " + item + " - unverified")
    for warning in warnings:
        print("warn " + warning)
    for failure in failures:
        print("FAIL " + failure)
    if failures:
        print("%d of %d asset(s) differ" % (len(failures), checked + len(failures)))
        return 1
    tail = ""
    if unverified:
        tail += ", %d unverified" % len(unverified)
    if warnings:
        tail += ", %d without a ?v=" % len(warnings)
    print("ok   %d served asset(s) match the repository%s" % (checked, tail))
    return 0


if __name__ == "__main__":
    sys.exit(main())
