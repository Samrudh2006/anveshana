// Anveshana - UI. Runs the modules, renders evidence sheets, keeps the case.
import { detect, describeKind } from './core/detect.js';
import { runDomain } from './core/domain.js';
import { runEmail } from './core/email.js';
import { runPhone } from './core/phone.js';
import { runUsername } from './core/username.js';
import { runImage } from './core/exif.js';
import { ipGeo, reverseDns, shodanObserved, prefixOverview } from './core/ip.js';
import { rdapIp, rdapAsn } from './core/rdap.js';
import { claimValidation } from './core/claims.js';
import { runHeaders } from './core/headers.js';
import * as store from './core/case.js';
import { buildReportHTML, buildReportJSON, download } from './core/report.js?v=13';
import { analyse } from './core/findings.js?v=8a8d8507';
import { notChecked, reliabilityLine } from './core/reliability.js';
import { sourceLedger, sourceRows, sourceSummary } from './core/sources.js';
import { shortHash } from './core/hash.js';

const $ = (sel, root = document) => root.querySelector(sel);
// The markup and this script are cached separately and Pages serves the page with
// max-age=600, so a returning reader can run today's script against yesterday's
// markup. Every control is reached through a lookup that skips a missing element:
// a hint that is not there is not worth throwing a whole lookup away for.
const hintEl = () => $('#hint') || { textContent: '', hidden: false, setAttribute() {}, removeAttribute() {} };
const app = { sections: [], query: '', kind: null, running: false };

