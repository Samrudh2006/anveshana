# Accuracy

The username module's own accuracy, measured on 2026-12-24. Sample, method and raw data are below, so the number can be
checked or re-run rather than believed.

## The number

| Measure | Value | What it means |
| --- | --- | --- |
| Accuracy | **95.0%** | correct verdicts over scored checks |
| Precision | **100.0%** | of the accounts the tool reported, how many the profile page confirmed |
| Recall | **82.4%** | of the accounts that exist, how many the tool found |
| False positive rate | **0.0%** | accounts reported that do not exist |
| Scored checks | 60 of 120 | the rest were unverifiable or the service errored |

## Sample

- 12 handles: 6 real accounts (`torvalds`, `sindresorhus`, `gaearon`, `tj`, `mathiasbynens`,
  `kentcdodds`) and 6 invented ones (`anveshana-probe-7f3k9` and similar, chosen so no service could hold them).
- 10 services, 120 checks in total.
- Date: 2026-12-24. Every check ran live.

## Method

Two independent paths answer the same question, and they are compared:

1. **The tool's answer** comes from each service's public API, exactly as the web app calls it.
2. **Ground truth** comes from a different place: the service's own public profile page, fetched separately with a browser
   user agent and classified by written rules (a 404, or a rendered "not found"/"no such user" marker, means the account does
   not exist; a 200 without such a marker means it does).

A check is scored only when the page verdict is unambiguous. 55 checks were excluded because the page
cannot settle the question: GitLab and Bluesky both render a profile shell with a 200 for any handle, and Stack Overflow's
profile page is a search page. 5 checks errored at the service (rate limits, transient failures) and are
excluded too. Excluding them is the honest choice: scoring against a rule that is known to be wrong would inflate the number.

## Per service

| Service | True positive | False positive | False negative | True negative | Correct |
| --- | --- | --- | --- | --- | --- |
| devto | 0 | 0 | 1 | 11 | 11/12 |
| github | 6 | 0 | 0 | 6 | 12/12 |
| hackernews | 1 | 0 | 2 | 9 | 10/12 |
| huggingface | 3 | 0 | 0 | 9 | 12/12 |
| keybase | 4 | 0 | 0 | 8 | 12/12 |

GitHub and Hugging Face were perfect on this sample. Keybase and DEV.to produced no false positives. The three misses:

- `torvalds` on hackernews: the tool said absent, the profile page says exists.
- `tj` on hackernews: the tool said absent, the profile page says exists.
- `kentcdodds` on devto: the tool said absent, the profile page says exists.

The two Hacker News misses are the API returning no record for a handle whose profile page exists. The DEV.to miss is the
exact-match rule: `by_username` answers with a near match, so the tool now refuses a handle that does not match exactly, and
that trade removed 3 false positives at the cost of one false negative.

## Why precision is the number that matters here

A false positive sends an investigator to a stranger's profile and invites a wrong attribution. A false negative costs a
minute and a manual check, and the app links out to every service it could not check. So the module is built to prefer
"no account" over a guess, and this measurement is the check on that.

## Reproduce

```bash
npm install
node tests/accuracy.mjs
```

It prints the summary, the per-service table, every mismatch, and writes `/tmp/anveshana-accuracy.json` with all 120
rows so each one can be re-examined.

## What is not measured yet

The comparison against the named open-source equivalents (SpiderFoot, theHarvester, Maigret, Sherlock, Tookie-OSINT,
Holehe, Blackbird, Epic-OSINT-Toolkit, IntelOwl, ghost-osint, indic) is not in this file. Their issue trackers have to be
read at source before anything is written about what their users complain about, and that has not been done. Until it is,
this file claims only what was measured above.
