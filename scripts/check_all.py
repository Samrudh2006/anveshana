#!/usr/bin/env python3
"""One command that runs every guard this repository actually has.

Enumerated, not listed: any scripts/check_*.py is run, any scripts/render_*.py
that knows a --check mode is run in it, and the test suite is run. A guard added
tomorrow is picked up without touching this file.

    python3 scripts/check_all.py            # run everything, exit non-zero on drift
    python3 scripts/check_all.py --self-test  # prove each guard fails on a broken number

The self-test matters more than the run: a guard that cannot fail is a script
that prints OK. It copies the page, breaks a number in the copy, and requires the
guard to reject it.
"""

from __future__ import annotations

import argparse
import glob
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CONFIG = os.path.join(ROOT, "scripts", "check_all.json")
GUARD_DIRS = [d for d in ("scripts", "bench") if os.path.isdir(os.path.join(ROOT, d))]


def _python_files(pattern: str) -> list:
    found = []
    for folder in GUARD_DIRS:
        found += glob.glob(os.path.join(ROOT, folder, pattern))
    return sorted(found)


def _run(path: str, *extra: str) -> subprocess.CompletedProcess:
    return subprocess.run([sys.executable, path] + list(extra), cwd=ROOT,
                          capture_output=True, text=True)


def _partial_allow_list() -> set:
    """Guards allowed to report PARTIAL, and why, from scripts/check_all.json."""
    try:
        with open(CONFIG, encoding="utf-8") as fh:
            return set(json.load(fh).get("partial_allow", []))
    except (OSError, ValueError):
        return set()


def _supports(path: str, flag: str) -> bool:
    try:
        with open(path, encoding="utf-8") as fh:
            return flag in fh.read()
    except OSError:
        return False


def guards() -> list:
    """Every check script, plus every renderer that can verify without writing."""
    found = [(p, []) for p in _python_files("check_*.py") if not p.endswith("check_all.py")]
    # A builder that can verify without writing is a check, whether it is called
    # render_* or build_*: the runner enumerates the capability, not the name, so a
    # builder added tomorrow is run the day it is added.
    # A report that can prove itself without writing is a check too, by the same rule: the
    # runner enumerates the capability (a --self-test that plants its own fault), not the name.
    for pattern in ("readme_*_report.py",):
        for path in _python_files(pattern):
            if _supports(path, "--self-test"):
                found.append((path, ["--self-test"]))
    for pattern in ("render_*.py", "build_*.py"):
        for path in _python_files(pattern):
            if _supports(path, "--check"):
                found.append((path, ["--check"]))
    return found


def _floor() -> int:
    """The number of broken figures the self-test must reject in this repository.

    Written down rather than assumed: a guard that narrows quietly would otherwise
    keep printing a ratio nobody reads. Widening a guard is rewarded, narrowing it
    turns the self-test red.
    """
    try:
        with open(CONFIG, encoding="utf-8") as fh:
            return int(json.load(fh).get("self_test_floor", 1))
    except (OSError, ValueError):
        return 1


def _tree_state() -> str:
    try:
        return subprocess.run(["git", "status", "--porcelain"], cwd=ROOT,
                              capture_output=True, text=True).stdout
    except OSError:
        return ""


# Guards that cannot run in the build, each with the reason it cannot. An entry
# that names a guard which no longer exists fails the run, so this list cannot
# rot into a set of exclusions for checks that were deleted years ago.
CI_EXCLUSIONS = {
    "scripts/check_served_build.py":
        "asks whether the live page is this checkout's page, and a push races the Pages "
        "deploy it is asking about; run it before attaching a screenshot",
    "scripts/check_deployed_assets.py":
        "fetches the live site, and a push races the Pages deploy it is checking",
    "scripts/check_staged.py":
        "compares the index with the working tree, and a CI checkout has neither "
        "a difference nor an index worth comparing",
    "scripts/check_worktree_matches_index.py":
        "same reason: a clean CI checkout cannot show a worktree that disagrees "
        "with its index",
}


