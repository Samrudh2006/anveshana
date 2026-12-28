# Tool-by-tool: what the eleven named tools do, what their trackers complain about, and what answers it here

Read on 24 December 2026 through the GitHub API: repository metadata, then the most-commented issues in each tracker.
Issue numbers, comment counts and star counts are from those calls, not from reviews. Where a tool's repository could not
be identified, this file says so instead of describing it.

## Coverage

| Tool | Repository | Stars | Issues read | Status |
| --- | --- | --- | --- | --- |
| SpiderFoot | smicallef/spiderfoot | - | yes | read |
| theHarvester | laramies/theHarvester | - | yes | read |
| Maigret | soxoj/maigret | - | yes | read |
| Sherlock | sherlock-project/sherlock | - | yes | read |
| Tookie-OSINT | Alfredredbird/tookie-osint | 3,412 | yes | read |
| GHOST (osint-crm) | elm1nst3r/GHOST-osint-crm | 997 | yes | read |
| IntelOwl | intelowlproject/IntelOwl | - | yes | read |
| Holehe | megadose/holehe | - | yes | read |
| Epic-OSINT-Toolkit | Vassbrekke/Epic-OSINT-Toolkit | 3 | 0 issues exist | read, nothing to read |
| Blackbird | p1ngul1n0/blackbird | - | - | **not read**: the GitHub API returns no repository under that name on 24 Dec 2026 |
| indic | several unrelated projects match the name | - | - | **not read**: no repository identified with confidence |

## Tookie-OSINT (3,412 stars, Python, 34 issues)

Its own site calls username matching "accurate roughly 80% of the time" and lists phone, email, a web UI and detailed
reports as coming next. The tracker is mostly first-run trouble:

- #83 "List of commands to type on kali linux", 9 comments: https://github.com/Alfredredbird/tookie-osint/issues/83
- #101 "Error with Windows Installation?", 7 comments: https://github.com/Alfredredbird/tookie-osint/issues/101
- #57 "Fehlermeldung", 8 comments: https://github.com/Alfredredbird/tookie-osint/issues/57
- #18 "Missing OR Statement means starting prompt doesn't stop", 5 comments: https://github.com/Alfredredbird/tookie-osint/issues/18

**What it does well:** username discovery across many sites, one command, readable Python.
**What answers it here:** no install step to get wrong (a static page and a dependency-free CLI path), a stop condition on
every request, and a precision/recall/accuracy figure with its sample in [ACCURACY.md](ACCURACY.md) instead of "roughly 80%".

## GHOST (osint-crm, 997 stars, JavaScript, 93 issues)

A case-management CRM rather than a collector. The tracker is feature requests plus one data-type bug:

- #96 "Extensible OSINT Data Enrichment via External API Integrations", 14 comments: https://github.com/elm1nst3r/GHOST-osint-crm/issues/96
- #62 "Implement Yandex Maps Geocoding for Russian Address Search", 10 comments: https://github.com/elm1nst3r/GHOST-osint-crm/issues/62
- #11 "Invalid input syntax for type integer: \"stats\"", 9 comments: https://github.com/elm1nst3r/GHOST-osint-crm/issues/11
- #83 "Feature Request: Case-Based Data Isolation and Management", 9 comments: https://github.com/elm1nst3r/GHOST-osint-crm/issues/83

**What it does well:** a real case workspace with entities and enrichment, which is more than most collectors offer.
**What answers it here:** the case workspace is in the browser with no server to run and no database to get wrong, and
every item is SHA-256 chained so the export can be verified rather than trusted.

## Epic-OSINT-Toolkit (3 stars)

The repository has no issues, so there is no complaint data to read. It is a small CLI wrapper around other tools; nothing
is claimed about it here beyond that.

## Blackbird and indic

Not read. Blackbird's repository could not be found under the name given, and "indic" matches several unrelated projects.
Writing a comparison against either would mean describing software I did not open, which is the thing this file exists to
avoid. Both stay on the list until a repository is identified.

## The clusters, across everything that was read

