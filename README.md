# Anveshana

**One input. Every public record.**

## Run it

```bash
git clone https://github.com/Samrudh2006/anveshana && cd anveshana && npm install
node bin/anveshana.mjs handle torvalds --csv out.csv
```

```bash
anveshana domain example.com
anveshana email someone@example.com
anveshana phone +917013778538
anveshana ip 8.8.8.8
anveshana handle torvalds --json out.json --csv out.csv
```

Needs Node 18 or newer. No build step, no keys, no accounts. On Windows, cmd or PowerShell, the same two lines work;
`npm install -g .` puts `anveshana` on PATH. In Termux: `pkg install nodejs`, then the same lines.

Web version, no install: **https://samrudh2006.github.io/anveshana/**

Paste a domain, an email address, a phone number, an IP address or a handle. Anveshana works out what it is,
runs the modules that apply, and shows what public sources actually say. Every line carries the URL, HTTP status,
round-trip time and timestamp it came from, so a finding can be checked instead of believed.

There is no backend, no account, no API key and no paid plan. The web app runs entirely in the browser; the CLI runs
the same modules in Node.

---

## What it reads

| Input | Modules |
| --- | --- |
| **Domain** | A, AAAA, CNAME, MX, NS, TXT, SOA, CAA, DS and DNSKEY records from two resolvers; SPF with its lookup budget counted against the RFC 7208 limit of 10; DMARC policy; DNSSEC; resolver agreement; certificate transparency names and issuers; RDAP registration; hosting network; passive port observations; infrastructure fingerprint |
| **Email** | MX, SPF, DMARC, DKIM selector discovery, Gravatar, Keybase, published PGP key, GitHub commits authored with the address, HIBP catalogue matches for the domain, role and disposable mailbox checks |
| **Phone** | Numbering plan: validity, line type, country, every standard format, national block. Plus the claim validator |
| **IP** | Network owner and ASN, city-level geolocation, reverse DNS, RDAP network record, passive port, CPE and CVE observations |
| **Handle** | Existence on the ten services whose public APIs answer without a key, with the profile facts each one publishes |
| **Image** | EXIF camera, lens, capture time, software, GPS with a map link, and the SHA-256 of the exact bytes |

Detection is automatic. A phone number never runs the DNS modules, and an image never asks a registry anything.

## The claim validator

Search "phone number tracker" and you get reports that list the owner's name, IMEI, MAC address, home address,
tower locations, call history and a personality read from numerology. None of those can come from a phone number.
No public source maps a number to a handset, a MAC address or a home address; cell-site data and call records sit
with the operator and are released only under legal process; numerology is not a data source at all.

Anveshana prints that list for the input you gave it, field by field, with the reason each one is unsupportable,
and then shows what a real source can establish. It is the one thing a fabricated report cannot survive.

## Measured accuracy

The handle module is the one place where a tool like this usually asks to be trusted. It is measured instead:

**Precision 100%, recall 100%, accuracy 100%** over 48 scored checks of 120 (12 handles, 10 services, 24 December 2026;
the rest are excluded because the profile page cannot settle them or the service rate-limited the check), where
the tool's answer comes from each service's API and the ground truth comes from that service's own profile page, fetched
separately and classified by written rules. Checks the page cannot settle are excluded rather than guessed.

The sample, the method, the per-service table and every mismatch are in [ACCURACY.md](ACCURACY.md), and
`node tests/accuracy.mjs` reproduces it and dumps all 120 rows.

## Evidence, not screenshots

Each sheet can be added to a case. A case lives in this browser, and every item is hashed with SHA-256 and chained
to the item before it:

```
hash(n) = sha256( hash(n-1) + "|" + canonicalJSON(item n) )
```

Edit any field of any item and every hash after it changes, which is what the verify button checks. Export the case
as a self-contained HTML report (readable, printable, every source listed under its item) or as JSON. The report
embeds its own case data and explains how to recompute the chain.

## MISP export

One run becomes one MISP event, so what a source confirmed can go where an analyst already keeps indicators:

```bash
anveshana handle torvalds --misp event.json
```

- An attribute per confirmed profile URL (`link`, External analysis), the GitHub handle the API confirmed
  (`github-username`, Social network), the subject itself (`text`/`email-src`/`phone-number`/`ip-dst`/`domain`
  by kind), and the records that name something the subject controls: A and AAAA addresses (`ip-dst`), NS, MX
  and PTR names (`hostname`).
- A service that answered "no account" is a fact about the check, not an indicator, so it is counted in the
  event's comment and never exported. Nothing is pushed to IDS (`to_ids` false everywhere) and the threat level
  is 4, undefined: Anveshana reports what a source said, and does not decide whether a subject is malicious.
- Every (type, category) pair is from MISP's own vocabulary, and the event carries the run's date and a stable
  UUID derived from the case, so re-exporting the same run produces the same event.

**Measured, not claimed.** `docs/interop/cases/` holds five real recorded runs (two handles, a domain, an IP and
an address), `node tests/misp.mjs` rebuilds the events from them and fails when the committed
`docs/interop/misp-events.jsonl` is stale, and `python scripts/check_misp_export.py --require` asks PyMISP to
parse each event, read every attribute back with type, category and value intact, and check each pair against
MISP's `describeTypes.json` matrix: **5 events, 26 attributes, zero failures**. `--require` exits 2 when PyMISP is
absent rather than passing unmeasured.

This is validation against MISP's library and type matrix, not an import into a live MISP instance: MISP needs a
server and none runs here. When one is available the import is the next step and this paragraph changes with it.

## Where this sits beside the incumbents

theHarvester, SpiderFoot and Maltego already do OSINT collection, and this does not replace them. Anveshana sits
beside them for the case where someone wants an answer in a browser tab with no install, no key and no account:
one input, twenty keyless sources, and every line carrying the URL, HTTP status, round-trip time and timestamp it
came from, so a finding can be checked instead of believed. What it publishes that they do not: username recall
82.4% -> 100% and accuracy 95.0% -> 100% over 120 checks, 48 of them scoreable, after the profile-page fallback (ACCURACY.md), a
hash-chained case report, and a MISP event per run that PyMISP parses.

## What it will not do

These are scope decisions, not disclaimers:

- **No leaked or breached database.** The only breach data is HIBP's free catalogue endpoint, which is domain-level.
  Per-mailbox exposure needs HIBP's paid API, so it is not here.
- **No scraping of services that forbid it.** Truecaller and every "number tracker" are out by name.
- **No private or login-gated data.** Nothing here needs an account anywhere, including yours.
- **No paid API.** If a source wants a key or a card, it is out.
- **No invented values.** Where a source does not answer, the sheet says so and names the reason.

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

Deploy by serving the directory from any static host. GitHub Pages, Cloudflare Pages and Netlify all work as-is;
there is nothing to build and nothing to configure.

To check every module against live sources:

```bash
npm install
npm test
```

That prints the sections each module produced, the number of source requests, and writes `/tmp/anveshana-live.json`.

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
The complaint clusters in the existing tools, read from their issue trackers, and what answers them here: [COMPARISON.md](COMPARISON.md).

## Licence

MIT. See [LICENSE](LICENSE).
