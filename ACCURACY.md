# Accuracy

The username module's own accuracy, measured on 2026-12-25 and re-run on 2026-12-26, which reproduced every count below. The run's 144 rows are committed at `tests/results/accuracy-2026-12-26.json`, so each number here is recomputed from a record rather than retyped. Sample, method and raw data are below, so the number can be
checked or re-run rather than believed.

## What a verdict means

**Exists** means the service's own API returned a record for the handle. That is
what the tool checks, and it is the definition every number here rests on. It is
not a claim that the profile page loads: mastodon.social returns a record for
`torvalds` and a 410 for `mastodon.social/@torvalds`, and the two are reported as a
disagreement rather than resolved into one answer, because the disagreement is the
finding.

## The number

| Measure | Value | What it means |
| --- | --- | --- |
| Accuracy | **100.0%** | correct verdicts over scored checks |
| Precision | **100.0%** | of the accounts the tool reported, how many the profile page confirmed |
| Recall | **100.0%** | of the accounts that exist, how many the tool found |
| False positive rate | **0.0%** | accounts reported that do not exist |
| Scored checks | 59 of 144 | the rest were unverifiable or the service errored |
| True positives / true negatives | 19 / 40 | accounts the tool found that exist, and absences it reported that are absent |
| Unverifiable | 74 | the profile page could not settle the question either way |

## What has been settled since

The run above left 74 checks unscored because the profile page cannot settle them.
Twenty-four of those are settled now, each against a route the module does not take,
and all twenty-four agree with what the tool reported.

- **Bluesky, 12 checks.** The module resolves a handle through identity; this asks
  the public AppView for the profile record, which answers 200 with a DID or 400
  "Profile not found". Two accounts found, ten absences, no disagreement.
- **dev.to, 12 checks.** The module asks the API; this asks for the profile page,
  which answers 200 with the account's name or 404. Four accounts found, eight
  absences, no disagreement.

That takes the scorable set from 59 to 83 of 144. `tests/results/oracles-2026-12-30.json`
holds both, with the command for each, and each oracle has its own file beside it.

One check on mastodon is a fourth case, and it is the one worth reading. The API
returns a record for `torvalds` - id, username, `discoverable: false` - and the
public page answers 410, "The page you were looking for doesn't exist here anymore".
The run left it unscored because a 410 is neither a profile nor a 404 and cannot
settle the question. That is why the per-service chart shows mastodon at 11 of 12:
not a miss, and not a tool error, but a service whose API and page disagree about
whether an account is there. The module follows the API, so it can report an account
a reader cannot open. `tests/results/mastodon-disagreement-2026-12-30.json` holds
both answers and the two commands.

The twelve codeforces checks are a third case, and not the same one: eleven errors
and one unverifiable, all from one address. They answer today. Twelve requests at two
seconds apart, over 27 seconds, returned one account and eleven absences with no
challenge, and the profile page returns a Cloudflare challenge for every handle, so
the API is the only working route and it is the route the module takes. They stay
unscorable for that reason, and the record in
`tests/results/codeforces-recheck-2026-12-30.json` says so with the pacing that
produced the answers. The pacing is not a tuning knob: the service rate-limits, and a
loop that shortens it gets the address blocked, which turns eleven failed checks into
twelve failed checks and a worse problem.

The other 50 stay unscored, and the reason is written down rather than left as a
number: gitlab's page answers 200 for a real handle and a Cloudflare challenge for an
invented one, codeberg's page did not answer from this network at all, npm's site
answers a challenge and its registry user document wants authentication, and
stackoverflow's only public lookup is a fuzzy name search that cannot say an account
does not exist. For those, the API the module queries is the tool's own path to the
answer, and scoring the tool against its own path is not a measurement.

## What this run covers, and what it does not

The accuracy numbers above were measured on **12 services**, the set that existed on 25 December.
Two more were added on 27 December - Lichess and Codewars - because both publish a keyless API that
answers CORS, and both were probed live before they went in: a handle that exists comes back found,
and a name nobody owns comes back not found. Lichess is probed with `thibault`, its founder's account and
the handle its own API documentation uses, because none of the general sample handles plays chess. They are not in the scored set above, so the 100% is a
statement about twelve services, not fourteen. `tests/results/services-probe.json` is the record of
that probe, and `scripts/check_services.py` fails if a service is added without one.