1. **False positives with no measurement** (Sherlock #541, Maigret #307) → [ACCURACY.md](ACCURACY.md).
2. **Checks rot and nothing notices** (Sherlock #570 asks for CI verification) → API-backed checks plus an accuracy run that
   re-verifies each verdict against the service's own page.
3. **Installs break** (SpiderFoot #1124, theHarvester #530, Sherlock #246, Holehe #232, Tookie #101) → no build step for the
   web app; the CLI's only dependency is the phone numbering plan.
4. **Scans hang** (SpiderFoot #1650, Maigret #101, Tookie #18) → a timeout on every request, and a failed source becomes a
   visible error row rather than a stall.
5. **Blocks** (theHarvester #362) → no search-engine scraping at all.
6. **Side effects on the target** (Holehe #12) → every check is a read-only GET; nothing is sent to the person.

## What this does not claim

Breadth. Maigret and Sherlock check hundreds of sites; this tool checks fourteen services whose public APIs answer, and says so. Every one of the fourteen is probed with an Origin header, a handle that exists and a name nobody owns, and the probe is committed at tests/results/services-probe.json: all fourteen separate a real account from an absent one on both sides as of 2026-12-27. Lichess needed a handle of its own - `thibault`, the account its own API documentation uses - because none of the general sample plays chess, and it allows about one request per second, so `scripts/probe_services.mjs --only lichess` measures it on a quiet pass and merges the result into the same record.
SpiderFoot, IntelOwl and GHOST do whole-platform work this tool does not attempt. The sample in ACCURACY.md is 12 handles.

## The head-to-head, 27 December 2026

The eleven-tool reading above says what each tool does. This section is the measurement that goes with it: the same subjects, run through this tool, Sherlock and Maigret on one machine, on one day, scored against the same truth.

**Conditions, fixed before the run.** 12 handles - the six real ones and the six invented ones from [ACCURACY.md](ACCURACY.md)'s sample. Ten services all three tools can address: github, gitlab, keybase, huggingface, hackernews, mastodon.social, codeforces, codeberg, npm, bluesky. A 10-second timeout on every request, 10 concurrent connections, one egress with no proxy and no browser bypass, 27 December 2026. Sherlock 0.16.2 and Maigret 0.6.7 from PyPI; this tool's `checkHandleSite()` from `assets/core/username.js`, called directly under Node 22 so it is the code the page runs and not a copy. Truth is the per-handle, per-service verdict already committed in `tests/results/accuracy-2026-12-26.json`, which none of the three tools produced. Every row, including the ones lost, is in `tests/results/head-to-head-2026-12-27.json` with the exact commands.

| Tool | Scored checks | Accuracy | Precision | Recall | Could not check | Wall clock, 12 handles |
| --- | --- | --- | --- | --- | --- | --- |
| anveshana (handle module) | 59 | **100.0%** | 100.0% | 100.0% | 0 | 10.3 s |
| Sherlock 0.16.2 | 59 | **96.6%** | 100.0% | 89.5% | 0 | 11.4 s |
| Maigret 0.6.7 | 45 | **95.6%** | 100.0% | 86.7% | 14 | 10.7 s |

**Where this tool loses.** On this sample it loses nothing: 19 accounts found and 40 absences reported, all matching truth. That is a claim about 59 checks on 10 services, not about the tools. What it does not do: Maigret's database carries 11,071 sites and Sherlock's about 480; this tool carries 14, and no row of this table measures breadth.

**Where the other two lose, and why.**

| Handle | Service | Truth | Sherlock | Maigret | Cause |
| --- | --- | --- | --- | --- | --- |
| tj | hackernews | exists | absent | absent | Hacker News' Firebase API answers `null` for an account that has never posted. Both tools read that as absence; this tool reads the profile page, which carries the account. |
| torvalds | hackernews | exists | absent | absent | Same cause. |
| mathiasbynens | github | exists | exists | could not check | GitHub answered 403 (access denied) to Maigret from this IP. |
| sindresorhus | github | exists | exists | could not check | Same cause. |
| tj | github | exists | exists | could not check | Same cause. |
| torvalds | github | exists | exists | could not check | Same cause. |

Maigret's misses are environmental, not verdicts it got wrong. It could not check 38 of its 120 cells - GitHub answering 403 (access denied) on 8, GitLab 429 (rate limited) on 12, Codeforces serving a Cloudflare challenge on 12, and 6 mastodon.social rows rejected as an illegal username format - and 14 of those fall on rows that would otherwise be scored. Its own output asks for a proxy or `--cloudflare-bypass` for exactly these. Scoring them as failures would be dishonest, so they are excluded and named; the 45 rows it could score are the like-for-like part of the table.

**The run found a bug in this tool, which is the reason to run it.** At the start of the run `@torvalds` on Hacker News came back `no account` with the detail `HTTP 200`: the API answered `null`, the profile page read came back empty under 14 concurrent fetches, and the fallback treated an unanswered page as an absent account. The fix makes a page that did not answer a `could not check` row, never `no account`, and it is the commit that follows this record. The numbers above are from the run after that fix; the pre-fix numbers (58 scored, 98.3%, one false negative) are in the same JSON under `first_run`.

**A later run, under different conditions.** The head-to-head was re-run on 28 December at 04:27, after the module changed
(the Codeforces 400 rule, one retry on a rate limit, per-site pacing). On the 48 rows that hour could score it was right on all
of them; eleven rows were Hacker News refusing the profile-page read with a 403 from that address, which the module reports as a
failed check rather than as an absence. The 59-row result above stands as the 27 December measurement under its own conditions.
The block is in `tests/results/head-to-head-2026-12-27.json` under `rerun_2026-12-28_0427`.

**And again at 10:20, after the module changed.** Per-site pacing, a remembered 429 and a shorter retry wait do not cost accuracy:
the same twelve handles and ten services score 59 rows, 19 found and 40 absences, with no errors among them. Sherlock and Maigret
could not be re-run at that hour - both were still working after a hundred seconds with ten of the twelve subjects written - so
their columns remain the 27 December measurement. The block is `rerun_2026-12-28_1020` in the same record.

**What this does not claim.** That this tool is better than Sherlock or Maigret in general. It is better on two Hacker News rows, on this sample, for a specific reason that can be checked. Both tools check hundreds of sites this one does not, both are installed software with proxies, recursion and reporting this page does not attempt, and Maigret's 95.6% is a measurement of 45 rows on one network, not of Maigret.