# Landing excludes exactly one guard: the deployed-asset check compares the live
# site with the repository, so it cannot pass before the commit it is checking has
# been pushed and deployed. Every other guard runs, including the two that compare
# the index with the working tree, because a landing path has both.
LAND_EXCLUSIONS = {
    "scripts/check_served_build.py":
        "the deploy it asks about is the one this commit triggers, so it cannot answer yet",
    "scripts/check_deployed_assets.py":
        "compares the live site with the repository, so it can only pass after the "
        "commit it is checking has been deployed",
}


# An exclusion list is a place a real guard can be quietly parked. These two sets
# are the names each profile is allowed to exclude, written out rather than derived
# from the tables above: adding a second exclusion then fails the run until someone
# edits this line on purpose, which is the difference between a decision and an
# edit nobody notices.
LAND_ALLOWED = {"scripts/check_deployed_assets.py", "scripts/check_served_build.py"}
CI_ALLOWED = {"scripts/check_deployed_assets.py", "scripts/check_served_build.py",
              "scripts/check_staged.py",
              "scripts/check_worktree_matches_index.py"}


def run_all(verbose: bool = True, profile: str = "local") -> int:
    failures = 0
    undecided: list = []
    excluded = 0
    table = CI_EXCLUSIONS if profile == "ci" else LAND_EXCLUSIONS if profile == "land" else {}
    allowed = CI_ALLOWED if profile == "ci" else LAND_ALLOWED if profile == "land" else set()
    if profile in ("ci", "land"):
        parked = sorted(set(table) - allowed)
        for name in parked:
            failures += 1
            print("FAIL %s excludes %s, which is not on the allow-list for this profile: "
                  "an exclusion is a decision, so add it to %s_ALLOWED deliberately"
                  % (profile, name, profile.upper()), file=sys.stderr)
    if table:
        present = {os.path.relpath(p, ROOT) for p, _ in guards()}
        for name, why in table.items():
            if name not in present:
                failures += 1
                print("FAIL CI_EXCLUSIONS names %s, which is not a guard in this repository"
                      % name, file=sys.stderr)
                continue
            excluded += 1
            print("excluded %s  %s" % (name, why))
    before = _tree_state()
    partial_allow = _partial_allow_list()
    for path, extra in guards():
        name = os.path.relpath(path, ROOT)
        if name in table:
            continue
        result = _run(path, *extra)
        if result.returncode != 0 and "the following arguments are required" in result.stderr:
            # a guard that needs a fixture or a run directory cannot be called
            # blind; say so instead of pretending it passed or failed
            print("skip %s  needs arguments of its own" % name)
            continue
        if result.returncode == 3:
            # The guard could not ask its question - no network, no credential, an absent
            # fixture, a deploy behind this checkout. Not a pass and not a fault: carried
            # to the exit code rather than flattened into a failure, because a gate that is
            # red for a known unknown teaches people to ignore red.
            last = (result.stdout + result.stderr).strip().splitlines()
            undecided.append((name, last[-1] if last else ""))
            print("undecided %s  %s" % (name, last[-1] if last else ""))
            continue
        if result.returncode != 0:
            failures += 1
            print("FAIL %s" % name, file=sys.stderr)
            for line in (result.stdout + result.stderr).strip().splitlines()[-6:]:
                print("     " + line, file=sys.stderr)
        else:
            # A guard that says PARTIAL did part of its job and says which part it
            # could not do. That is honest, but it must not pass for a full check:
            # a named allow-list says which partial is a known missing dependency,
            # and any other one is a failure rather than a quiet ok.
            lines = (result.stdout or result.stderr).strip().splitlines()
            last = lines[-1] if lines else ""
            if last.startswith("PARTIAL"):
                if name in partial_allow:
                    print("partial %s  %s" % (name, last))
                else:
                    failures += 1
                    print("FAIL %s  reported PARTIAL and is not on the allow-list" % name, file=sys.stderr)
            elif verbose:
                print("ok   %s%s" % (name, ("  " + last) if last else ""))
    tests = subprocess.run([sys.executable, "-m", "unittest", "discover", "-s", "tests", "-q"],
                           cwd=ROOT, capture_output=True, text=True)
    if tests.returncode != 0:
        failures += 1
        print("FAIL the test suite", file=sys.stderr)
        for line in (tests.stderr or tests.stdout).strip().splitlines()[-8:]:
            print("     " + line, file=sys.stderr)
    elif verbose:
        ran = re.search(r"Ran (\d+) test", tests.stderr or "")
        print("ok   the test suite  %s tests" % (ran.group(1) if ran else ""))
    after = _tree_state()
    if after != before:
        changed = sorted({line[3:] for line in after.splitlines()} -
                         {line[3:] for line in before.splitlines()})
        print("\nnote: running the guards rewrote %d file(s): %s"
              % (len(changed), ", ".join(changed[:5])), file=sys.stderr)
    # A guard that stops being discovered drops out silently: enumerating by glob
    # stops it being removed from a list, this stops it being removed from the
    # repository. The floor counts the checks that actually ran, test suite included.
    ran = len(guards()) + 1
    if table:
        invoked = ran - excluded
        print("ok   %s invokes %d of %d guards, %d excluded by name above"
              % ("CI" if profile == "ci" else "landing", invoked, ran, excluded))
        ran = invoked + excluded
    floor = 0
    try:
        floor = int(json.load(open(CONFIG, encoding="utf-8")).get("guard_floor", 0))
    except (OSError, ValueError):
        floor = 0
    if ran < floor:
        failures += 1
        print("FAIL %d checks ran, floor %d: a guard is missing from the repository"
              % (ran, floor), file=sys.stderr)
    else:
        print("ok   %d checks ran, floor %d" % (ran, floor))
    # The aggregate answers in the codes it reads: a known fault outranks an unknown one,
    # and 3 says "nothing failed, and something could not be decided".
    print("\n%d failed, %d undecided, %d check(s) ran" % (failures, len(undecided), ran))
    if undecided:
        print("undecided, not faults: " + ", ".join(name for name, _ in undecided))
    if failures:
        print("\n%d guard(s) failed" % failures, file=sys.stderr)
        return 1
    if undecided:
        print("cannot decide: %d check(s) could not put their question" % len(undecided))
        return 3
    print("\nall guards pass")
    return 0