## Sample

- 12 handles: 6 real accounts (`torvalds`, `sindresorhus`, `gaearon`, `tj`, `mathiasbynens`,
  `kentcdodds`) and 6 invented ones (`anveshana-probe-7f3k9` and similar, chosen so no service could hold them).
- 12 services, 144 checks in total.
- Date: 2026-12-25. Every check ran live.

## Method

Two independent paths answer the same question, and they are compared:

1. **The tool's answer** comes from each service's public API, exactly as the web app calls it.
2. **Ground truth** comes from a different place: the service's own public profile page, fetched separately with a browser
   user agent and classified by written rules (a 404, or a rendered "not found"/"no such user" marker, means the account does
   not exist; a 200 without such a marker means it does).

A check is scored only when the page verdict is unambiguous. 74 checks were excluded because the page cannot settle the
question: GitLab, Bluesky and DEV.to all render a profile shell with a 200 for any handle, and Stack Overflow's profile page
is a search page. 11 checks errored at the service (rate limits, transient failures) and are excluded too. Excluding them is
the honest choice: scoring against a rule that is known to be wrong would inflate the number.

### What changed since the first measurement

The first run of this test, earlier on 24 December, published 95.0% accuracy and 82.4% recall over 60 scored checks. The
same test now reports 100% over 59. The difference is in the measurement and in two real fixes, and it is worth separating:

- **Two Hacker News accounts were genuinely missed and are now found.** `torvalds` and `tj` both exist, and the Firebase
  endpoint answers `null` for an account that has never posted. The module now reads the profile page when the API returns
  no record, and reports which of the two answered.
- **The DEV.to miss was the test's own bug.** The test called `site.read()` without the handle, so DEV.to's exact-match
  guard always failed; the tool's answer was never wrong. The test now imports `checkHandleSite` from the module instead of
  keeping a second copy of the logic, which is how the two drifted apart in the first place.
- **DEV.to left the scored set.** With the bug fixed, the tool finds real accounts (`kentcdodds`, `sindresorhus`, `tj`),
  but no independent path can confirm them: the API is authoritative and the page is a shell whose bundle contains the
  words "not found". An unverifiable win is not scored as a win, so those twelve checks are excluded rather than counted.
- **Rate limits are no longer reported as absence.** A 429 or a body that is not JSON ("Retry later") is now a failed
  check with the status attached, not "no account". Those checks leave the scored set too, which is why 11 of them are
  listed as errors.

## Per service

| Service | True positive | False positive | False negative | True negative | Correct |
| --- | --- | --- | --- | --- | --- |
| github | 6 | 0 | 0 | 6 | 12/12 |
| keybase | 4 | 0 | 0 | 8 | 12/12 |
| huggingface | 3 | 0 | 0 | 9 | 12/12 |
| hackernews | 3 | 0 | 0 | 9 | 12/12 |
| mastodon | 3 | 0 | 0 | 8 | 11/11 |
| npm | - | - | - | - | unsettleable: the page gave no conclusive answer for any handle |
| codeberg | - | - | - | - | unsettleable: the page gave no conclusive answer for any handle |
| codeforces | - | - | - | - | 11 of 12 calls errored at the service; the twelfth was unsettleable |
| gitlab | - | - | - | - | unscored by rule: the profile page renders a shell for any handle |
| devto | - | - | - | - | unscored by rule: the profile page renders a shell for any handle |
| bluesky | - | - | - | - | unscored by rule: the profile page renders a shell for any handle |
| stackoverflow | - | - | - | - | unscored by rule: the profile page is a search page |

Every service the page can settle is now perfect on this sample: 19 true positives, 40 true negatives, no false positive
and no false negative. Five services settle checks at all - github, keybase, huggingface, hackernews and mastodon (11 of its 12) - and the other seven settle none, which is why 59 of 144 is the scored set rather than a smaller one. The sample is six real handles and six invented ones, so this is a statement about a small set,
not a promise about all of GitHub.

