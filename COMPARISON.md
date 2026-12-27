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