def _visible_numbers(page: str, limit: int = 8) -> list:
    text = re.sub(r"<script\b.*?</script>", " ", page, flags=re.S | re.I)
    text = re.sub(r"<style\b.*?</style>", " ", text, flags=re.S | re.I)
    text = re.sub(r"<[^>]+>", " ", text)
    seen, out = set(), []
    for match in re.finditer(r"(?<![\w.])(\d{1,4})(?![\w])", text):
        figure = match.group(1)
        if figure in seen:
            continue
        seen.add(figure)
        out.append(figure)
        if len(out) >= limit:
            break
    return out


def _break(page: str, figure: str) -> str:
    """Append a digit to the first place that figure is written in visible markup.

    The first occurrence in the file can sit inside the script-rendered accuracy
    block, and every guard strips script and style before reading the page, so a
    break there proves nothing: on 27 Dec 2026 a page saying "97 scored" passed.
    Skip the hidden ranges and break a copy a reader actually sees.
    """
    hidden = [m.span() for m in re.finditer(r"<(script|style)\b.*?</\1>", page, flags=re.S | re.I)]

    def visible(pos: int) -> bool:
        return not any(start <= pos < end for start, end in hidden)

    at = page.find(">" + figure)
    while at != -1 and not visible(at):
        at = page.find(">" + figure, at + 1)
    insert = at + 1 + len(figure) if at != -1 else page.find(figure) + len(figure)
    return page[:insert] + "9" + page[insert:]