The Hacker News row is the interesting one: it was 1/2/0/9 before, with the two misses being accounts the API does not
carry. The fix is a fallback, not a loosened rule, and the sheet says which source answered.

## Why precision is the number that matters here

A false positive sends an investigator to a stranger's profile and invites a wrong attribution. A false negative costs a
minute and a manual check, and the app links out to every service it could not check. So the module is built to prefer
"no account" over a guess, and this measurement is the check on that.

## Reproduce

```bash
npm install
node tests/accuracy.mjs
```

It prints the summary, the per-service table, every mismatch, and writes `/tmp/anveshana-accuracy.json` with all 144
rows so each one can be re-examined.

## What is not measured yet

The comparison against the named open-source equivalents (SpiderFoot, theHarvester, Maigret, Sherlock, Tookie-OSINT,
Holehe, Blackbird, Epic-OSINT-Toolkit, IntelOwl, ghost-osint, indic) is not in this file. Their issue trackers have to be
read at source before anything is written about what their users complain about, and that has not been done. Until it is,
this file claims only what was measured above.

## A limit of the page guard

The guard refuses any figure on the page that no record states. It cannot tell whether the figure sits in the right place:
"60" is a real number in this file (the earlier 60-check run), so a page that said "60 scored of 144" would pass the
number sweep while being wrong. The break tests use a number no record states for that reason, and the figures that matter
most are checked beside their own words rather than anywhere on the page.

## Head-to-head, 27 December 2026

The same 12 handles and the same 10 services through this tool, Sherlock and Maigret from one machine: a 10-second
timeout on every request, 10 concurrent connections, one egress with no proxy, scored against the truth already in
`tests/results/accuracy-2026-12-26.json`. Every row, including the ones this tool lost, is in
`tests/results/head-to-head-2026-12-27.json` with the commands that reproduce it.

| Tool | Scored checks | Accuracy | Recall |
| --- | --- | --- | --- |
| anveshana handle module | 59 | **100.0%** | **100.0%** |
| Sherlock | 59 | **96.6%** | **89.5%** |
| Maigret | 45 | **95.6%** | **86.7%** |

Sherlock's 2 misses are both Hacker News accounts that have never posted: the Firebase API answers null for those and
Sherlock reads that as absence, while this tool reads the profile page. Maigret could not check 38 of its 120 cells -
GitHub answering 403 (access denied) on 8, GitLab 429 (rate limited) on 12, Codeforces serving a Cloudflare challenge on
12, and 6 mastodon.social rows rejected as an illegal username format - so its 14 unscored rows are excluded and named
rather than counted as wrong. Breadth is not measured here: Maigret's database carries 11,071 sites and Sherlock's about
480 against this tool's 14.

## The domain module, 28 December 2026

What the domain module gets right, measured against a resolver path it does not use: its own Cloudflare DoH answer compared with the
machine's own resolver on 20 domains, one of them invented. The record, including every row, is
`tests/results/domain-accuracy-2026-12-28.json`.

| Measure | Value | What it means |
| --- | --- | --- |
| Existence verdicts | 20 of 20 | the module's yes/no on whether the name resolves matched the independent resolver on every domain |
| Domains in the sample | 20 | one of them invented, so the sample exercises both answers |
| Resolvers agreeing | 18 of 20 | the module's two resolvers returned the same A set on eighteen names |

A-record sets are not counted as an accuracy measure here: on the two names where the sets differed both answers were right, because
CDNs rotate and geo-steer (google.com answered from two different Google ranges, github.com from 140.82.114.3 and 20.172.24.160).
This says nothing about DNSSEC, MX, TXT or the other record types the module reads.

## Domain records against the authority, 28 December 2026

The same question asked a second way: does what the module shows for mail routing and for TXT match what each domain's own
nameservers answer? The module reads Cloudflare DoH; the comparison reads the domain's authoritative servers directly, after
finding them from its NS records. Record and rows: `tests/results/domain-records-2026-12-28.json`.

