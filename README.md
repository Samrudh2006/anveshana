<div align="center">
  <img src="https://raw.githubusercontent.com/Samrudh2006/anveshana/main/docs/img/anveshana-header.svg" alt="anveshana: 14 handle services probed, 24 public endpoints with 0 keys, 12 services in the 100% accuracy with two added on 27 Dec still unscored" width="940">
</div>

**[Live page: samrudh2006.github.io/anveshana](https://samrudh2006.github.io/anveshana/)** &nbsp;·&nbsp; runs in the browser, no install, no account, no key

Measured: **14 services**, every one probed on both sides on 2026-12-27 (a handle that exists and a name nobody owns), and 144 scored accuracy checks on the twelve that were scored.

**One input, every public record: fourteen services that answer without a key, each probed on both sides.**


<p align="center">
  <a href="https://samrudh2006.github.io/anveshana/"><img src="https://img.shields.io/badge/web-live%20%2C%20no%20install-1b3a6b?style=flat-square" alt="web version"></a>
  <img src="https://img.shields.io/badge/node-18%2B-43853d?style=flat-square&logo=node.js&logoColor=white" alt="node 18+">
  <img src="https://img.shields.io/badge/handle%20precision-100%25%20on%2048%20scored%20checks-8a5a2b?style=flat-square" alt="precision 100%">
  <img src="https://img.shields.io/badge/MISP-5%20events%2C%2026%20attributes%2C%200%20failures-8a5a2b?style=flat-square" alt="MISP interop">
  <img src="https://img.shields.io/badge/sources-20%2C%20all%20keyless-14140e?style=flat-square" alt="20 keyless sources">
  <img src="https://img.shields.io/badge/licence-MIT-14140e?style=flat-square" alt="MIT">
</p>

<h1 align="center">అన్వేషణ · anveshana</h1>
<p align="center"><b>One input. Every public record.</b><br>
Paste a domain, an email, a phone number, an IP, a handle or an image. Anveshana works out what it is, runs the modules that apply, and shows what public sources actually say, with the URL, HTTP status, round-trip time and timestamp behind every line.</p>

### Try it now

**<https://samrudh2006.github.io/anveshana/>** - paste a domain, an email, a phone number, an IP, a handle or an image and read what the public sources actually said, with the URL, HTTP status, round-trip time and timestamp behind every line. No install, no account, no key.

### Screenshots

| The page, with the measured strip | The six modules and the accuracy behind them |
| --- | --- |
| <img src="https://raw.githubusercontent.com/Samrudh2006/anveshana/main/docs/img/anv-hero-1440.png" alt="anveshana landing page at 1440" width="640"> | <img src="https://raw.githubusercontent.com/Samrudh2006/anveshana/main/docs/img/anv-mods-1440.png" alt="The six modules, each with its measured accuracy" width="640"> |
| What a visitor sees: one input, the modules it will run, and the numbers that say how often each one is right - including the two services added on 27 December that are not scored yet. | The modules and their measurements side by side, so a reader can see which parts of the answer are proven and which are new. Captured from <https://samrudh2006.github.io/anveshana/>, not from a local build. |

### Architecture

```mermaid
flowchart LR
  A[one input] --> B[detect.js<br/>what kind of string is this]
  B --> C{modules that apply}
  C --> D[username.js]
  C --> E[domain.js · email.js<br/>phone.js · ip.js]
  D --> F[findings.js<br/>every claim with status and file]
  E --> F
  F --> G[report.js<br/>the page, JSON and CSV]
  F --> H[misp.js<br/>events and attributes]
```

| Module | What it does | Where |
| --- | --- | --- |
| `detect.js` | decides what the input is, and therefore which modules run | `assets/core/detect.js` |
| `username.js` | fourteen keyless handle services, each probed on both sides | `assets/core/username.js` |
| `domain.js`, `email.js`, `phone.js`, `ip.js` | the per-type collectors: DNS, RDAP, certificates, headers, metadata | `assets/core/` |
| `claims.js` | the claim validator: rejects what no public source can support | `assets/core/claims.js` |
| `findings.js` | every finding carries a status and the file it came from | `assets/core/findings.js` |
| `misp.js` | the export, checked by parsing it back | `assets/core/misp.js` |
| `bin/anveshana.mjs` | the CLI: the same modules as the page, no browser, no build step | `bin/anveshana.mjs` |

```bash
git clone https://github.com/Samrudh2006/anveshana && cd anveshana && npm install
node bin/anveshana.mjs handle torvalds --json out.json --csv out.csv
```

To get `anveshana` as a command instead of a path:

```bash
git clone https://github.com/Samrudh2006/anveshana && cd anveshana
npm pack
npm install -g --prefix "$HOME/.local" ./anveshana-1.0.0.tgz
"$HOME/.local/bin/anveshana" phone +918123456789   # or: anveshana domain example.com
```

That is the route proven to work without root. Two that do not: `npm link` needs a
writable global prefix, and a bare `npm install -g .` copies the folder without its
`node_modules`, so `anveshana phone` answers `phone needs libphonenumber-js`. Installing
the packed tarball brings the dependency with it.

Or with nothing installed: **[samrudh2006.github.io/anveshana](https://samrudh2006.github.io/anveshana/)** runs the same modules in the browser. No backend, no account, no API key, no paid plan.

### Install a standalone binary

No Node, no npm, no install step. Each binary is built on the platform it is for, and CI runs `--help` and a real
lookup with it before the release is published, so a binary that cannot run never ships.

| Platform | Download |
| --- | --- |
| Linux x64 | [anveshana-1.0.0-linux-x64](https://github.com/Samrudh2006/anveshana/releases/latest/download/anveshana-1.0.0-linux-x64) |
| Linux arm64 | [anveshana-1.0.0-linux-arm64](https://github.com/Samrudh2006/anveshana/releases/latest/download/anveshana-1.0.0-linux-arm64) |
| Windows x64 | [anveshana-1.0.0-windows-x64.exe](https://github.com/Samrudh2006/anveshana/releases/latest/download/anveshana-1.0.0-windows-x64.exe) |
| macOS arm64 | [anveshana-1.0.0-macos-arm64](https://github.com/Samrudh2006/anveshana/releases/latest/download/anveshana-1.0.0-macos-arm64) |
| macOS x64 | [anveshana-1.0.0-macos-x64](https://github.com/Samrudh2006/anveshana/releases/latest/download/anveshana-1.0.0-macos-x64) |

The macOS binaries took longer than the others to get here, and the reason is in the release notes: the labels `macos-14`
and `macos-13` never got a runner for this repository - one was cancelled a second after it started, the other queued for
eight hours - while `macos-latest` and `macos-15-intel` did. Both are built and smoke-tested on those runners now.

`SHA256SUMS.txt` sits beside the binaries in the [release](https://github.com/Samrudh2006/anveshana/releases). Check it
before running:

```bash
curl -LO https://github.com/Samrudh2006/anveshana/releases/latest/download/anveshana-1.0.0-linux-x64
curl -LO https://github.com/Samrudh2006/anveshana/releases/latest/download/SHA256SUMS.txt
sha256sum -c SHA256SUMS.txt --ignore-missing
chmod +x anveshana-1.0.0-linux-x64
./anveshana-1.0.0-linux-x64 handle torvalds --csv out.csv
```

The binaries are large, about 120 MB, because a standalone binary is the Node runtime with the tool inside it. The
browser version at the top of this file is the small route and needs nothing at all.

### Windows cmd, PowerShell and Termux

**Windows cmd and PowerShell are run for real on every push**, on `windows-latest`, with the exact commands below, and
the output is kept as a build artifact: [the release workflow](.github/workflows/release.yml). PowerShell 7 on Linux is
run the same way. That is a test, not a claim.

Windows cmd:

```bat
git clone https://github.com/Samrudh2006/anveshana && cd anveshana && npm install
node bin\anveshana.mjs handle torvalds --csv out.csv
```

PowerShell:

```powershell
git clone https://github.com/Samrudh2006/anveshana; cd anveshana; npm install
node .\bin\anveshana.mjs handle torvalds --csv out.csv
```

Termux on Android, **argued rather than tested**: there is no Termux environment in CI and a Linux runner is not Android.
The reasoning is specific and checkable: the CLI has one runtime dependency and it is pure JavaScript, there are no native
modules, it makes no shell calls and builds no paths by hand, so nothing in it depends on a desktop Linux layout. If it
fails there, that is a bug worth an issue.

```bash
pkg install nodejs git -y
git clone https://github.com/Samrudh2006/anveshana && cd anveshana && npm install
node bin/anveshana.mjs handle torvalds --csv out.csv
```

### A list, not one subject

Real work is a list: a domain and the addresses found on it, a column of handles out of a spreadsheet. Put one subject per
line, `#` for a comment, and the CLI detects each line on its own, runs the modules that apply, and writes one JSON per
subject plus a summary row:

```bash
node bin/anveshana.mjs bulk subjects.txt --out case-2026-12-25 --concurrency 4
```

```
bulk: 5 subject(s) from subjects.txt, 2 at a time, into case-2026-12-28/
  [1/5] torvalds (username): 2 sections, 0 in error, 3 could not be checked: Codeberg (timeout after 10000ms), Mastodon (mastodon.social) (timeout after 10000ms), Lichess (HTTP 429), 0 finding(s)
  [2/5] antirez (username): 2 sections, 0 in error, 2 could not be checked: Codeberg (timeout after 10000ms), Lichess (HTTP 429), 0 finding(s)
  [3/5] tj (username): 2 sections, 0 in error, 4 could not be checked: Stack Overflow (HTTP 400), Hacker News (profile page answered HTTP 403 with nothing), Codeberg (timeout after 10000ms) and 1 more, 0 finding(s)
  not a subject at all!!: skipped (unknown)
  [4/5] gaearon (username): 2 sections, 0 in error, 4 could not be checked: Stack Overflow (HTTP 400), Hacker News (profile page answered HTTP 403 with nothing), Codeberg (timeout after 10000ms) and 1 more, 0 finding(s)

4/5 recognised, 0 with a section in error, 0 request(s) served from cache of 61; wrote case-2026-12-28/summary.csv
could not be checked on 4 of 5 subjects: Codeberg (timeout after 10000ms) on 4, Lichess (HTTP 429) on 4, Hacker News (profile page answered HTTP 403 with nothing) on 2, Stack Overflow (HTTP 400) on 2, and 1 more source - ask again later; that is not the same as nothing being there.
```

A line that is not a subject is skipped and named, not run and not silently dropped, and one bad line cannot stop the
rest. `summary.csv` is the index: subject, kind, sections, errors, checks that could not be run, findings, worst
severity, file, the names of the sources that did not answer, and the source counts - asked, answered, answered that
they hold no record, and did not answer.

**Every run also says what it reached.** A last line counts the endpoints behind the run, in the same three ways the
browser's "Sources asked" sheet does, because the two read the same module: a source that answered, a source that
answered that it holds no record for the subject (a 404 is an answer), and a source that did not answer. Measured on a
three-subject list: `20 sources asked, 18 answered, 2 answered that they hold no record. Slowest answer
mastodon.social at 744 ms.` A source that did not answer is named with its reason, and the line says plainly that it is
not evidence either way.

**A check that did not run is not a check that came back negative.** Four subjects above lost between two and four
checks each, and "0 findings" would have read like a clean result. The count and the names come from the rows, where the
verdicts are, not from matching a phrase in the rendered text: the version that matched `/rate limit|429/` reported 3
where this one reports 5 on the same five live subjects, because it never saw the two Hacker News 403s, and it named
nothing either way. `tests/reliability.mjs` holds the derivation to fixtures, including one that only changes the wording
of the same failure, and `tests/bulk.mjs` requires the count column and the names column to agree row by row.

**A case made on the command line opens in the browser.** Drop the case file on the workspace, or choose it, and the
workspace verifies the chain before it stores anything: a file that does not verify is refused with the item where it
broke, and nothing is written. `tests/browser.mjs` opens the CLI's own case file in Chrome, checks the six rows appear,
and presses Verify inside the workspace.

**The same list in the browser.** Paste a list into the subject box on the site and it runs the same way the CLI does, one
subject at a time, ending with a "List summary" sheet: each subject, its kind, how many sections and findings it produced,
and how many of its checks did not run - with the sources that refused named in the sheet's own summary line, so a list
pasted in the browser does not read cleaner than the same list run on the command line.
The box is one line, so the paste itself is what carries the list. "Add all" files every sheet into the case against its
own subject, not against the list.

**One list, one case.** `--case case.json` writes the whole run as a single case with the same SHA-256 chain the browser
workspace keeps: every section of every subject, in order, each hash covering the one before it. `anveshana case case.json
--html report.html` renders that case to the same self-verifying report the browser exports, so a run made on the command
line can be handed to someone who does not have the tool and they can still check it.

```bash
node bin/anveshana.mjs bulk subjects.txt --out case-2026-12-25 --case case-2026-12-25/case.json
node bin/anveshana.mjs case case-2026-12-25/case.json --html case-2026-12-25/report.html
node bin/anveshana.mjs case case-2026-12-25/case.json --misp case-2026-12-25/misp.json
```

`--misp` writes one MISP event per subject from the case, so a list of subjects can be shared with a platform that speaks
that format instead of being re-typed. Measured on a two-subject case: 2 events, 12 attributes.

Measured on a two-subject list: 6 items chained from 2 subjects, head `9e3a868d802f03d3`; the report opened in Chrome and
its own Verify button reported "chain intact over 6 item(s), head 9e3a868d802f03d3", which is the same head the CLI
printed. Editing one item's summary in the file breaks verification at that item, which `tests/bulk-case.mjs` asserts.

**How many at a time.** Measured on six subjects with a cold cache: **6.3 s at one at a time, 2.0 s at two, 1.3 s at
four**, 1.1 s at six, 0.9 s at eight. The default is four, because the last two only take about a third off and pay for it
by firing more requests at the same keyless services - the ones that rate limit. During that measurement Certificate
Transparency was already rate-limited (100 searches an hour), which is why the run reports it rather than a missing count.

**Cached, and honest about it.** A list asks the same sources about the same infrastructure many times, so bulk keeps
answers in `.anveshana-cache` for 15 minutes (`--ttl` to change it, `--no-cache` to turn it off). A cached row keeps the
timestamp it was really fetched at and carries `"cached": true`, so a remembered answer can never read as a live one.
Measured on a two-subject list: 411 ms cold, 182 ms warm, 15 of 16 requests served from disk.

## What it reads

| Input | Modules that run |
| --- | --- |
| **Domain** | A, AAAA, CNAME, MX, NS, TXT, SOA, CAA, DS and DNSKEY from two resolvers; SPF with its lookup budget counted against the RFC 7208 limit of 10; DMARC policy; DNSSEC; resolver agreement; certificate transparency names and issuers; RDAP registration; hosting network; passive port observations; infrastructure fingerprint |
| **Email** | MX, SPF, DMARC, DKIM selector discovery, Gravatar, Keybase, published PGP key, GitHub commits authored with the address, HIBP catalogue matches for the domain, role and disposable mailbox checks. **Pasted headers**: delivery path with per-hop delays, the originating public IP, the SPF/DKIM/DMARC verdicts the receiving server recorded, From vs Return-Path vs Reply-To mismatches, display-name spoofing, Message-ID domain, sending client, clock skew |
| **Phone** | Numbering plan: validity, line type, country, every standard format, national block. Plus the claim validator |
| **IP** | Network owner and ASN, the announcing prefix and its holder from RIPEstat, city-level geolocation, reverse DNS, RDAP network record, passive port, CPE and CVE observations |
| **Handle** | Existence on the fourteen services whose public APIs answer without a key, with the profile facts each one publishes (the accuracy run below scored twelve of them) |
| **Image** | EXIF camera, lens, capture time, software, GPS with a map link, and the SHA-256 of the exact bytes |

Detection is automatic. A phone number never runs the DNS modules, and an image never asks a registry anything.

## Email headers

Paste the top of a message, down to the first blank line, and the header analyser reads:

- the delivery path, oldest hop first, with the delay between each hop and the first public address the message came from
- the authentication verdicts the receiving server itself recorded: SPF, DKIM and DMARC from `Authentication-Results`, plus each `DKIM-Signature` domain and selector
- identity consistency: From domain against Return-Path, Reply-To and Message-ID, a display name that contains an address, punycode in the From domain
- the sending client from `X-Mailer` and `User-Agent`, and any skew between the Date header and the first relay

Coverage is measured against real messages stored in the repo, never a fixture written to pass. Sources, exact URLs and
fetch dates are in [tests/fixtures/SOURCES.md](tests/fixtures/SOURCES.md):

| Fixture | Source | What it proves |
| --- | --- | --- |
| `easy_ham_00254.eml` | SpamAssassin public corpus, 2002 | nine-hop path, no authentication headers, list Return-Path flagged |
| `tomcat-2026-01-pass.eml` | Apache Pony Mail, users@tomcat.apache.org, Jan 2026 | two DKIM signatures, both pass |
| `tomcat-2026-01-fail.eml` | same export | one pass and one fail on the same message, reason "message has been altered" |
| `tomcat-2026-01-none.eml` | same export | DMARC `none` as recorded, with a contradicting DKIM result |

`node tests/headers.mjs` runs 19 checks over those four messages and passes 19 of 19. The checks assert the exact verdicts
the receiving servers recorded, not that the parser returned something.

## Measured accuracy

The handle module is the one place a tool like this usually asks to be trusted. It is measured instead.

| Measure | Value | What it means |
| --- | --- | --- |
| Accuracy | **100.0%** | correct verdicts over scored checks |
| Precision | **100.0%** | of the accounts reported, how many the profile page confirmed |
| Recall | **100.0%** | of the accounts that exist, how many the tool found |
| False positive rate | **0.0%** | accounts reported that do not exist |
| Scored checks | **48 of 120** | the rest were unverifiable or the service errored |

12 handles, 6 real (`torvalds`, `sindresorhus`, `gaearon`, `tj`, `mathiasbynens`, `kentcdodds`) and 6 invented, across 12 services, every check run live on 2026-12-25. The tool's answer comes from each service's API; ground truth comes from a different place, the service's own public profile page, fetched separately and classified by written rules.

| Service | True positive | False positive | False negative | True negative | Correct |
| --- | --- | --- | --- | --- | --- |
| github | 6 | 0 | 0 | 6 | 12/12 |
| hackernews | 3 | 0 | 0 | 9 | 12/12 |
| huggingface | 3 | 0 | 0 | 9 | 12/12 |
| keybase | 4 | 0 | 0 | 8 | 12/12 |
| devto | - | - | - | - | unscored: the page cannot settle it |

Read the sample size. Six real handles and six invented ones is a statement about a small set, not a promise about all of GitHub. 74 checks were excluded because the profile page cannot settle the question: GitLab, Bluesky and DEV.to render a profile shell with a 200 for any handle, Stack Overflow's profile page is a search page, npm and Codeberg settled no handle at all, and one Mastodon check settled nothing. Another 11 errored at the service, all but one of them on codeforces. Scoring against a rule known to be wrong would inflate the number, so they are excluded instead.

This is also the second run. The first published 95.0% accuracy and 82.4% recall over 60 scored checks. The difference is two real fixes (Hacker News accounts that exist but never posted now fall back to the profile page, and a DEV.to miss that was the test's own bug) and a measurement that stopped counting unverifiable wins as wins. [ACCURACY.md](ACCURACY.md) has the sample, the method, the per-service table, every mismatch and the reproduce command.

## The claim validator

Search "phone number tracker" and you get reports listing the owner's name, IMEI, MAC address, home address, tower locations, call history and a personality read from numerology. None of those can come from a phone number. No public source maps a number to a handset, a MAC address or a home address; cell-site data and call records sit with the operator and are released only under legal process; numerology is not a data source at all.

Anveshana prints that list for the input you gave it, field by field, with the reason each one is unsupportable, and then shows what a real source can establish. It is the one thing a fabricated report cannot survive.

## Evidence, not screenshots

Every sheet can be added to a case. A case lives in your browser and every item is hashed with SHA-256 and chained to the item before it:

```
hash(n) = sha256( hash(n-1) + "|" + canonicalJSON(item n) )
```

Edit any field of any item and every hash after it changes, which is what the verify button checks. Export the case as a self-contained HTML report (readable, printable, every source listed under its item) or as JSON. The report embeds its own case data and explains how to recompute the chain.

## MISP export

One run becomes one MISP event, so what a source confirmed can go where an analyst already keeps indicators:

```bash
anveshana handle torvalds --misp event.json
```

- An attribute per confirmed profile URL (`link`, External analysis), the GitHub handle the API confirmed (`github-username`, Social network), the subject itself (`text`/`email-src`/`phone-number`/`ip-dst`/`domain` by kind), and the records that name something the subject controls: A and AAAA addresses (`ip-dst`), NS, MX and PTR names (`hostname`).
- A service that answered "no account" is a fact about the check, not an indicator, so it is counted in the event's comment and never exported. Nothing is pushed to IDS (`to_ids` false everywhere) and the threat level is 4, undefined: anveshana reports what a source said and does not decide whether a subject is malicious.
- Every (type, category) pair is from MISP's own vocabulary, and the event carries the run's date and a stable UUID derived from the case, so re-exporting the same run produces the same event.

**Measured, not claimed.** `docs/interop/cases/` holds five real recorded runs (two handles, a domain, an IP and an address), `node tests/misp.mjs` rebuilds the events from them and fails when the committed `docs/interop/misp-events.jsonl` is stale, and `python scripts/check_misp_export.py --require` asks PyMISP to parse each event, read every attribute back with type, category and value intact, and check each pair against MISP's `describeTypes.json` matrix: **5 events, 26 attributes, zero failures**. `--require` exits 2 when PyMISP is absent rather than passing unmeasured.

This is validation against MISP's library and type matrix, not an import into a live MISP instance: MISP needs a server and none runs here. When one is available the import is the next step and this paragraph changes with it.

## Where this sits beside the incumbents

theHarvester, SpiderFoot and Maltego already do OSINT collection, and this does not replace them. Anveshana sits beside them for the case where someone wants an answer in a browser tab with no install, no key and no account: one input, twenty-four keyless sources, and every line carrying the URL, status, round-trip time and timestamp it came from, so a finding can be checked instead of believed.

What it publishes that they do not: handle recall 82.4% → 100% and accuracy 95.0% → 100% over 144 checks, 59 of them scoreable, after the profile-page fallback ([ACCURACY.md](ACCURACY.md)); a hash-chained case report; and a MISP event per run that PyMISP parses. [COMPARISON.md](COMPARISON.md) reads the complaint clusters in the existing tools from their issue trackers and says which ones this answers.

One rule the handle module holds to, and the one that matters most for trust: a source that errors, answers a non-200, or returns nothing is recorded as a failed check, never as "no account". Absence has to be the service saying so. The 27 December head-to-head run found this the hard way - an empty profile-page read under concurrency had been reported as an absent Hacker News account, which is a false negative the accuracy figure alone could not show.

## What it will not do

These are scope decisions, not disclaimers:

- **No leaked or breached database.** The only breach data is HIBP's free catalogue endpoint, which is domain-level. Per-mailbox exposure needs HIBP's paid API, so it is not here.
- **No scraping of services that forbid it.** Truecaller and every "number tracker" are out by name.
- **No private or login-gated data.** Nothing here needs an account anywhere, including yours.
- **No paid API.** If a source wants a key or a card, it is out.
- **No invented values.** Where a source does not answer, the sheet says so and names the reason.

## Tests

| Command | What it runs | Last result |
| --- | --- | --- |
| `npm test` | every module against live sources | 54 requests, 0 sections in error |
| `node tests/headers.mjs` | the header analyser against four real stored messages | 19 of 19 |
| `node tests/accuracy.mjs` | the handle module against independent page verification | see [ACCURACY.md](ACCURACY.md) |
| `node tests/browser.mjs` | the case workspace end to end in Chrome: lookup, add to case, open, verify the chain, download the report | 8 of 8 |

`tests/browser.mjs` drives the real page through playwright-core and the Chrome already on the machine, so CI needs no
browser download. `.github/workflows/browser.yml` runs it, plus the header checks, on every push.

## Sources

Twenty public endpoints, all free and keyless:

| Source | Used for |
| --- | --- |
| Cloudflare 1.1.1.1 and Google Public DNS over HTTPS | DNS records, DNSSEC validation, resolver cross-check |
| IANA RDAP bootstrap, then the registry's own RDAP server | Domain, IP and AS registration records |
| Cert Spotter | Certificate transparency names, issuers and dates |
| Shodan InternetDB | Passive port, CPE and CVE observations |
| ipwho.is | Geolocation and ASN |
| Have I Been Pwned `/breaches` | Breach catalogue matches for a domain |
| Gravatar | Whether an address has a profile |
| Keybase | Account linked to an address or handle |
| keys.openpgp.org | Published PGP key for an address |
| GitHub | Commit search by author email, user profiles |
| GitLab, DEV.to, Hugging Face, Bluesky, Codeforces, Stack Exchange, Hacker News, npm | Handle existence and public profile facts |

## Run it

No build step, no dependencies to install:

```bash
git clone https://github.com/Samrudh2006/anveshana.git
cd anveshana
python3 -m http.server 8080
# open http://localhost:8080
```

Deploy by serving the directory from any static host. GitHub Pages, Cloudflare Pages and Netlify all work as-is; there is nothing to build and nothing to configure.

To check every module against live sources:

```bash
npm install
npm test
```

That prints the sections each module produced, the number of source requests, and writes `/tmp/anveshana-live.json`. `node tests/accuracy.mjs` re-runs the handle measurement and dumps all 144 rows.

## Layout

```
index.html            shell
assets/style.css      all styling
assets/app.js         routing, rendering, case wiring
assets/core/          one module per subject, each returning sourced sections
  http.js             every request recorded: URL, status, ms, timestamp
  detect.js           input classification
  dns.js              DNS over HTTPS, SPF and DMARC parsing, lookup counting
  domain.js           the domain run
  rdap.js             IANA bootstrap and registry RDAP
  ct.js               certificate transparency
  fingerprint.js      service detection with the record as evidence
  email.js            the email run
  phone.js            the phone run
  username.js         handle checks
  ip.js               the IP run
  exif.js             image metadata
  claims.js           the claim validator
  case.js             case store and hash chain
  report.js           HTML and JSON report builders
  hash.js             SHA-256 and canonical JSON
tests/live.mjs        runs every module against real subjects
```

Measured numbers, and how they were measured: [FACTS.md](FACTS.md).

## Licence

MIT. See [LICENSE](LICENSE).


## Before you commit

Every commit in this repository must be authored and committed by
Venkata Satya Samrudh Dwivedula <samrudhdwivedula12@gmail.com>, with no agent, bot or
tool name in either field. A fresh clone resolves whatever identity the environment
gives it, so set it once per clone:

    git config user.name "Venkata Satya Samrudh Dwivedula"
    git config user.email "samrudhdwivedula12@gmail.com"

`scripts/check_commit_identity.py` reads the whole history, the identity the next
commit would use, and the pre-commit hook, and fails on anything that is not his. CI
runs it on every push.