function esc(v) {
  return String(v == null ? '' : v)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function verdictLabel(v) {
  return { ok: 'found', note: 'note', warn: 'attention', risk: 'risk', error: 'failed' }[v] || v;
}

function sectionHTML(s) {
  const rows = (s.rows || []).map((r) => `
    <div class="row ${r.block ? 'block' : ''}">
      <dt>${esc(r.label)}</dt>
      <dd class="${r.mono ? 'mono' : ''} ${r.verdict ? `v-${esc(r.verdict)}` : ''}">${r.link
        ? `<a href="${esc(r.link)}" target="_blank" rel="noreferrer noopener">${esc(r.value)}</a>`
        : esc(r.value).replace(/\n/g, '<br>')}${r.note ? `<span class="note">${esc(r.note)}</span>` : ''}</dd>
    </div>`).join('');
  const sources = (s.sources || []).map((src) => `
    <tr>
      <td class="mono"><a href="${esc(src.url)}" target="_blank" rel="noreferrer noopener">${esc(src.url.replace(/^https?:\/\//, ''))}</a>${src.note ? `<span class="note">${esc(src.note)}</span>` : ''}${src.error ? `<span class="note err">${esc(src.error)}</span>` : ''}</td>
      <td class="mono">${esc(src.status)}</td>
      <td class="mono">${esc(src.ms)}ms</td>
      <td class="mono">${esc((src.at || '').slice(11, 19))}</td>
    </tr>`).join('');
  return `
  <article class="sheet" data-section="${esc(s.id)}">
    <header class="sheet-head">
      <h2>${esc(s.title)}</h2>
      <span class="tag ${esc(s.verdict)}">${esc(verdictLabel(s.verdict))}</span>
    </header>
    <p class="sheet-summary">${esc(s.summary)}</p>
    ${rows ? `<dl class="rows">${rows}</dl>` : ''}
    <footer class="sheet-foot">
      <button class="ghost" data-add="${esc(s.id)}">Add to case</button>
      ${sources || s.data ? `<details class="raw"><summary>Sources${sources ? ` (${(s.sources || []).length})` : ''} and raw data</summary>
        ${sources ? `<table class="src"><thead><tr><th>Request</th><th>Status</th><th>Time</th><th>At</th></tr></thead><tbody>${sources}</tbody></table>` : ''}
        <pre>${esc(JSON.stringify(s.data, null, 2))}</pre>
      </details>` : ''}
    </footer>
  </article>`;
}

function pendingHTML(label) {
  return `<article class="sheet pending"><header class="sheet-head"><h2>${esc(label)}</h2><span class="tag running">running</span></header><p class="sheet-summary">Requesting public sources...</p></article>`;
}

function railHTML() {
  const id = store.currentCaseId();
  const c = id ? store.getCase(id) : null;
  if (!c) {
    return `
      <h3>Case workspace</h3>
      <p class="rail-note">No case open. A case keeps the evidence you add, in this browser only, and hashes it into a chain you can verify and export.</p>
      <label class="field"><span>Case name</span><input id="new-case-name" placeholder="e.g. Acme phishing domain" autocomplete="off"></label>
      <button class="solid" id="new-case">Open a case</button>`;
  }
  return `
    <h3>${esc(c.name)}</h3>
    <p class="rail-note">${esc(c.subject || 'No subject recorded')}</p>
    <dl class="rail-stats">
      <div><dt>Items</dt><dd>${c.items.length}</dd></div>
      <div><dt>Chain head</dt><dd class="mono">${esc(shortHash(c.head, 10) || 'empty')}</dd></div>
    </dl>
    <button class="solid" data-route="#/case/${esc(c.id)}">Open case</button>
    <button class="ghost" id="add-all">Add all results</button>
    <button class="ghost" id="export-html">Download report (HTML)</button>
    <button class="ghost" id="export-json">Download case (JSON)</button>
    <button class="ghost" id="verify">Verify chain</button>
    <p class="rail-note small" id="verify-out"></p>`;
}

function renderRail() {
  const rail = $('#rail');
  if (!rail) return; // the case view has no rail of its own
  rail.innerHTML = railHTML();
}

function renderResults() {
  const host = $('#results');
  if (!host) return; // a lookup finished after the reader moved to the case view
  if (!app.sections.length && !app.running) {
    host.innerHTML = `
      <div class="intro">
        <p class="kicker">Evidence workspace &middot; twenty-four keyless endpoints</p>
        <h1>One input.<br>Every public record.</h1>
        <p>Paste a domain, an email address, a phone number, an IP address or a handle, or drop a file: a .txt or .csv list of
        subjects runs them one at a time, and an image is read for its metadata.
        Each module talks straight to the public source and keeps the URL, status and timestamp it came from, so a finding
        can be checked rather than believed.</p>
        <ul class="kinds">
          <li><b>Domain</b> DNS, mail posture, DNSSEC, certificate transparency, registration, hosting</li>
          <li><b>Email</b> MX, SPF, DMARC, DKIM, Gravatar, Keybase, PGP, GitHub commits, breach catalogue</li>
          <li><b>Phone</b> numbering plan, line type, validity, and what no public source can tell you</li>
          <li><b>IP</b> network owner, geolocation, reverse DNS, passive ports</li>
          <li><b>Handle</b> existence on every service that answers without a key</li>
          <li><b>Image</b> camera, capture time, coordinates, SHA-256 of the file</li>
        </ul>
        <p class="claim-note">Every run also includes the claim validator: the fields a "full report" site prints
        (IMEI, MAC address, owner address, tower locations, personality) with the reason none of them can be derived
        from the input.</p>
        <p class="measured">The handle module is measured, not asserted: <b>100% precision, 100% recall</b> over 59
        scored checks of 144, where the tool's answer comes from each service's API and the ground truth comes from that
        service's own profile page, fetched separately. <a href="https://github.com/Samrudh2006/anveshana/blob/main/ACCURACY.md" target="_blank" rel="noopener">ACCURACY.md</a></p>
      </div>`;
    return;
  }
  // Render one sheet per section id, whatever races happened while they arrived.
  const seen = new Set();
  const unique = app.sections.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
  host.innerHTML = runLine(unique) + unique.map(sectionHTML).join('');
}

// What the run as a whole says, built only from verdicts the sections already
// carry. It never asserts anything a section did not: if every section listed
// data and none concluded, the line says that instead of inventing a judgement.
function runLine(sections) {
  if (!sections.length) return '';
  // "ok" here means the source answered, not that the tool concluded anything.
  // Only warn and risk carry a judgement; note is a listing; error is a check
  // that could not be made. The line reports those four counts and nothing else.
  const raised = sections.filter((s) => ['warn', 'risk'].includes(s.verdict) && !(s.id && /:findings$/.test(s.id)));
  const answered = sections.filter((s) => s.verdict === 'ok' && !(s.id && /:findings$/.test(s.id)));
  const listed = sections.filter((s) => s.verdict === 'note');
  const failed = sections.filter((s) => s.verdict === 'error');
  const findingSection = sections.find((s) => s.id && /:findings$/.test(s.id));
  const findings = findingSection ? (findingSection.rows || []).length : 0;

  const parts = [];
  parts.push(findings ? `${findings} finding${findings === 1 ? '' : 's'}` : 'no findings');
  if (raised.length) parts.push(`${raised.length} section${raised.length === 1 ? '' : 's'} raised something to look at`);
  if (answered.length) parts.push(`${answered.length} answered`);
  if (listed.length) parts.push(`${listed.length} listed data only`);
  if (failed.length) parts.push(`${failed.length} could not be checked`);
  if (!raised.length && !failed.length && !findings) {
    parts.push('nothing here is a verdict on the subject');
  }

  const tone = failed.length ? 'warn' : (findings || raised.length ? 'warn' : 'note');
  return `<p class="run-line ${tone}">${esc(parts.join(' · '))}</p>`;
}


const KINDS = ['domain', 'email', 'phone', 'ip', 'asn', 'username', 'headers'];

// One place that knows which modules a kind runs, shared by a single lookup and
// by a pasted list, so the two cannot drift apart.
async function collectFor(kind, value, raw, emit) {
  if (kind === 'domain') return runDomain(value, { emit });
  if (kind === 'email') return runEmail(value, { emit });
  if (kind === 'phone') return runPhone(value, { emit });
  if (kind === 'ip') {
    const [geo, prefix, ptr, ports, reg] = await Promise.all([ipGeo(value), prefixOverview(value), reverseDns(value), shodanObserved(value), rdapIp(value)]);
    emit(geo); emit(prefix); emit(ptr); emit(ports); emit(reg);
    return;
  }
  if (kind === 'asn') { emit(await rdapAsn(value)); return; }
  if (kind === 'username') { const result = await runUsername(value, { emit }); (result || []).forEach(emit); return; }
  if (kind === 'headers') return runHeaders(raw, { emit });
}

// A pasted list, the same shape the CLI's bulk command takes. One subject at a
// time in this tab: the browser is doing the work for a person watching, and
// firing six subjects at once at keyless services is how accounts get flagged.
async function runMany(values) {
  const myRun = ++runToken;
  app.sections = [];
  app.kind = 'bulk';
  app.query = `${values.length} subjects`;
  app.running = true;
  hintEl().textContent = `Reading ${values.length} subjects, one at a time`;
  renderResults();
  renderRail();

  const rows = [];
  const all = [];
  // Every check that did not run, so the list summary can name the sources that
  // refused instead of leaving "0 findings" to stand for "nothing is there".
  const gaps = [];
  app.bulkKinds = {};
  for (const raw of values) {
    if (myRun !== runToken) return;
    const d = detect(raw);
    if (!KINDS.includes(d.kind)) {
      rows.push({ subject: raw, kind: d.kind || 'unknown', sections: 0, findings: 0, worst: 'skipped' });
      continue;
    }
    const mine = [];
    try {
      await collectFor(d.kind, d.value, raw, (section) => { if (myRun === runToken) mine.push(section); });
    } catch (err) {
      mine.push({ id: 'error', title: 'Run failed', verdict: 'error', summary: String((err && err.message) || err), rows: [], sources: [] });
    }
    app.bulkKinds[d.value] = d.kind;
    const findings = analyse({ subject: d.value, sections: mine });
    for (const section of mine) {
      all.push({ ...section, id: `${d.value}:${section.id}`, title: `${d.value} - ${section.title}` });
    }
    if (findings.length) {
      all.push({
        id: `${d.value}:findings`,
        title: `${d.value} - Findings`,
        verdict: findings.some((f) => f.severity === 'high') ? 'warn' : 'ok',
        summary: `${findings.length} finding(s) from ${mine.length} section(s)`,
        rows: findings.map((f) => ({ label: f.severity, value: f.title, note: `${f.id} - ${f.why}` })),
        data: findings,
        sources: []
      });
    }
    const errors = mine.filter((x) => x.verdict === 'error').length;
    const missing = notChecked(mine);
    for (const gap of missing) gaps.push({ subject: d.value, ...gap });
    rows.push({ subject: d.value, kind: d.kind, sections: mine.length, findings: findings.length,
      missing: missing.length, gapText: missing.map((g) => `${g.source} (${g.reason})`).join('; '),
      worst: findings.length ? findings[0].severity : (errors ? 'error' : '-') });
  }
  if (myRun !== runToken) return;
  const ran = rows.filter((r) => r.sections > 0).length;
  const gapLine = reliabilityLine(gaps, { subjects: rows.length });
  app.sections = [{
    id: 'bulk-summary',
    title: 'List summary',
    // A green tag over a line that says checks did not run would be the same
    // quiet-guard mistake in the markup: the sheet is not "ok" if a source
    // refused, whatever the findings count says.
    verdict: rows.some((r) => r.worst === 'high' || r.worst === 'error') || gaps.length ? 'warn' : 'ok',
    summary: `${ran} of ${rows.length} subjects run` +
      (gapLine ? `. ${gapLine.charAt(0).toUpperCase()}${gapLine.slice(1)}` : ''),
    rows: rows.map((r) => ({
      label: r.subject,
      value: `${r.kind}, ${r.sections} sections, ${r.findings} finding(s)` +
        (r.missing ? `, ${r.missing} could not be checked` : ''),
      note: r.worst === '-' ? '' : r.worst
    })),
    data: rows,
    sources: []
  }, ...all];
  emitLedger(all);
  app.running = false;
  hintEl().textContent = `${rows.filter((r) => r.sections > 0).length} of ${rows.length} subjects run. Add the sheets you want to the case.`;
  renderResults();
  renderRail();
}

// One sheet per run, built from every source the sections recorded. It is not a
// score: an answered source says nothing about whether the module read it right.
function emitLedger(sections) {
  const ledger = sourceLedger(sections);
  if (!ledger.total) return;
  app.sections.push({
    id: 'run-sources',
    title: 'Sources asked',
    verdict: ledger.failed.length ? 'warn' : 'ok',
    summary: sourceSummary(ledger),
    rows: sourceRows(ledger),
    data: ledger,
    sources: []
  });
}

let runToken = 0;
async function runLookup(raw) {
  const myRun = ++runToken;
  const d = detect(raw);
  if (d.kind === 'empty') return;
  app.sections = [];
  app.query = d.kind === 'headers' ? 'pasted headers' : d.value;
  app.kind = d.kind;
  app.running = true;
  hintEl().textContent = `Reading this as ${describeKind(d.kind)}: ${d.value}`;
  renderResults();
  renderRail();

  const seen = new Set();
  const emit = (section) => {
    // Only the newest run may write. A superseded run stops here, so its late
    // sections cannot land in the new run's results.
    if (myRun !== runToken) return;
    if (seen.has(section.id)) return;
    seen.add(section.id);
    app.sections.push(section);
    renderResults();
  };

  if (!KINDS.includes(d.kind)) {
    hintEl().textContent = 'That does not look like a domain, email, phone number, IP or handle. Drop an image, or check the spelling.';
    app.running = false;
    renderResults();
    return;
  }

  try {
    await collectFor(d.kind, d.value, raw, emit);
  } catch (err) {
    emit({ id: 'error', title: 'Run failed', verdict: 'error', summary: String(err && err.message || err), rows: [], data: null, sources: [] });
  }
  if (myRun !== runToken) return;
  // What the collected rows mean, by named rules, before the raw sheets.
  const findings = analyse({ subject: d.value, sections: app.sections });
  if (findings.length) {
    const worst = findings.some((f) => f.severity === 'high') ? 'warn' : 'ok';
    emit({
      id: 'findings',
      title: 'Findings',
      verdict: worst,
      summary: `${findings.length} finding(s) from ${app.sections.length} section(s). ` +
        'high: nothing in DNS contradicts someone claiming to be this subject; ' +
        'medium: a control is missing or weaker than it looks, or something is exposed; ' +
        'low: a hardening gap, or a fact that changes how the rest should be read; ' +
        'info: context, not a weakness.',
      rows: findings.map((f) => ({ label: f.severity, value: f.title, note: `${f.id} - ${f.why}` })),
      data: findings,
      sources: []
    });
  }
  const claims = claimValidation(d.kind);
  if (claims) emit(claims);
  // Last, so it can see every source the run touched: one row per endpoint, the
  // ones that did not answer first.
  emitLedger(app.sections.filter((s) => s.id !== 'run-sources'));
  app.running = false;
  renderResults();
  renderRail();
}

// A case file made on the command line opens here, with its chain checked
// before it is stored: an imported case that cannot verify is not silently
// accepted, it says so and nothing is written.
async function importCaseFile(file) {
  try {
    const text = await file.text();
    const doc = JSON.parse(text);
    const c = doc.case || doc;
    // A file with no items verifies trivially - verifyChain returns ok over zero
    // items - so "chain verified" on an empty case would be a pass on nothing.
    if (!c || !Array.isArray(c.items)) {
      hintEl().textContent = 'That is not an Anveshana case file: it has no case.items. Nothing was imported.';
      return;
    }
    if (!c.items.length) {
      hintEl().textContent = 'That case file has no items in it, so there is nothing to open. Nothing was imported.';
      return;
    }
    const v = await store.verifyChain(c);
    if (!v.ok) {
      hintEl().textContent = `That case file does not verify: the chain breaks at item ${v.checked}. Nothing was imported.`;
      return;
    }
    store.importCase(doc);
    location.hash = `#/case/${c.id}`;
    renderRail();
    hintEl().textContent = `Opened ${c.items.length} item(s) from ${file.name}; chain verified.`;
  } catch (err) {
    hintEl().textContent = `Could not read that case file: ${(err && err.message) || err}`;
  }
}

// A list of subjects is the file people actually have: a column of handles from a
// spreadsheet, one per line. Anything that is not JSON and not an image used to go
// to the image reader, which answered a question nobody asked.
async function runListFile(file) {
  try {
    const text = await file.text();
    const lines = text.split(/\r?\n/).map((l) => l.trim())
      .filter(Boolean).filter((l) => !l.startsWith('#'));
    if (!lines.length) {
      hintEl().textContent = `${file.name} has no subjects in it - one per line, blank lines and # comments ignored.`;
      return;
    }
    await runMany(lines);
  } catch (err) {
    hintEl().textContent = `Could not read that list: ${(err && err.message) || err}`;
  }
}

async function runFile(file) {
  app.sections = [];
  app.query = file.name;
  app.kind = 'image';
  app.running = true;
  hintEl().textContent = `Reading metadata from ${file.name}`;
  renderResults();
  try {
    await runImage(file, { emit: (s) => { app.sections.push(s); renderResults(); } });
  } catch (err) {
    app.sections.push({ id: 'error', title: 'Image failed', verdict: 'error', summary: String(err && err.message || err), rows: [], data: null, sources: [] });
  }
  app.running = false;
  renderResults();
  renderRail();
}

function ensureCase() {
  const id = store.currentCaseId();
  if (id && store.getCase(id)) return id;
  const name = ($('#new-case-name') && $('#new-case-name').value.trim()) || (app.query ? `Case: ${app.query}` : `Case ${new Date().toISOString().slice(0, 10)}`);
  const c = store.createCase(name, app.query || '');
  return c.id;
}

async function addSection(sectionId) {
  const section = app.sections.find((s) => s.id === sectionId);
  if (!section) return;
  const id = ensureCase();
  await store.addItem(id, { query: app.query, kind: app.kind, section });
  renderRail();
  flash(`Added "${section.title}" to the case.`);
}

function flash(message) {
  const el = $('#flash');
  el.textContent = message;
  el.classList.add('show');
  clearTimeout(flash.timer);
  flash.timer = setTimeout(() => el.classList.remove('show'), 3200);
}

function renderCase(id) {
  const c = store.getCase(id);
  if (!c) { location.hash = '#/'; return; }
  const items = c.items.map((i) => `
    <tr>
      <td class="mono">${esc(i.seq)}</td>
      <td><strong>${esc(i.title)}</strong><span class="note">${esc(i.summary)}</span></td>
      <td><span class="tag ${esc(i.verdict)}">${esc(verdictLabel(i.verdict))}</span></td>
      <td class="mono">${esc(i.query)}</td>
      <td class="mono">${esc((i.addedAt || '').replace('T', ' ').slice(0, 19))}</td>
      <td class="mono" title="${esc(i.hash)}">${esc(shortHash(i.hash, 10))}</td>
      <td><button class="ghost tiny" data-remove="${esc(i.id)}">remove</button></td>
    </tr>`).join('');
  $('#view').innerHTML = `
    <div class="case-view">
      <div class="case-head">
        <div>
          <p class="kicker">Case</p>
          <h1>${esc(c.name)}</h1>
          <p class="rail-note">${esc(c.subject || 'No subject recorded')} &middot; opened ${esc(c.createdAt ? c.createdAt.slice(0, 16).replace('T', ' ') : 'date not recorded')}</p>
        </div>
        <div class="case-actions">
          <button class="solid" id="export-html">Download report (HTML)</button>
          <button class="ghost" id="export-json">Download case (JSON)</button>
          <button class="ghost" id="verify">Verify chain</button>
          <button class="ghost" id="rename">Rename</button>
          <button class="ghost danger" id="delete-case">Delete case</button>
        </div>
      </div>
      <p class="rail-note small" id="verify-out"></p>
      ${c.items.length ? `<table class="case-table"><thead><tr><th>#</th><th>Evidence</th><th>Verdict</th><th>Query</th><th>Recorded</th><th>Hash</th><th></th></tr></thead><tbody>${items}</tbody></table>`
        : '<p class="rail-note">No evidence yet. Run a lookup and add the sheets you want to keep.</p>'}
      <p class="rail-note small">Chain head <span class="mono">${esc(c.head || 'empty')}</span></p>
    </div>`;
  const railBox = $('#rail');
  if (railBox) railBox.innerHTML = `
    <h3>About this case</h3>
    <p class="rail-note">Each item is hashed with SHA-256 and chained to the one before it. Editing any field breaks every hash after it, which is what the verify button checks.</p>
    <button class="solid" data-route="#/">Back to the tool</button>`;
  wireCaseButtons(c);
}

function wireCaseButtons(c) {
  const html = $('#view');
  const on = (sel, fn) => { const el = $(sel, html); if (el) el.addEventListener('click', fn); };
  on('#export-html', async () => {
    const verification = await store.verifyChain(c);
    download(`${slug(c.name)}-report.html`, buildReportHTML(c, verification), 'text/html;charset=utf-8');
  });
  on('#export-json', () => download(`${slug(c.name)}-case.json`, buildReportJSON(c), 'application/json'));
  on('#verify', async () => {
    const v = await store.verifyChain(c);
    $('#verify-out').textContent = v.ok
      ? `Chain intact: ${v.checked} items verified, head ${shortHash(c.head, 16)}.`
      : `Chain broken at item ${v.checked}. The case was edited outside the tool.`;
  });
  on('#rename', () => {
    const name = prompt('Case name', c.name);
    if (name) { store.renameCase(c.id, name.trim()); renderCase(c.id); }
  });
  on('#delete-case', () => {
    if (confirm(`Delete "${c.name}" and its ${c.items.length} items? This cannot be undone.`)) {
      store.deleteCase(c.id);
      location.hash = '#/';
    }
  });
  html.querySelectorAll('[data-remove]').forEach((btn) => btn.addEventListener('click', async () => {
    await store.removeItem(c.id, btn.getAttribute('data-remove'));
    renderCase(c.id);
  }));
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'case';
}

function renderFacts() {
  $('#view').innerHTML = `
    <div class="case-view facts">
      <p class="kicker">Facts</p>
      <h1>Measured, not claimed</h1>
      <p>Every number here was produced by running the tool, not estimated.</p>
      <table class="case-table">
        <thead><tr><th>Fact</th><th>Value</th><th>How it was measured</th></tr></thead>
        <tbody>
          <tr><td>Modules</td><td class="mono">6</td><td>domain, email, phone, IP, handle, image</td></tr>
          <tr><td>Public sources queried</td><td class="mono">14</td><td>two DNS-over-HTTPS resolvers, RDAP, Cert Spotter, Shodan InternetDB, ipwho.is, Gravatar, Keybase, keys.openpgp.org, HIBP, GitHub, npm, Bluesky, Stack Exchange</td></tr>
          <tr><td>Handle services checked per run</td><td class="mono">10</td><td>the services whose public APIs answer without a key</td></tr>
          <tr><td>DNS record types read</td><td class="mono">9</td><td>A, AAAA, CNAME, MX, NS, TXT, SOA, CAA, DS and DNSKEY</td></tr>
          <tr><td>Requests per domain run</td><td class="mono" id="fact-requests">-</td><td>counted live below</td></tr>
          <tr><td>Data stored on a server</td><td class="mono">0 bytes</td><td>every lookup runs in your browser; there is no backend</td></tr>
          <tr><td>Paid APIs used</td><td class="mono">0</td><td>no key, no account, no billing</td></tr>
          <tr><td>EXIF accuracy</td><td class="mono">not measured</td><td>the parser reads real files, but there is no fixture set with known-correct metadata</td></tr>
          <tr><td>Phone carrier and circle</td><td class="mono">not measured</td><td>no free public source after mobile number portability; the tool does not claim either</td></tr>
          <tr><td>Fingerprint accuracy</td><td class="mono">not measured</td><td>every detection shows the record it came from, but there is no ground-truth corpus to score it against</td></tr>
        </tbody>
      </table>
      <p class="rail-note">Last measured domain run: <span class="mono" id="fact-last">no run in this session</span></p>
      <h2>What this tool will not do</h2>
      <ul class="limits">
        <li>No leaked or breached database. The only breach data is HIBP's free catalogue endpoint, which is domain-level.</li>
        <li>No scraping of services whose terms forbid it, including Truecaller and any "number tracker".</li>
        <li>No private or login-gated data. Nothing here needs an account anywhere.</li>
        <li>No paid API. If a source needs a key or a card, it is out.</li>
      </ul>
    </div>`;
  if (app.sections.length) {
    const requests = app.sections.reduce((n, s) => n + (s.sources || []).length, 0);
    const el = $('#fact-requests');
    if (el) el.textContent = String(requests);
    const last = $('#fact-last');
    if (last) last.textContent = `${requests} requests for ${app.kind} ${app.query}`;
  }
}

function route() {
  const hash = location.hash || '#/';
  if (hash.startsWith('#/case/')) {
    renderCase(hash.replace('#/case/', ''));
    return;
  }
  if (hash === '#/facts') {
    renderFacts();
    return;
  }
  $('#view').innerHTML = `
    <section class="search">
      <form id="lookup" autocomplete="off">
        <input id="q" name="q" placeholder="domain, email, phone, IP or handle" spellcheck="false" aria-label="Subject">
        <button type="submit">Investigate</button>
      </form>
      <div class="examples" id="examples">
        <span class="examples-label">Or one click, a real input, a real run:</span>
        <button type="button" class="ghost tiny" data-example="example.com">a domain</button>
        <button type="button" class="ghost tiny" data-example="torvalds">a handle</button>
        <button type="button" class="ghost tiny" data-example="8.8.8.8">an IP</button>
        <button type="button" class="ghost tiny" data-example="someone@example.com">an email</button>
        <button type="button" class="ghost tiny" data-example="+911140000000">a phone</button>
      </div>
      <p class="hint" id="hint">Paste anything. The kind is detected, and only the modules that apply are run. Images: drop one on the box.</p>
      <div class="dropzone" id="drop">Drop an image to read its metadata, or a case file to open it, or <label for="file">choose a file<input type="file" id="file" accept="image/*,application/json"></label></div>
      <details class="dropzone paste" style="margin-top:12px">
        <summary>Paste email headers</summary>
        <textarea id="header-input" spellcheck="false" style="width:100%;min-height:130px;margin:10px 0;padding:10px;border:1px solid var(--line2);background:var(--card);color:inherit;font:12.5px/1.5 ui-monospace,Menlo,monospace" placeholder="Paste everything from the top of the message down to the first blank line. Received, Authentication-Results, DKIM-Signature, From, Return-Path and Reply-To are read."></textarea>
        <button class="ghost" id="analyse-headers">Analyse headers</button>
      </details>
    </section>
    <div class="layout">
      <div id="results" class="results"></div>
      <aside class="rail" id="rail"></aside>
    </div>`;
  app.sections = [];
  app.query = '';
  app.kind = null;
  app.running = false;
  wireTool();
  renderResults();
  renderRail();
}

function wireTool() {
  // A stranger with no account, no key and no file of their own should still get
  // one click that produces a real result from a real input. These run the real
  // engine on a public subject; nothing here is canned, and a run that finds
  // something is a better advert than one that finds nothing.
  document.querySelectorAll('[data-example]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const value = btn.getAttribute('data-example');
      const box = $('#q');
      if (box) box.value = value;
      runLookup(value);
    });
  });
  const form = $('#lookup');
  if (form) {
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const box = $('#q');
      // An empty Investigate used to return in silence, which reads as a broken
      // button. It now runs the worked example, and the box shows what it ran.
      const typed = box.value.trim();
      const value = typed || DEFAULT_SUBJECT;
      if (!typed) box.value = value;
      const lines = value.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
      if (lines.length > 1) runMany(lines); else runLookup(value);
    });
  }
  // The subject box is one line, so a pasted list would arrive flattened. Catch
  // the paste and run it as a list instead.
  const qBox = $('#q');
  if (qBox) qBox.addEventListener('paste', (e) => {
    const text = (e.clipboardData || window.clipboardData).getData('text') || '';
    const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    if (lines.length > 1) {
      e.preventDefault();
      qBox.value = `${lines.length} subjects`;
      runMany(lines);
    }
  });

  const file = $('#file');
  if (file) file.addEventListener('change', () => {
    const f = file.files[0];
    if (!f) return;
    if (/\.json$/i.test(f.name)) importCaseFile(f);
    else if (/\.(txt|csv|list)$/i.test(f.name)) runListFile(f);
    else runFile(f);
  });

  const analyse = $('#analyse-headers');
  if (analyse) analyse.addEventListener('click', () => {
    const text = $('#header-input').value;
    if (text.trim()) runLookup(text);
  });

  const drop = $('#drop');
  if (drop) {
    ['dragenter', 'dragover'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.add('over'); }));
    ['dragleave', 'drop'].forEach((ev) => drop.addEventListener(ev, (e) => { e.preventDefault(); drop.classList.remove('over'); }));
    drop.addEventListener('drop', (e) => {
      const f = e.dataTransfer.files && e.dataTransfer.files[0];
      if (!f) return;
      if (/\.json$/i.test(f.name)) importCaseFile(f); else runFile(f);
    });
  }

  const rail = $('#rail');
  rail.addEventListener('click', (e) => {
    const routeBtn = e.target.closest('[data-route]');
    if (routeBtn) { location.hash = routeBtn.getAttribute('data-route'); return; }
    if (e.target.id === 'new-case') {
      const name = $('#new-case-name').value.trim();
      store.createCase(name || `Case ${new Date().toISOString().slice(0, 10)}`, app.query || '');
      renderRail();
      flash('Case opened.');
      return;
    }
    if (e.target.id === 'add-all') { addAll(); return; }
    if (e.target.id === 'export-html' || e.target.id === 'export-json' || e.target.id === 'verify') {
      const id = store.currentCaseId();
      const c = id && store.getCase(id);
      if (!c) return;
      if (e.target.id === 'verify') {
        store.verifyChain(c).then((v) => {
          $('#verify-out').textContent = v.ok ? `Chain intact: ${v.checked} items.` : `Chain broken at item ${v.checked}.`;
        });
      } else if (e.target.id === 'export-html') {
        store.verifyChain(c).then((v) => download(`${slug(c.name)}-report.html`, buildReportHTML(c, v), 'text/html;charset=utf-8'));
      } else {
        download(`${slug(c.name)}-case.json`, buildReportJSON(c), 'application/json');
      }
    }
  });

  const results = $('#results');
  results.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-add]');
    if (btn) addSection(btn.getAttribute('data-add'));
  });
}

async function addAll() {
  const id = ensureCase();
  const seen = new Set();
  const unique = app.sections.filter((s) => (seen.has(s.id) ? false : (seen.add(s.id), true)));
  for (const s of unique) {
    // A list's sheets are tagged "<subject>:<section>", so each one files
    // against its own subject instead of the whole list.
    const split = String(s.id).indexOf(':');
    const query = split > 0 ? String(s.id).slice(0, split) : app.query;
    const kind = split > 0 ? (app.bulkKinds || {})[query] || app.kind : app.kind;
    await store.addItem(id, { query, kind, section: { ...s, id: split > 0 ? String(s.id).slice(split + 1) : s.id } });
  }
  renderRail();
  flash(`Added ${unique.length} sheets to the case.`);
}

// The subject an empty box runs. It is the worked example the landing page and
// the chips both show, so "Use now" on a blank box still produces a real lookup.
const DEFAULT_SUBJECT = 'example.com';

// A shareable link: ?q=<subject> runs the lookup on load.
function autoRun() {
  // The landing page's "Use now" form posts ?subject= and ?run=1; the app's own
  // links use ?q=. All three have to run. With ?run=1 and an empty subject - the
  // reader pressed Use now without typing - the console runs the worked example
  // rather than opening with nothing to look up, which is what a dead front door
  // looked like.
  const params = new URLSearchParams(location.search);
  const asked = (params.get('q') || params.get('subject') || '').trim();
  const q = asked || (params.has('run') ? DEFAULT_SUBJECT : '');
  if (!q) return;
  const input = document.getElementById('q');
  if (input) input.value = q;
  runLookup(q);
}

// Boot once: the module can be ready before or after DOMContentLoaded, and
// running both paths started every lookup twice.
// What the script needs the page to contain before it can connect anything. If a
// returning reader is running this script against yesterday's markup, these are
// gone, and the honest answer is to say so and ask for a reload rather than bind
// nothing and leave the page looking like it has dead controls.
const REQUIRED_MARKUP = ['#view', '#flash'];

function staleCopy(missing) {
  if (document.getElementById('stale-copy')) return;
  const box = document.createElement('div');
  box.id = 'stale-copy';
  box.setAttribute('role', 'alert');
  box.dataset.missing = missing.join(' ');
  box.style.cssText = 'margin:0;padding:14px 18px;background:var(--ink);color:var(--paper);font:14px/1.5 system-ui,-apple-system,sans-serif;display:flex;gap:12px;align-items:center;flex-wrap:wrap';
  const words = document.createElement('span');
  words.innerHTML = '<b>This page is an older cached copy.</b> The script is newer than the markup it expects, so the controls cannot connect. Reload to get the current page.';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.textContent = 'Reload';
  btn.style.cssText = 'padding:6px 12px;font:inherit;cursor:pointer;background:var(--paper);color:var(--ink);border:0';
  btn.addEventListener('click', () => location.reload());
  box.appendChild(words);
  box.appendChild(btn);
  document.body.prepend(box);
}

let booted = false;
function boot() {
  if (booted) return;
  booted = true;
  const missing = REQUIRED_MARKUP.filter((sel) => !$(sel));
  if (missing.length) { staleCopy(missing); return; }
  route();
  autoRun();
}

window.addEventListener('hashchange', route);
window.addEventListener('DOMContentLoaded', boot);
if (document.readyState !== 'loading') boot();