| Measure | Value | What it means |
| --- | --- | --- |
| MX sets matching the authority | 15 of 15 | mail routing agreed on every domain in the sample, null MX included |
| TXT sets matching the authority | 15 of 15 | after decoding RFC 1035 decimal escapes; before that it was 14 of 15, see below |
| Domains in the sample | 15 | all real, all with their own nameservers |

The difference the first pass found was real and is fixed. flipkart.com holds a newline inside one TXT record; Cloudflare spells
it `\010`, which is RFC 1035's decimal escape, and Google returns the byte itself. The module printed the escape, so the same
record read two ways. `cleanTxt` decodes those escapes now, which SPF and DKIM parsing needs for the same reason: an escape left
in place is a token that parses wrong. tests/dns-txt.mjs holds the rule offline. Nothing here covers DNSSEC, CAA or SOA.

## The email module, 28 December 2026

The module reads a domain's mail posture from Cloudflare DoH; the comparison reads the same questions from the domain's own
authoritative nameservers. Record and rows: `tests/results/email-accuracy-2026-12-28.json`.

| Measure | Value | What it means |
| --- | --- | --- |
| SPF presence matching the authority | 15 of 15 | the module found an SPF record exactly where the authority publishes one, and said missing where it does not |
| DMARC presence matching the authority | 15 of 15 | same question for _dmarc |
| DMARC policy matching the authority | 15 of 15 | the p= tag the module reports is the p= tag the authority publishes |
| Domains in the sample | 15 | mostly large providers; a domain with a broken record would be the interesting case and this sample has none |

This measures presence and the policy tag. It does not measure whether the SPF record is correct, whether DKIM keys validate, or
whether the domain actually rejects mail.

## The IP module, 28 December 2026

The module reports who owns an address from ipwho.is. The comparison asks the routing table: Team Cymru's DNS interface answers the
origin AS for an address from the routing table, not from a geo database. Record and rows:
`tests/results/ip-accuracy-2026-12-28.json`.

| Measure | Value | What it means |
| --- | --- | --- |
| ASN matching the routing table | 12 of 12 | the ASN the module reports was the origin AS the routing table answers for that address |
| Addresses in the sample | 12 | anycast resolvers, clouds and hosting providers; a small regional ISP would be the harder case |

This measures the network owner and nothing else. The city, the coordinates and the ISP name have no authority to check against,
which is why no number is given for them here.

## The phone module, 28 December 2026

The offline parse used to validate by length alone. The numbering-plan metadata also publishes a national number pattern per line
type, and the parse applies it now: a ten-digit Indian number beginning 0 was valid before and is invalid now, because ten digits is
a published length and the pattern is what says whether those digits are a number. Record and rows:
`tests/results/phone-accuracy-2026-12-28.json`.

| Measure | Value | What it means |
| --- | --- | --- |
| Validity verdicts matching the shipped plan pattern | 14 of 14 | parse() against a direct application of the same pattern, so this measures the implementation rather than the plan |
| Cases in the sample | 16 | two are refusals by design: no country code, and an unknown calling code |

This is implementation fidelity against the plan the tool ships, not accuracy against a regulator. Whether libphonenumber's plan
matches what a country actually allocates is a different question and nothing here answers it.

## The image module, 28 December 2026

Completeness, not accuracy: a file is its own authority about what it contains. Five fixtures built with PIL and piexif - a JPEG
with camera, date, orientation and GPS; a JPEG with none; a PNG; the first 300 bytes of the first JPEG; and a text file named .jpg -
driven through the page's own file input in Chrome. Record and rows: `tests/results/image-completeness-2026-12-28.json`.

| Measure | Value | What it means |
| --- | --- | --- |
| Files described correctly | 5 of 5 | EXIF and coordinates where they exist, no EXIF where there is none, header fields for a PNG, and "could not be read as an image" for a file that is not one |
| Fixtures | 5 | each one is a different claim, not five copies of the same one |

Two things were wrong before this and are fixed: a text file named .jpg was described as an image carrying no metadata, and a PNG's
header fields were called EXIF tags. Nothing here says whether EXIF is true - a camera can write anything into it.
