// The source ledger: one row per endpoint a run asked, and a count that keeps
// "answered" apart from "asked and got nothing". Fixtures, because the point is
// the derivation; a live run cannot be made to refuse on demand.
import { sourceLedger, sourceRows, sourceSummary } from '../assets/core/sources.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const sections = [
  { id: 'dns-mail', title: 'Mail records', sources: [
    { url: 'https://cloudflare-dns.com/dns-query?name=example.com&type=MX', status: 200, ms: 41, at: '2026-12-28T12:00:00Z', note: 'Cloudflare DoH' },
    { url: 'https://dns.google/resolve?name=example.com&type=A', status: 500, ms: 900, error: 'HTTP 500', note: 'Google DoH' }
  ] },
  { id: 'ct', title: 'Certificate transparency', sources: [
    // The same endpoint, asked again for a different record set: one row, not two.
    { url: 'https://cloudflare-dns.com/dns-query?name=example.com&type=MX', status: 200, ms: 41, at: '2026-12-28T12:00:00Z', note: 'Cloudflare DoH' },
    { url: 'https://api.certspotter.com/v1/issuances?domain=example.com', status: 429, ms: 120, refused: true, note: 'Cert Spotter' }
  ] },
  { id: 'claims', title: 'Claims', sources: [] },
  null
];

const ledger = sourceLedger(sections);
check('one row per endpoint, not one per section', ledger.total === 3, `${ledger.total} rows`);
check('an endpoint asked twice appears once', ledger.all.filter((s) => s.host === 'cloudflare-dns.com').length === 1);
check('a 200 counts as answered', ledger.answered.some((s) => s.host === 'cloudflare-dns.com'));
check('a 500 does not count as answered', ledger.failed.some((s) => s.host === 'dns.google'));
check('a refusal does not count as answered', ledger.failed.some((s) => s.host === 'api.certspotter.com'));

// A 404 is the endpoint saying it has no record, which is an answer. Counting it
// as a broken source would call an ordinary "no such user" a failure.
const withAbsent = sourceLedger([{ id: 'x', sources: [
  { url: 'https://dev.to/api/users/by_username?url=nobody', status: 404, ms: 100 },
  { url: 'https://lichess.org/api/user/nobody', status: 429, ms: 90, refused: true }
] }]);
check('a 404 is counted as an answer, not a failure', withAbsent.absent.length === 1 && withAbsent.failed.length === 1, `${withAbsent.absent.length} absent / ${withAbsent.failed.length} failed`);
check('the summary separates "no record" from "did not answer"', /1 answered that they hold no record/.test(sourceSummary(withAbsent)) && /1 did not/.test(sourceSummary(withAbsent)), sourceSummary(withAbsent));
check('a no-record row says so and is not coloured as a failure',
  sourceRows(withAbsent).some((r) => /no record/.test(r.value) && r.verdict === 'note'),
  sourceRows(withAbsent).map((r) => `${r.value}=${r.verdict}`).join(' | '));
check('the slowest answer is an answer, not a failure', ledger.slowest && ledger.slowest.host === 'cloudflare-dns.com' && ledger.slowest.ms === 41, ledger.slowest && `${ledger.slowest.host} ${ledger.slowest.ms}`);

const summary = sourceSummary(ledger);
check('the summary separates answered from did not', /3 sources asked, 1 answered and 2 did not/.test(summary), summary);
check('the summary names the sources that did not answer', /dns\.google \(HTTP 500\)/.test(summary) && /api\.certspotter\.com/.test(summary), summary);
// The same service refusing two subjects the same way is one thing to know.
const twice = sourceLedger([
  { id: 'a', sources: [{ url: 'https://lichess.org/api/user/one', status: 429, refused: true }] },
  { id: 'b', sources: [{ url: 'https://lichess.org/api/user/two', status: 429, refused: true }] }
]);
check('one host refusing twice is named once', (sourceSummary(twice).match(/lichess\.org/g) || []).length === 1, sourceSummary(twice));
check('the summary says a non-answer is not evidence', /not evidence either way/.test(summary));

const rows = sourceRows(ledger);
check('the rows that did not answer come first', rows[0].verdict === 'error' && rows[rows.length - 1].verdict === 'ok', rows.map((r) => `${r.label}:${r.verdict}`).join(', '));
check('a row says which endpoint it was', rows.some((r) => /Cloudflare DoH/.test(r.note)));
check('a row links the URL it asked', rows.every((r) => typeof r.link === 'string' && r.link.startsWith('https://')));
// One DoH endpoint answers several record types, so the row has to say which.
const twoQueries = sourceRows(sourceLedger([{ id: 'x', sources: [
  { url: 'https://cloudflare-dns.com/dns-query?name=example.com&type=MX', status: 200, ms: 10 },
  { url: 'https://cloudflare-dns.com/dns-query?name=example.com&type=TXT', status: 200, ms: 12 }
] }]));
check('two record sets from one host read as two different rows',
  twoQueries.length === 2 && twoQueries[0].value !== twoQueries[1].value && /MX example\.com/.test(twoQueries.map((r) => r.value).join(' ')),
  twoQueries.map((r) => `${r.label}: ${r.value}`).join(' | '));
check('a cached answer says so', sourceRows(sourceLedger([{ id: 'x', sources: [{ url: 'https://a.example/x', status: 200, ms: 5, cached: true }] }]))[0].note.includes('from cache'));

const empty = sourceLedger([]);
check('a run that asked nothing says so rather than claiming success', /read what you gave it and nothing else/.test(sourceSummary(empty)), sourceSummary(empty));
check('no sections does not throw', empty.total === 0 && sourceRows(empty).length === 0);
check('a source without a URL is skipped', sourceLedger([{ id: 'x', sources: [{ status: 200 }] }]).total === 0);

const allOk = sourceLedger([{ id: 'x', sources: [{ url: 'https://a.example/x', status: 200, ms: 12 }] }]);
check('a clean run says every source answered', /1 source asked, 1 answered\./.test(sourceSummary(allOk)), sourceSummary(allOk));

console.log(`\n${pass}/${pass + fail} source ledger checks passed`);
process.exit(fail ? 1 : 0);
