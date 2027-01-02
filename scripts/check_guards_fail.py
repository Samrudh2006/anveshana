#!/usr/bin/env python3
"""Prove each guard can fail, by planting the fault it is meant to catch.

A guard that has only ever printed "ok" has never executed the code that prints
FAIL and exits non-zero. A fleet sweep of this repository found most of its guards
had never been made to fail - the same shape as a test that asserts nothing: the
suite is green because nothing was ever broken under it.

For every guard with a case below this copies the repository to a temporary
directory once, checks the guard passes there untouched, plants one fault, and
requires the guard to reject it. The mutation is required to change the bytes - a
case whose edit landed nowhere fails instead of passing on a clean tree. The .git
directory comes with the copy, because several guards read history or the index
rather than the working tree; a mutation for one of those commits or stages inside
the copy.

    python3 scripts/check_guards_fail.py             # run every case
    python3 scripts/check_guards_fail.py --ratchet   # print the count and stop
    python3 scripts/check_guards_fail.py --only name # one guard, for debugging its case

A guard with no case is listed by name at the end: that list is the ratchet, and
adding a guard without adding its case makes the list longer. The floor line is
printed on every run, so the gap cannot quietly stop being mentioned.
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
PLANT = "planted case, not a real commit"


def _changed(work: str, path: str, before: bytes) -> bool:
    return open(os.path.join(work, path), "rb").read() != before


def append(path: str, text: str):
    def mutate(work: str) -> bool:
        target = os.path.join(work, path)
        before = open(target, "rb").read()
        with open(target, "ab") as fh:
            fh.write(text.encode())
        return _changed(work, path, before)
    return mutate


def replace(path: str, old: str, new: str):
    def mutate(work: str) -> bool:
        target = os.path.join(work, path)
        before = open(target, "rb").read()
        body = before.decode("utf-8")
        if old not in body:
            return False
        open(target, "w", encoding="utf-8").write(body.replace(old, new, 1))
        # The bytes are the proof, not the absence of the old string: a file that
        # states the same thing twice still changed when one of them did.
        return _changed(work, path, before)
    return mutate


def write(path: str, text: str):
    def mutate(work: str) -> bool:
        target = os.path.join(work, path)
        with open(target, "w", encoding="utf-8") as fh:
            fh.write(text)
        return os.path.getsize(target) == len(text.encode())
    return mutate


def git(work: str, *args: str) -> subprocess.CompletedProcess:
    return subprocess.run(["git", "-C", work] + list(args), capture_output=True, text=True)


def committed_replace(path: str, old: str, new: str):
    """Plant the fault and commit it, for a guard that reads a git ref and not the tree.

    scripts/check_svg_claims.py reads the SVG and figures.json at HEAD on purpose, so a
    stale checkout cannot answer for a published number. A mutation in the working tree
    is invisible to it; the fault has to reach the commit.
    """
    def mutate(work: str) -> bool:
        if not replace(path, old, new)(work):
            return False
        added = git(work, "add", "--", path)
        if added.returncode != 0:
            return False
        commit = git(work, "-c", "user.name=Planted Case", "-c", "user.email=planted@example.com",
                     "commit", "-q", "-m", PLANT, "--", path)
        if commit.returncode != 0:
            return False
        at_head = git(work, "show", "HEAD:%s" % path).stdout
        return new in at_head and old not in at_head
    return mutate


def staged_dotfile(path: str, text: str):
    """A dot-prefixed working file that git tracks, which is what the guard reads."""
    def mutate(work: str) -> bool:
        target = os.path.join(work, path)
        with open(target, "w", encoding="utf-8") as fh:
            fh.write(text)
        if git(work, "add", "-f", "--", path).returncode != 0:
            return False
        return path in git(work, "ls-files", "--", path).stdout
    return mutate


def strip_figure(figure: str):
    """Remove every statement of one published figure from the README.

    scripts/check_header_alt.py fails when the README does not state a figure the
    header draws. Editing one number in the alt text proves nothing - the README
    states it again in the table - so the whole value goes.
    """
    def mutate(work: str) -> bool:
        figures = json.load(open(os.path.join(work, "results", "figures.json"), encoding="utf-8"))
        value = next((f["value"] for f in figures["figures"] if f["name"] == figure), None)
        if not value:
            return False
        target = os.path.join(work, "README.md")
        body = open(target, encoding="utf-8").read()
        stripped = re.sub(r"\b%s\b" % re.escape(str(value)), "", body)
        if stripped == body:
            return False
        open(target, "w", encoding="utf-8").write(stripped)
        return re.search(r"\b%s\b" % re.escape(str(value)), stripped) is None
    return mutate


def same_size_edit():
    """The edit git's stat cache calls unmodified: same length, same mtime, same second.

    The file is chosen at run time from the tracked files this landing does NOT touch: a
    landing tree carries the change being landed, and git reports those files as modified
    however the copy is staged, so planting the trap in one of them proves nothing. Any
    other tracked file with a run of digits will do, which is why the choice is made here
    rather than named.

    scripts/check_worktree_matches_index.py exists for exactly this state, so the case also
    refreshes the index first (so git's recorded stat is this copy's stat) and refuses to
    pass if git reports the edit as modified anyway.
    """
    def mutate(work: str) -> bool:
        busy = set(git(work, "diff", "HEAD", "--name-only").stdout.split())
        # core.trustctime=false is what makes the trap real: git's stat comparison then stops
        # looking at the ctime a write necessarily changes.
        git(work, "config", "core.trustctime", "false")
        git(work, "update-index", "-q", "--refresh")
        for rel in git(work, "ls-files").stdout.split():
            if rel in busy or rel.startswith("."):
                continue
            target = os.path.join(work, rel)
            try:
                body = open(target, "rb").read()
            except OSError:
                continue
            found = re.search(rb"(?<!\d)(\d{3})(?!\d)", body)
            if not found:
                continue
            old, new = found.group(1), b"999"
            if old == new:
                new = b"888"
            stat = os.stat(target)
            open(target, "wb").write(body.replace(old, new, 1))
            os.utime(target, ns=(stat.st_atime_ns, stat.st_mtime_ns))
            if not _changed(work, rel, body):
                return False
            return git(work, "status", "--porcelain", "--", rel).stdout.strip() == ""
        return False
    return mutate


def clean_tracked(work: str, executable: bool = True) -> str:
    """A tracked file this landing does not touch.

    The copy is a snapshot of a landing tree, so the files being landed are already staged;
    planting an unstaged edit in one of them changes nothing the guard can see. A file
    outside the diff is the only honest target for a staging case.
    """
    busy = set(git(work, "diff", "HEAD", "--name-only").stdout.split())
    for rel in git(work, "ls-files").stdout.split():
        if rel in busy or os.path.basename(rel).startswith("."):
            continue
        if not executable and os.access(os.path.join(work, rel), os.X_OK):
            continue  # already executable: a chmod would change nothing
        return rel
    return ""


def append_clean_file():
    """An unstaged edit to a tracked file outside this landing, which a commit would miss."""
    def mutate(work: str) -> bool:
        rel = clean_tracked(work)
        if not rel:
            return False
        target = os.path.join(work, rel)
        before = open(target, "rb").read()
        with open(target, "ab") as fh:
            fh.write(b"\n")
        return _changed(work, rel, before)
    return mutate


def ignore_file_mode():
    """Make a mode-only change real in a copy where git cannot record modes.

    This checkout is mounted so every file reads as executable while the index holds
    644, and core.fileMode is false, so check_staged.py's mode branch never runs. A CI
    checkout is the opposite: real 644 files, so flipping the setting alone changes
    nothing. The mutation does both - turns the setting back on and makes one tracked
    file executable - so the branch fires on either kind of tree.
    """
    def mutate(work: str) -> bool:
        rel = clean_tracked(work, executable=False)
        if not rel:
            return False
        target = os.path.join(work, rel)
        mode = os.stat(target).st_mode
        os.chmod(target, mode | 0o111)
        if not os.access(target, os.X_OK):
            return False
        if git(work, "config", "core.fileMode", "true").returncode != 0:
            return False
        return git(work, "config", "--get", "core.fileMode").stdout.strip() == "true"
    return mutate


def bad_tag():
    """An annotated tag carries its own tagger identity, which the commit check never read."""
    def mutate(work: str) -> bool:
        made = git(work, "-c", "user.name=Instinct Agent", "-c", "user.email=agent@instinct.com",
                   "tag", "-a", "planted-bad", "-m", "planted case")
        if made.returncode != 0:
            return False
        shown = git(work, "for-each-ref", "--format=%(taggername)", "refs/tags/planted-bad").stdout
        return "Instinct Agent" in shown
    return mutate


def bad_identity_commit():
    """A commit that names an agent, which is the fault check_commit_identity.py reads for."""
    def mutate(work: str) -> bool:
        before = git(work, "rev-parse", "HEAD").stdout.strip()
        made = git(work, "-c", "user.name=Claude", "-c", "user.email=claude@anthropic.com",
                   "commit", "-q", "--allow-empty", "-m", PLANT)
        after = git(work, "rev-parse", "HEAD").stdout.strip()
        return made.returncode == 0 and after != before
    return mutate


def index_stale_blob(path: str = "README.md"):
    """Stage the empty blob for a file that has content: the fault this guard exists for.

    Returns True only when the index really now names a different blob for the path, read back
    from git rather than assumed.
    """
    def mutate(work: str) -> bool:
        empty = subprocess.run(["git", "-C", work, "hash-object", "-t", "blob", "--stdin"],
                               input=b"", capture_output=True, check=False)
        sha = empty.stdout.decode().strip()
        if not sha:
            return False
        staged = subprocess.run(["git", "-C", work, "update-index", "--cacheinfo",
                                 "100644,%s,%s" % (sha, path)],
                                capture_output=True, text=True)
        if staged.returncode != 0:
            return False
        now = git(work, "ls-files", "-s", "--", path).stdout.split()
        return bool(now) and now[1] == sha
    return mutate


# guard, extra arguments, the fault it must catch, the mutation, needs the network
#
# A number planted by a case is a value the records cannot hold - 777777777, not one more than
# the real figure. A +-1 mutation is decisive only while the source happens to lack that value:
# the moment a count grows into it the case becomes vacuous and still reads as coverage. No
# number is impossible on its face - 9999 was carried by another repository's results file today
# - so the sentinel is grepped for before any case runs and a hit fails the run.
CASES = [
    ("scripts/check_no_raw_hex.py", [], "a colour literal outside the palette",
     append("index.html", '\n<div style="color:#123456">x</div>\n'), False),
    ("scripts/check_type_scale.py", [], "a font size that is a number",
     append("system.css", "\n.planted{ font-size:13px }\n"), False),
    ("scripts/check_build.py", [], "a page changed after the build stamp",
     append("index.html", "\n"), False),
    ("scripts/check_page.py", [], "a figure on the page the records do not state",
     replace("index.html", "144 checks", "777777777 checks"), False),
    ("scripts/check_accuracy_counts.py", [], "an accuracy count that disagrees with the run",
     replace("ACCURACY.md", "59 of 144", "59 of 777777777"), False),
    ("scripts/render_figures.py", ["--check"], "a figure value that disagrees with its record",
     replace("results/figures.json", '"value": "144"', '"value": "777777777"'), False),
    ("scripts/render_landing_figures.py", ["--check"], "a drawing that disagrees with its record",
     append("art/check-matrix.svg", "<!-- planted -->\n"), False),
    ("scripts/check_svg_claims.py", ["--repo", "."], "a number drawn that no figure owns",
     committed_replace("art/check-matrix.svg", ">144<", ">777777777<"), False),
    ("scripts/check_use_now.py", [], "a Use now form that can post an empty subject",
     replace("index.html", '<input type="hidden" name="run" value="1">',
             '<input type="hidden" name="run" value="">'), False),
    ("scripts/check_assets.py", [], "a reference to a file that is not there",
     append("index.html", '\n<img src="art/planted-missing.png" alt="x">\n'), False),
    ("scripts/check_no_scratch_files.py", [], "a dot-prefixed working file git tracks",
     staged_dotfile(".planted-scratch.js", "// a working file\n"), False),
    ("scripts/check_no_agent_credit.py", [], "an agent named in a commit message file",
     append("README.md", "\nCo-authored-by: Claude <noreply@anthropic.com>\n"), False),
    ("scripts/check_ci_parity.py", [], "a workflow running a check the runner cannot run",
     append(".github/workflows/page-numbers.yml",
            "\n      - name: planted\n        run: python3 scripts/check_planted_missing.py\n"), False),
    ("scripts/check_header_alt.py", [], "a header figure the README does not state",
     strip_figure("Public endpoints queried"), False),
    ("scripts/check_asset_versions.py", [], "a changed asset with a stale ?v=",
     append("assets/app.js", "\n// planted\n"), False),
    ("scripts/check_cited_sources.py", [], "a cited result file the repository does not track",
     append("README.md", "\nA result file: measurements/planted-results.json\n"), False),
    ("scripts/check_commit_identity.py", [], "a commit made under an agent's name",
     bad_identity_commit(), False),
    ("scripts/check_deployed_assets.py", [], "a served asset that differs from the repository",
     append("assets/app.js", "\n// planted\n"), True),
    ("scripts/check_misp_export.py", [], "an exported event missing a required key",
     append("docs/interop/misp-events.jsonl",
            '{"Event":{"info":"planted event","distribution":0,"threat_level_id":1,'
            '"analysis":0,"Attribute":[{"type":"text","category":"Other","value":"x"}]}}\n'), False),
    ("scripts/check_readme_render.py", ["--offline"], "a README image that is not there",
     append("README.md", "\n![planted](docs/img/planted-missing.png)\n"), False),
    ("scripts/check_services.py", [], "a service that answers a name nobody owns as found",
     replace("tests/results/services-probe.json", '"verdict": "distinct"',
             '"verdict": "present-on-both"'), False),
    ("scripts/check_staged.py", ["--intends-all"],
     "a file the commit intends to change but that is not staged",
     append_clean_file(), False),
    ("scripts/check_staged.py", ["--intends-all"],
     "a mode change that is not staged",
     ignore_file_mode(), False),
    ("scripts/check_exit_codes.py", [], "a checker claiming argparse's code 2",
     # Written in two pieces: spelled whole, this line would itself be a checker claiming
     # argparse's code 2, and the guard would read the harness's own payload as a fault.
     append("scripts/check_assets.py", "\nsys.exit" + "(2)\n"), False),
    ("scripts/check_commit_identity.py", [], "an annotated tag made by an agent identity",
     bad_tag(), False),
    ("scripts/check_unverified_exit.py", [],
     "a branch that prints an honest word and returns 0",
     append("scripts/check_assets.py",
            '\n\ndef _planted():\n    print("unverified: planted")\n    return 0\n'), False),
    ("scripts/check_stagger_net.py", [], "a second timer that forces every reveal",
     append("system.js", "\nsetTimeout(function () { finishAll(true); }, 450);\n"), False),
    ("scripts/check_stagger_net.py", [], "a header that states a delay the code does not use",
     replace("system.js", "Hiding is opt-in: this script arms the page",
             "Hiding is opt-in: this script arms the page, and a 1.2 s safety timer runs"),
     False),
    ("scripts/check_stagger_net.py", [], "a delay written twice instead of once",
     replace("system.js", "}, NET_MS);", "}, 1200);"), False),
    ("scripts/check_suite_count.py", [], "a test silently dropped from a file",
     replace("tests/test_bytes_match.py", "def test_a_binary_is_compared_as_it_is",
             "def check_a_binary_is_compared_as_it_is"), False),
    ("scripts/check_suite_count.py", [], "a new test file the count does not know about",
     write("tests/test_planted.py",
           "import unittest\n\n\nclass Planted(unittest.TestCase):\n"
           "    def test_planted(self):\n        self.assertTrue(True)\n"), False),
    ("scripts/check_served_build.py", [], "a local page the live site is not serving",
     append("index.html", "\n"), True),
    ("scripts/check_checkout_bytes.py", [], "a checkout that lets git convert line endings",
     replace(".gitattributes", "* -text", "* text"), False),
    ("scripts/check_checkout_bytes.py", [], "a tracked text file carrying a CRLF",
     append("README.md", "\r\n"), False),
    ("scripts/check_worktree_matches_index.py", [],
     "a same-size edit git reports as clean that the blob does not hold",
     same_size_edit(), False),
    # The index holding a blob that is not the bytes on disk. The guard skipped exactly this path
    # until 2027-01-02, because git reports it as changed and the guard treated a reported path as
    # visible and therefore not its business: 527 tracked files counted on a clean tree, 526 with
    # the fault planted. Planted with hash-object and update-index, not `git add`: git add
    # consults the stat cache per path and skips the file it believes is unchanged.
    ("scripts/check_worktree_matches_index.py", [],
     "an index blob that is not the bytes on disk",
     index_stale_blob(), False),
]


def stage_a_real_change(work: str) -> bool:
    """One genuinely staged edit, so check_staged has an intended file to pass on.

    check_staged refuses a file identical to HEAD and its --intends-all refuses an
    empty list, so on a tree with nothing to commit its pass line is unreachable. That
    is the state a CI checkout is in: the first version of this case passed on a dirty
    landing tree and failed in CI for that reason. The setup stages one edit; the
    mutation then adds a second, unstaged file, which is the fault.
    """
    with open(os.path.join(work, "ACCURACY.md"), "a", encoding="utf-8") as fh:
        fh.write("\n")
    return git(work, "add", "--", "ACCURACY.md").returncode == 0


# A guard whose pass line needs a tree that is not pristine. Run before the clean check.
SETUPS = {
    "scripts/check_staged.py": stage_a_real_change,
}


def fresh_copy() -> str:
    work = tempfile.mkdtemp(prefix="guards-fail-")
    # .git comes too: several guards read history or the index, and without it they
    # fail on the copy for a reason that has nothing to do with the planted fault.
    # node_modules is the only thing left out; it is not what any guard reads.
    shutil.copytree(ROOT, work, dirs_exist_ok=True,
                    ignore=shutil.ignore_patterns("node_modules"))
    # The copy is a snapshot of the working tree, which at landing time is dirty: the
    # changes being committed are in the files and not yet in the index. Staging the
    # snapshot makes the copy a coherent repository, so the guards that compare the
    # index with HEAD and with the tree judge the planted fault and not the developer's
    # uncommitted work.
    git(work, "add", "-A")
    return work


def run(work: str, guard: str, extra: list) -> tuple:
    result = subprocess.run([sys.executable, guard] + extra, cwd=work,
                            capture_output=True, text=True)
    return result.returncode, result.stdout + result.stderr


def restore(work: str) -> None:
    for name in os.listdir(work):
        src = os.path.join(ROOT, name)
        dst = os.path.join(work, name)
        if name in ("node_modules",):
            continue
        if os.path.isdir(src):
            shutil.rmtree(dst, ignore_errors=True)
            shutil.copytree(src, dst, ignore=shutil.ignore_patterns("node_modules"))
        elif os.path.isfile(src):
            shutil.copy2(src, dst)
        elif os.path.exists(dst):
            os.remove(dst)
    git(work, "add", "-A")


def guards_here() -> list:
    return sorted(
        os.path.relpath(p, ROOT) for p in
        glob.glob(os.path.join(ROOT, "scripts", "check_*.py")) +
        glob.glob(os.path.join(ROOT, "scripts", "render_*.py"))
        if not p.endswith("check_all.py") and not p.endswith("check_guards_fail.py"))


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument("--ratchet", action="store_true", help="print the count and stop")
    ap.add_argument("--only", default="", help="one guard, for debugging a case")
    args = ap.parse_args(argv)

    guards = guards_here()
    covered = {case[0] for case in CASES}
    missing = [g for g in guards if g not in covered]
    print("guards: %d, with a failure case: %d, without: %d"
          % (len(guards), len(covered & set(guards)), len(missing)))
    if args.ratchet:
        for name in missing:
            print("  no case: " + name)
        return 0

    work = fresh_copy()
    # A sentinel is safe only after the source has been searched for it: a results file can
    # hold almost anything (9999 turned out to be carried by one in another repository today).
    # Printed before any case runs, and a hit is a failure rather than a quiet caveat.
    sentinel = "777777777"
    # The question is not whether the tree carries the sentinel - a CSS length or a byte count
    # can be anything - but whether the SOURCE a guard compares against carries it. These are
    # the files the guards read for a figure: the records, the page, the drawings, the export.
    compared = ["results/figures.json", "ACCURACY.md", "FACTS.md", "COMPARISON.md",
                "index.html", "app.html", "docs/interop/misp-events.jsonl"]
    # The drawings come from the claims registry rather than a glob: a globbed list shrinks
    # silently when a file is renamed, and the check would answer over fewer sources while
    # still saying "no". docs/svg-claims.json is the list of every SVG the guards read.
    try:
        claims = json.load(open(os.path.join(work, "docs", "svg-claims.json"), encoding="utf-8"))
        compared += sorted(k for k in claims if not k.startswith("_"))
    except (OSError, ValueError):
        compared += sorted(os.path.relpath(p, work) for p in
                           glob.glob(os.path.join(work, "art", "*.svg")))
    missing = [rel for rel in compared if not os.path.exists(os.path.join(work, rel))]
    read = [rel for rel in compared if rel not in missing]
    carried = [rel for rel in read
               if sentinel in open(os.path.join(work, rel), encoding="utf-8",
                                   errors="replace").read()]
    print("%s carried by the sources the guards compare against (%d of %d files read)? %s"
          % (sentinel, len(read), len(compared),
             ("yes: " + ", ".join(carried[:3])) if carried else "no"))
    if missing:
        # A list that shrinks is a check that narrows silently: a renamed file would drop out
        # of the comparison and the sentinel would still answer "no" over fewer sources.
        print("FAIL %d source(s) the guards are supposed to compare do not exist: %s"
              % (len(missing), ", ".join(missing[:5])))
        failures += 1
    failures, skipped = 0, 0
    if carried:
        print("FAIL the fail cases plant %s and the tree already carries it, so those cases "
              "could pass without the guard working; pick another sentinel" % sentinel)
        failures += 1
    try:
        for guard, extra, fault, mutate, needs_network in CASES:
            if args.only and args.only not in guard:
                continue
            setup = SETUPS.get(guard)
            if setup and not setup(work):
                print("FAIL %s the case's own setup did not apply" % guard)
                failures += 1
                restore(work)
                continue
            clean, out = run(work, guard, extra)
            if clean != 0 and needs_network and (clean == 3 or "unverified" in out
                                                 or "cannot decide" in out
                                                 or "differs from the repository" in out
                                                 or "differs from this checkout" in out):
                # The guard could not compare against the live site - a deploy race or no
                # network. The case cannot start, and saying so is not a fault.
                print("skip %s the live site did not answer, so the case cannot start" % guard)
                skipped += 1
                restore(work)
                continue
            if clean != 0:
                print("FAIL %s passes a clean tree with %d; the case cannot start\n%s"
                      % (guard, clean, out.strip()[:600]))
                failures += 1
                restore(work)
                continue
            if not mutate(work):
                print("FAIL %s the mutation changed nothing, so the case proves nothing" % guard)
                failures += 1
                restore(work)
                continue
            dirty, out = run(work, guard, extra)
            if dirty != 0:
                print("ok   %s rejects %s" % (guard, fault))
            elif needs_network and "unverified" in out:
                # Not a pass and not a fault: the site did not answer, so the guard had
                # nothing to compare. Counted apart and said out loud.
                print("skip %s needs the network and the site did not answer" % guard)
                skipped += 1
            else:
                print("FAIL %s did not reject: %s" % (guard, fault))
                failures += 1
            restore(work)
    finally:
        shutil.rmtree(work, ignore_errors=True)

    if missing:
        print("\n%d guard(s) have no failure case yet:" % len(missing))
        for name in missing:
            print("  " + name)
    if skipped:
        print("%d case(s) skipped for want of the network" % skipped)
    if failures:
        print("\n%d case(s) failed" % failures)
        return 1
    # Printed last, and on every run, so the runner's one-line summary of this guard is
    # the ratchet itself: the gap cannot go quiet by being mentioned only at the top.
    print("\nratchet: %d guards, %d with a failure case, %d without"
          % (len(guards), len(covered & set(guards)), len(missing)))
    if skipped:
        print("%d case(s) ran only as far as the network allowed" % skipped)
        return 0
    if not failures:
        print("every case planted its fault and the guard rejected it")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
