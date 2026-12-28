#!/usr/bin/env python3
"""No page may paint with a colour literal outside the block that defines it.

theme.css is the one file that differs between these projects, and it is the one
file that is allowed to name a colour. Everything else refers to it: `var(--ink)`,
`var(--line2)`, `var(--accent)`. That rule was broken in the console, which carried
its own :root with a second copy of the palette and then 32 more literals in the
rules below it, so the same button had two definitions and the one that won
depended on which stylesheet a page happened to link. The landing page carried 24
in its inline style and chart, the shared system.css carried 11, and the two
scripts carried six more in inline styles.

The rule here is narrow on purpose: a literal is fine where a token is defined
(a `:root{...}` or `html[data-theme="dark"]{...}` block, in a stylesheet or in a
template string that ships one), and nowhere else. A raw rgb()/rgba() with numeric
channels is the same problem as a raw hex and is caught the same way - build it
from a token with the `rgba(var(--paper-rgb),.94)` form theme.css already uses.

Excluded on purpose, because they are not pages or stylesheets that can read a
token: the vendored libraries, the fonts, the illustration and icon SVGs
(art/register-band.svg, favicon.svg - a standalone icon file cannot resolve a
var() from a page), and the screenshots.

    python3 scripts/check_no_raw_hex.py             # check the repository
    python3 scripts/check_no_raw_hex.py --self-test  # prove it rejects a new literal
"""

from __future__ import annotations

import argparse
import glob
import os
import re
import shutil
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PALETTE = os.path.join(ROOT, "theme.css")

# A colour a browser will paint: a hex, or a functional notation whose first
# channel is a number (rgba(var(--x),.4) is a token use, not a literal).
LITERAL = re.compile(r"#[0-9a-fA-F]{3,8}\b|\b(?:rgba?|hsla?)\(\s*[\d.]+%?\s*[,)]")
# Where a literal is allowed to live: the declarations that define the palette.
DEFINITION = re.compile(
    r":root\s*\{[^}]*\}|html\[data-theme=[\"'][^\"']+[\"']\]\s*\{[^}]*\}", re.S)
# A meta theme-color cannot hold a var(), so the browser-chrome colour is the one
# literal a page may state outside a token block.
META = re.compile(r"<meta\s+name=[\"']theme-color[\"']\s+content=[\"'][^\"']*[\"']\s*/?>")
# A comment paints nothing, so a palette table written down in prose is not a
# literal that needs a token. Everything a browser can read is still checked.
COMMENT = re.compile(r"/\*.*?\*/|<!--.*?-->", re.S)


def surfaces(root: str = ROOT) -> list[str]:
    """Every page, stylesheet and shipping script that must paint from tokens."""
    found = sorted(glob.glob(os.path.join(root, "*.html")))
    found += sorted(glob.glob(os.path.join(root, "*.css")))
    found += sorted(glob.glob(os.path.join(root, "assets", "*.js")))
    found += sorted(glob.glob(os.path.join(root, "assets", "core", "*.js")))
    found += sorted(glob.glob(os.path.join(root, "docs", "*.html")))
    return [p for p in found if os.path.basename(p) != "check_no_raw_hex.py"]


def mask(text: str) -> str:
    """Blank the blocks a literal may live in, keeping the line count so a report
    points at the real line."""
    out = text
    for pattern in (COMMENT, DEFINITION, META):
        out = pattern.sub(lambda m: re.sub(r"[^\n]", " ", m.group(0)), out)
    return out


def offenders(path: str) -> list[tuple[int, str]]:
    with open(path, encoding="utf-8") as fh:
        text = fh.read()
    masked = mask(text)
    lines = text.splitlines()
    found = []
    for match in LITERAL.finditer(masked):
        line = masked.count("\n", 0, match.start()) + 1
        context = lines[line - 1].strip() if line - 1 < len(lines) else ""
        found.append((line, context[:160]))
    return found


def allowed(path: str) -> int:
    """How many literals this file states inside its palette blocks."""
    with open(path, encoding="utf-8") as fh:
        text = fh.read()
    return len(LITERAL.findall(text)) - len(LITERAL.findall(mask(text)))


def scan(paths: list[str]) -> tuple[int, int]:
    total = 0
    literals_allowed = 0
    for path in paths:
        for line, context in offenders(path):
            total += 1
            print("%s:%d: colour literal outside a token block - %s"
                  % (os.path.relpath(path, ROOT) if path.startswith(ROOT) else path, line, context))
        literals_allowed += allowed(path)
    return total, literals_allowed


def report(paths: list[str]) -> int:
    total, literals_allowed = scan(paths)
    if total:
        print("\n%d colour literal%s painted where a token belongs. Name it in %s and use "
              "var(--name)." % (total, "" if total == 1 else "s", os.path.relpath(PALETTE, ROOT)))
        return 1
    print("ok   %d files paint from tokens; %d literal%s defined in a palette block"
          % (len(paths), literals_allowed, "" if literals_allowed == 1 else "s"))
    return 0


def self_test() -> int:
    """Four copies of the real files, two that must fail and two that must pass."""
    work = tempfile.mkdtemp()
    failures = 0
    try:
        css = os.path.join(work, "assets")
        os.makedirs(css, exist_ok=True)
        with open(os.path.join(ROOT, "assets", "style.css"), encoding="utf-8") as fh:
            style = fh.read()
        with open(PALETTE, encoding="utf-8") as fh:
            palette = fh.read()

        cases = [
            ("a raw hex in a rule is rejected", "style.css",
             style.replace(".hint {", ".hint { color:#ff0000;", 1), 1),
            ("a raw rgb() in a rule is rejected", "style.css",
             style.replace(".hint {", ".hint { background:rgb(10,20,30);", 1), 1),
            ("a literal inside the palette block is accepted", "style.css",
             palette.replace("--accent:#B04A16;", "--accent:#B04A16; --probe:#123456;", 1), 0),
            ("a literal inside a dark-theme block is accepted", "style.css",
             style.replace(':root {', ':root {', 1) + '\nhtml[data-theme="dark"]{ --probe:#654321; }\n', 0),
        ]
        for label, name, body, expected in cases:
            path = os.path.join(css, name)
            with open(path, "w", encoding="utf-8") as fh:
                fh.write(body)
            found = offenders(path)
            if (1 if found else 0) == expected:
                print("ok   %s (%d literal%s flagged)" % (label, len(found), "" if len(found) == 1 else "s"))
            else:
                failures += 1
                print("FAIL %s: expected %d, found %d" % (label, expected, len(found)), file=sys.stderr)

        # the repository as it stands has to pass, or the guard rejects everything
        paths = surfaces()
        if report(paths) != 0:
            failures += 1
            print("FAIL the guard rejects the repository as it stands", file=sys.stderr)
        else:
            print("ok   accepted: the repository as it stands")
    finally:
        shutil.rmtree(work, ignore_errors=True)
    if failures:
        print("\n%d self-test case(s) wrong" % failures, file=sys.stderr)
        return 1
    print("\nall self-test cases behave")
    return 0


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--self-test", action="store_true")
    parser.add_argument("--quiet", action="store_true")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    paths = surfaces()
    if args.quiet:
        total, _ = scan(paths)
        return 1 if total else 0
    return report(paths)


if __name__ == "__main__":
    sys.exit(main())
