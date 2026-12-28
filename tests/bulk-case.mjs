// A list becomes one case: every section of every subject, in one SHA-256
// chain, and the case renders to the same self-verifying report the browser
// exports. This checks the chain from the file rather than from the code that
// wrote it, so a broken writer cannot pass by agreeing with itself.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { canonical, chainHash } from '../assets/core/hash.js';

const dir = mkdtempSync(join(tmpdir(), 'anveshana-bulkcase-'));
const list = join(dir, 'list.txt');
writeFileSync(list, 'torvalds\n8.8.8.8\n');

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const caseFile = join(dir, 'case.json');
let out = '';
try {
  out = execFileSync('node', ['bin/anveshana.mjs', 'bulk', list, '--out', join(dir, 'out'), '--case', caseFile],
    { encoding: 'utf8', timeout: 180000 });
} catch (err) {
  out = String(err.stdout || '') + String(err.stderr || '');
}
check('the bulk run writes a case file', existsSync(caseFile), out.trim().split('\n').slice(-2)[0]);

const doc = JSON.parse(readFileSync(caseFile, 'utf8'));
const c = doc.case || {};
const sections = (c.items || []).length;
check('the case carries every section of every subject', sections >= 2, `${sections} items from 2 subjects`);
check('the case names the run it came from', /subjects from/.test(c.subject || ''), c.subject);
check('items are numbered from one, in order', (c.items || []).every((it, i) => it.seq === i + 1));
check('the findings are in the chain, not left outside it',
  (c.items || []).some((it) => it.module === 'findings'),
  (c.items || []).filter((it) => it.module === 'findings').map((it) => it.query).join(','));
check('each item records the subject it came from',
  (c.items || []).every((it) => it.query === 'torvalds' || it.query === '8.8.8.8'));

// Recompute the chain the way a reader would: from the stored items only.
const verify = async (items) => {
  let prev = null;
  for (const it of items) {
    const body = { seq: it.seq, module: it.module, title: it.title, verdict: it.verdict, summary: it.summary,
      rows: it.rows, data: it.data, sources: it.sources, query: it.query, kind: it.kind, addedAt: it.addedAt };
    const expected = await chainHash(prev, JSON.parse(JSON.stringify(body)));
    if (expected !== it.hash || it.prevHash !== prev) return { ok: false, at: it.seq };
    prev = it.hash;
  }
  return { ok: true, head: prev };
};

const clean = await verify(c.items || []);
check('the chain verifies from the file alone', clean.ok, clean.ok ? `head ${String(clean.head).slice(0, 16)}` : `broken at ${clean.at}`);
check('the recorded head is the last hash', clean.head === c.head);

const tampered = JSON.parse(JSON.stringify(c.items || []));
if (tampered.length) tampered[0].summary = 'edited after the fact';
const broken = await verify(tampered);
check('editing one item breaks the chain at that item', !broken.ok && broken.at === 1, broken.ok ? 'not detected' : `broken at ${broken.at}`);

// The report has to carry the verifier, not just the data.
let htmlOut = '';
try {
  htmlOut = execFileSync('node', ['bin/anveshana.mjs', 'case', caseFile, '--html', join(dir, 'report.html')],
    { encoding: 'utf8', timeout: 60000 });
} catch (err) {
  htmlOut = String(err.stdout || '') + String(err.stderr || '');
}
const html = existsSync(join(dir, 'report.html')) ? readFileSync(join(dir, 'report.html'), 'utf8') : '';
check('the case renders to an HTML report', html.length > 5000, `${html.length} bytes`);
check('the report can verify itself without the tool', /id="verify-report"/.test(html) && /id="anveshana-case"/.test(html));
const embedded = /<script type="application\/json" id="anveshana-case">([\s\S]*?)<\/script>/.exec(html);
let embeddedCase = null;
try { embeddedCase = embedded ? JSON.parse(embedded[1]) : null; } catch { embeddedCase = null; }
check('the embedded case parses and is the same case', embeddedCase && embeddedCase.case && embeddedCase.case.items.length === sections,
  embeddedCase ? `${embeddedCase.case.items.length} items` : 'unparseable');

// One MISP event per subject, from the case rather than from a single run.
let mispOut = '';
try {
  mispOut = execFileSync('node', ['bin/anveshana.mjs', 'case', caseFile, '--html', join(dir, 'r2.html'), '--misp', join(dir, 'misp.json')],
    { encoding: 'utf8', timeout: 60000 });
} catch (err) {
  mispOut = String(err.stdout || '') + String(err.stderr || '');
}
const mispPath = join(dir, 'misp.json');
const misp = existsSync(mispPath) ? JSON.parse(readFileSync(mispPath, 'utf8')) : null;
const events = misp ? (Array.isArray(misp) ? misp : [misp]) : [];
const attrs = events.reduce((n, e) => n + ((e.Event && e.Event.Attribute) || []).length, 0);
check('the case exports one MISP event per subject', events.length === 2, `${events.length} events, ${attrs} attributes`);
check('each event carries the subject it is about',
  events.every((e) => e.Event && e.Event.Attribute && e.Event.Attribute.some((a) => a.value === 'torvalds' || a.value === '8.8.8.8')));

// The report's source table has to say "no answer" and "from cache" rather than
// printing 0 in a column headed Status, and 0 ms for an answer that never crossed
// the network. Both were numbers where a sentence belongs.
import { buildReportHTML } from '../assets/core/report.js';
const rendered = buildReportHTML({
  id: 'c', name: 't', subject: 'example.com', createdAt: 't', updatedAt: 't', head: null,
  items: [{
    id: 'item-1', seq: 1, module: 'dns-mail', title: 'Mail records', verdict: 'ok', summary: 's',
    rows: [], data: null, query: 'example.com', kind: 'domain', addedAt: 't',
    sources: [
      { url: 'https://a.example/x', status: 200, ms: 41, at: 't' },
      { url: 'https://b.example/y', status: 0, ms: 900, at: 't', error: 'timeout after 9000ms' },
      { url: 'https://c.example/z', status: 200, ms: 0, at: 't', cached: true },
      { url: 'https://d.example/w', status: 429, ms: 10, at: 't', refused: true }
    ]
  }]
}, { ok: true, head: null, count: 1 });
check('a source that never answered is not printed as status 0', /no answer/.test(rendered) && !/<td class="mono">0<\/td>/.test(rendered));
check('a cached answer says from cache, not 0 ms', /from cache/.test(rendered));
check('a refused source says refused', /refused/.test(rendered));

console.log(`\n${pass}/${pass + fail} bulk-case checks passed`);
process.exit(fail ? 1 : 0);