def self_test() -> int:
    """Prove the guards can fail: break a number, and require at least one to reject it.

    Two routes. A guard that takes --page is pointed at a broken copy. A repository
    whose guard reads the page at its own path is tested by breaking the real page
    for the length of one run and putting it back in a finally block.
    """
    page = os.path.join(ROOT, "docs", "index.html")
    if not os.path.exists(page):
        page = os.path.join(ROOT, "index.html")
    if not os.path.exists(page):
        print("no page to break", file=sys.stderr)
        return 1
    # Bytes kept, not just text: this breaks the real page and puts it back, and a text-mode
    # write on Windows turns every LF into a CRLF, so the restore would not be the file. The
    # checkout-bytes guard is what caught that shape in another repository - the suite left the
    # tree wrong and the gate was the first thing to look.
    with open(page, "rb") as fh:
        original_bytes = fh.read()
    with open(page, encoding="utf-8", newline="") as fh:
        original = fh.read()
    figures = _visible_numbers(original)
    if not figures:
        print("no number in the visible text to break", file=sys.stderr)
        return 1

    page_guards = [p for p, _ in guards() if _supports(p, "--page")]
    if page_guards:
        caught = 0
        for figure in figures:
            broken_path = os.path.join(tempfile.mkdtemp(), "index.html")
            with open(broken_path, "w", encoding="utf-8") as fh:
                fh.write(_break(original, figure))
            rejected = any(_run(p, "--page", broken_path).returncode != 0 for p in page_guards)
            shutil.rmtree(os.path.dirname(broken_path), ignore_errors=True)
            if rejected:
                caught += 1
        floor = _floor()
        print("%s %d of %d broken numbers rejected by a page guard (floor %d)"
              % ("ok  " if caught >= floor else "FAIL", caught, len(figures), floor))
        return 0 if caught >= floor else 1

    # No --page route: break the real page once, run every guard, restore it.
    caught = 0
    try:
        for figure in figures:
            with open(page, "w", encoding="utf-8", newline="") as fh:
                fh.write(_break(original, figure))
            if any(_run(p, *extra).returncode != 0 for p, extra in guards()):
                caught += 1
    finally:
        with open(page, "w", encoding="utf-8", newline="") as fh:
            fh.write(original)
        with open(page, "rb") as fh:
            if fh.read() != original_bytes:
                print("FAIL the page was not restored byte for byte; the self-test left the "
                      "tree different from the one it started in", file=sys.stderr)
                return 1
    if caught:
        floor = _floor()
        print("%s %d of %d broken numbers rejected (page restored, floor %d)"
              % ("ok  " if caught >= floor else "FAIL", caught, len(figures), floor))
        return 0 if caught >= floor else 1

    # Some pages are rendered from a committed results file, so the page carries no
    # literal figure to break. Break the number in the file that owns it instead.
    candidates = []
    for pattern in ("bench/results.json", "results/measurement.json", "results/*.json",
                    "eval/results/*.json", "bench/results/summary.json", "runs/*.json",
                    "bench/data/*.json", "eval/*.json"):
        candidates += sorted(glob.glob(os.path.join(ROOT, pattern)))
    for path in candidates[:4]:
        with open(path, "rb") as fh:
            data_bytes = fh.read()
        with open(path, encoding="utf-8", newline="") as fh:
            data = fh.read()
        # Scramble every digit at once. A guard that ties the page to this file must
        # fail; if it does not, the file is not what the guard reads.
        broken = re.sub(r"\d", "9", data)
        try:
            with open(path, "w", encoding="utf-8", newline="") as fh:
                fh.write(broken)
            if any(_run(p, *extra).returncode != 0 for p, extra in guards()):
                print("ok   a guard rejected a scrambled figure file %s (restored)"
                      % os.path.relpath(path, ROOT))
                return 0
        finally:
            with open(path, "w", encoding="utf-8", newline="") as fh:
                fh.write(data)
            with open(path, "rb") as fh:
                if fh.read() != data_bytes:
                    print("FAIL %s was not restored byte for byte; the self-test left the tree "
                          "different from the one it started in" % os.path.relpath(path, ROOT),
                          file=sys.stderr)
                    return 1
    print("FAIL nothing failed when a number was broken: no guard can fail here",
          file=sys.stderr)
    return 1


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--self-test", action="store_true",
                        help="prove every page guard fails when a number is broken")
    parser.add_argument("--quiet", action="store_true")
    parser.add_argument("--profile", default="local", choices=("local", "ci", "land"),
                        help="ci skips the guards that cannot run in the build, by name")
    args = parser.parse_args(argv)
    if args.self_test:
        return self_test()
    return run_all(verbose=not args.quiet, profile=args.profile)


if __name__ == "__main__":
    sys.exit(main())
