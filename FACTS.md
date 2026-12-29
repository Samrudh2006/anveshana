# Facts

Numbers here were produced by running the tool on 24 December 2026, not estimated. Each row says how it was measured.

| Fact | Value | How it was measured |
| --- | --- | --- |
| Modules | 6 | the six the console lists and the landing page counts: domain, email, phone, IP, handle, image. An ASN lookup runs inside the IP module and is not counted separately. |
| Email-header analyser | 1 tool, not a module | reads the top of a message down to the first blank line and reports the Received chain, Authentication-Results, DKIM, SPF and DMARC; `node tests/headers.mjs`, 19 of 19 |
| Public endpoints queried | 24 | `grep -rhoE 'https://[a-z0-9.-]+' assets/` and keeping only endpoints the tool fetches from |
| API keys required | 0 | no request carries a key, a token or a cookie |
| Paid services used | 0 | every endpoint is free and keyless |
| DNS record types read | 10 | A, AAAA, CNAME, MX, NS, TXT, SOA, CAA, DS, DNSKEY |
| Resolvers cross-checked per domain | 2 | Cloudflare 1.1.1.1 and Google Public DNS |
| Handle lookup, median | 3.4 s | `tests/results/handle-run-cost-2026-12-28.json`: eight handles, one at a time, 14 services fetched concurrently |
| Handle lookup, slowest of eight | 5.6 s | same record; the 10 s per-request timeout was never reached |
| Handle services probed | 14 | `assets/core/username.js` SITES: every service whose public API answers without a key; `tests/results/services-probe.json` is the probe of all fourteen on both sides |
| Handle services checked per run | 12 | the services whose public APIs answer without a key, as of the accuracy run; two were added on 27 December and are not in that run |
| Source requests in a full test run | 54 | `npm test`, summed across domain, email, phone, handle and IP subjects |
| Case workspace browser checks | 16 of 16 | `node tests/browser.mjs`, real Chrome: lookup, add to case, open, verify chain, download the report |
| Header analyser checks | 19 of 19 | `node tests/headers.mjs` against four real messages stored in the repo: a 2002 corpus message and three January 2026 Apache list messages (pass, fail, none) |
| Bulk, six subjects, cold cache | 6.3 s at 1 at a time, 2.0 s at 2, 1.3 s at 4, 1.1 s at 6, 0.9 s at 8 | `node bin/anveshana.mjs bulk six.txt --no-cache --concurrency N`, 25 Dec 2026, two domains, two addresses, two handles |
| Wall time for that run | 2.8 s | `npm test`, same run |
| First-party code | 130,853 bytes | `cat index.html assets/style.css assets/app.js assets/core/*.js \| wc -c` |
| First-party JavaScript | 2,631 lines | `wc -l assets/core/*.js assets/app.js` |
| Total payload including vendored libraries | 458,233 bytes | adds `vendor/libphonenumber.min.js` (251,532) and `vendor/exifr.umd.js` (75,848) |
| Total payload gzipped | 128,363 bytes | `gzip -9` over the same set |
| Server-side storage | 0 bytes | there is no backend; cases live in the browser's local storage |
| Paid APIs, leaked databases, scraped services | 0 | see "What it will not do" in the README |
| EXIF accuracy | not measured | the parser reads real files, but there is no fixture set with known-correct metadata to score it against |
| Phone carrier and circle | not measured | no free public source after mobile number portability; the tool does not claim either |
| Domain fingerprint accuracy | not measured | each detection shows the record it came from, but there is no ground-truth corpus to score it |

## Reproduce

```bash
npm install
npm test
```

The run prints every section with its verdict and summary, every failed request, the request count and the elapsed
time, and writes the full result to `/tmp/anveshana-live.json`.

## What the live run showed on 24 December 2026

- `example.com`: 4 address records, 2 name servers, a null MX, `v=spf1 -all`, DMARC `p=reject`, zone signed, both
  resolvers in agreement, 16 certificates covering 2 names, RDAP registrar IANA, 13 ports observed by Shodan.
- `github.com`: 8 name servers, DMARC `p=quarantine`, SPF at 10 of its 10 allowed lookups, 75 certificates covering
  52 names (32 subdomains), registrar MarkMonitor, RDAP through the Verisign server.
- One email address: 4,389 GitHub commits authored with it, a Gravatar profile, no Keybase account, no published
  PGP key, 1,064 breaches in the HIBP catalogue checked for the domain.
- One Indian mobile number: valid, mobile, `+91 70137 78538`, national number `7013778538`, block `7013`.
- `8.8.8.8`: Google LLC, AS15169, `dns.google` as reverse name, 2 ports observed, network `NET-8-8-8-0-2` allocated
  28 December 2023.

Two modules hit rate limits during repeated runs (Cert Spotter allows 100 searches an hour per address, and GitHub's
unauthenticated commit search allows 10 requests a minute). Both say so in the sheet rather than returning nothing.

## Interoperability status

- **MISP export: measured, enforced in CI.** `--misp` writes one event per run; five real recorded runs are committed under `docs/interop/cases`, the events under `docs/interop/misp-events.jsonl`, and the `.github/workflows/interop.yml` job re-builds them and asks PyMISP to parse each one and check every attribute against MISP's `describeTypes.json` matrix: 5 events, 26 attributes, zero failures.
- **Not done:** an import into a live MISP instance. MISP needs a server, none runs in this environment, and no claim here says otherwise.
