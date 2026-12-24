# Where the existing tools hurt, read from their own trackers

Read on 24 December 2026 through the GitHub issues API, most-commented first. The issue numbers, comment counts and
titles below are from those trackers, not from reviews or blog posts. This file is the spec: each cluster is something
Anveshana is built to answer, and each answer says how it is checked.

## 1. False positives, with no measurement to argue with

- **Sherlock** #541, "False positives", 31 comments, 8 reactions: https://github.com/sherlock-project/sherlock/issues/541
- **Sherlock** #570, "Add a CI verification", 22 comments: https://github.com/sherlock-project/sherlock/issues/570
- **Maigret** #307, "False negative for TikTok", 14 comments: https://github.com/soxoj/maigret/issues/307

The pattern is the same in both projects: a handle check says yes or no, nobody can say how often it is right, and the
tracker fills with single examples.

**What we do instead:** [ACCURACY.md](ACCURACY.md) publishes precision, recall and accuracy with the sample, the method and
every mismatch, and `tests/accuracy.mjs` recomputes it. Precision is 100% on the current sample, because a false positive is
the expensive error: it points an investigator at a stranger.

## 2. Site checks rot, and nothing notices

- **Sherlock** #570 asks for CI verification of the site list.
- **Maigret** #101, "Stuck on last two websites", 18 comments: https://github.com/soxoj/maigret/issues/101

**What we do instead:** we do not scrape sites whose markup changes. Every handle check is a documented public API that
returns structured data, and the accuracy run re-verifies each verdict against the service's own profile page. A service that
changes its API shows up as an error row, not as a wrong answer.

## 3. Installs and dependencies break

- **SpiderFoot** #1124, `ImportError: cannot import name 'gcd'`, 17 comments: https://github.com/smicallef/spiderfoot/issues/1124
- **SpiderFoot** #1768, "no data found; multiple error messages. Installation problem?", 16 comments: https://github.com/smicallef/spiderfoot/issues/1768
- **theHarvester** #530, "fails with multiple errors in Kali 2020.3", 21 comments: https://github.com/laramies/theHarvester/issues/530
- **Sherlock** #246 and #462, `ModuleNotFoundError`, 25 and 23 comments: https://github.com/sherlock-project/sherlock/issues/246
- **Holehe** #232, "docker method does not work", 14 comments: https://github.com/megadose/holehe/issues/232

**What we do instead:** the web app has no build step and no dependencies. Open the URL, or serve the directory. The two
vendored libraries are checked in. The CLI is plain Node with no packages to install.

## 4. Scans hang, freeze or never finish

- **SpiderFoot** #1650, "freezes after about an hour, no error", 21 comments: https://github.com/smicallef/spiderfoot/issues/1650
- **Maigret** #2688, "Cannot connect to host [Could not contact DNS servers]", 12 comments: https://github.com/soxoj/maigret/issues/2688

**What we do instead:** every request has a timeout, and a source that fails becomes a visible error row with the URL and the
reason. Nothing waits forever, and a partial result is still a result.

## 5. Being blocked, and what that costs

- **theHarvester** #362, "Google is blocking your ip and the workaround", 26 comments: https://github.com/laramies/theHarvester/issues/362

**What we do instead:** no scraping of search engines or of any service whose terms forbid it. Every source here is a public
endpoint that expects programmatic use. The cost is breadth, and the README says so instead of hiding it.

## 6. Side effects on the person being investigated

- **Holehe** #12, "Does any check make email be sent to target mailbox?", 40 comments: https://github.com/megadose/holehe/issues/12

That question exists because account-existence checks on consumer sites work by triggering a password reset or a signup probe,
which touches the target's inbox.

**What we do instead:** every Anveshana check is a read-only GET against a public API. No account is created, no reset is
requested, nothing is sent to the person being looked up. That is checkable in the source: the modules contain no write
requests to any service.

## What this does not claim

- Breadth. Maigret and Sherlock check hundreds of sites; we check ten services with real APIs, and say so.
- That these projects are bad. SpiderFoot and IntelOwl do whole-platform work this tool does not attempt.
- That our sample is large. It is 12 handles and 10 services, stated next to the number, and it will grow.

## Not read yet

Tookie-OSINT, Epic-OSINT-Toolkit, ghost-osint and indic have no tracker data in this file. Their repositories were not read
at source, so nothing is claimed about them here.
