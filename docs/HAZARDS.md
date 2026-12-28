# Hazards this loop has actually hit

Every entry here cost a real commit, and every one is written the same way: what
happened, the commit that proves it, and the check that catches it now. A hazard
with no check is listed as open rather than described as handled.

Written on 2026-12-28 for the lanes working in parallel on the same repositories.

## 1. `git add` exits 0 and leaves the index stale

The worktree is correct and the commit is not. A lane staged `scripts/check_all.py`,
got exit 0, and committed the old `guard_floor` - a fresh clone read the old number
while the working tree read the new one. It was found only by checking a clone, and
fixed by amending and force-pushing (sakshi, `3160735` -> `53629cb`).

**The check:** after staging, read the blob that will be committed, not the exit
status: `git show :path/to/file` for the staged blob, `git show <sha>:path` after
the commit, hashed against the file on disk. Here, `scripts/check_worktree_matches_index.py`
compares worktree content to the index blob for every tracked file, which covers
the lying-stat-cache form (git reports clean, content differs); a plain unstaged
edit is out of its scope on purpose, because git already reports that one.

`667cc40` and `6d5745f` were checked this way file by file, 13 of 13 matching, with
the two deletions reading as empty blobs.

## 2. A working file reaches a public repository

`.paste5.js` and `.paste6.js` - a workflow YAML draft and the twelve lines that
pasted it into an editor - were committed by accident beside a real change in
`9b50d1d`, and nothing referenced them. Deleting them later does not remove them
from the history, which is why the pattern is what gets guarded.

**The check:** `scripts/check_no_scratch_files.py` fails when a tracked path's
basename starts with a dot, allowing only `.gitignore` and anything under
`.github/`. It failed on exactly those two files before they were removed, and its
`--self-test` proves it can fail (`667cc40`).

## 3. A count read from a sentence instead of from the data

The bulk summary counted "rate-limited" by matching `/rate limit|429/` against each
section's rendered text. It counted sections rather than checks, it named no
source, and a 403 was invisible to it: on the same five live subjects it reported
3 where the rows said 5, and the two it missed were both Hacker News 403s
(`b98043d`). Its sibling: a "could not be checked" clause that was dead code
because it read a field the rows did not carry, so the count was always zero
(`4d0b0cc`).

**The check:** the count comes from the rows, where the verdicts are.
`tests/reliability.mjs` holds it to fixtures, including one that only rewords the
same failure, and `tests/bulk.mjs` requires the count column and the names column
to agree row by row on a live run.

## 4. A failed lookup becomes a negative answer

Domain and email wrote `missing` for SPF and DMARC whenever no record was in the
answer set, including when the TXT lookup itself had failed - so a bad minute at a
resolver produced "No SPF record: anyone can send mail as this domain" as a high
severity finding. A failed DS query wrote `DS at parent: 0`, which is the exact
value the "zone is not signed" rule reads, and a Gravatar 429 wrote "no profile".
In the same file, the Gravatar rule looked for a section id of `gravatar` where the
module writes `email-gravatar`, so it never fired at all (`6d5745f`).

**The check:** `dns.answeredQuery()` - no transport error, and an rcode of NOERROR
or NXDOMAIN - decides whether a resolver answered, and the row says
`unknown: the TXT lookup did not answer (HTTP 500)` instead of claiming absence.
`tests/findings.mjs` requires four unknowns (SPF, DMARC, DS, Gravatar) to raise
nothing and a positive control to raise; `tests/dns-txt.mjs` holds `answeredQuery`
to NOERROR, NXDOMAIN, SERVFAIL, a transport error and no result at all.

## 5. A pipe swallows the exit status

`node tests/dns-txt.mjs | tail -5` reported success while the test was failing,
because the exit status of a pipeline is the last command's. The same shape hid a
red guard behind a bare `tail` on a check log, where buffering had pushed the FAIL
lines off the end of what was read.

**The check:** redirect both streams to a file and read `$?` first, or `set -o
pipefail`. Every guard result in this repository is read from a file by exit code,
never from the tail of a pipe.

## 6. A cache-buster that changes nothing

The version token on a script was "bumped" by assuming the next number, which was a
no-op, so a returning visitor kept running the old file against the new markup. The
deployed file was correct and the browser kept the cached one.

**The check:** `scripts/check_asset_versions.py` recomputes each token as the first
eight hex characters of the target file's SHA-256, and `--write` sets them. A
module a page imports by hand-written token gets the same treatment: `findings.js`
carries `?v=55683670` after `6d5745f`, because it changed and the page's `app.js`
imports it.

## 7. A check that reports a pass without running

`scripts/check_misp_export.py` printed "PyMISP is not installed; the MISP export
check did not run" and returned 0, so the suite counted a pass for a check that
had not looked at anything. That is entry 3's shape in the guard suite itself:
a status that is true about the run and false about the work.

**The check:** the half that needs no library now runs. Without PyMISP the script
validates the exported events' required keys and attributes and compares the
committed `docs/interop/misp-summary.json` against a recount of the file, then
prints a line beginning `PARTIAL` that says which half it could not do. `check_all`
prints that line as `partial` and only accepts it from a guard named in
`partial_allow` in `scripts/check_all.json`; any other PARTIAL fails the run, and
the floor still counts the check so a guard cannot be dropped.

Both paths were run: with PyMISP installed, 5 events and 26 attributes round-tripped
through `MISPEvent` with every (type, category) pair accepted against MISP's own
matrix, and the committed summary matched; without it, the structural half passes
and says what it did not verify. Two mutations prove the guard can fail: a summary
claiming 6 events against a file holding 5 fails, and a PARTIAL from a guard not on
the allow-list fails the suite.

## What is still not covered

The PyMISP round trip is unverified on any machine without the library, and the
run says so on its own line rather than in a footnote. The MISP export has never
been imported into a live MISP instance; that needs a server, and nothing here
claims it.
