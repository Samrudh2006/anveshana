// The report: one self-contained HTML file with the whole case, every source
// URL and timestamp, and the hash chain that proves nothing was edited after
// the fact.

function esc(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function rowsTable(rows) {
  if (!rows || !rows.length) return '<p class="empty">No rows.</p>';
  return `<table class="rows">${rows.map((r) => `
    <tr>
      <th>${esc(r.label)}</th>
      <td class="${r.mono ? 'mono' : ''}">${r.link ? `<a href="${esc(r.link)}" rel="noreferrer noopener" target="_blank">${esc(r.value)}</a>` : esc(r.value).replace(/\n/g, '<br>')}${r.note ? `<span class="note">${esc(r.note)}</span>` : ''}</td>
    </tr>`).join('')}</table>`;
}

// A source that never answered has status 0, and a report that prints "0" in a
// column headed Status reads like an HTTP status. It also prints "0 ms" for an
// answer that came from cache, which is a real zero but not a measurement of the
// network. Both are the same small lie: a number where a sentence belongs.
function statusText(source) {
  if (source.refused) return 'refused';
  if (typeof source.status !== 'number' || source.status === 0) return source.error ? 'no answer' : 'not recorded';
  return String(source.status);
}

function roundTrip(source) {
  if (source.cached) return 'from cache';
  if (typeof source.ms !== 'number') return 'not recorded';
  return `${source.ms} ms`;
}

function sourcesTable(sources) {
  if (!sources || !sources.length) return '<p class="empty">No external requests for this item.</p>';
  return `<table class="sources">
    <thead><tr><th>Source</th><th>Status</th><th>Round trip</th><th>At</th></tr></thead>
    <tbody>${sources.map((s) => `
      <tr>
        <td class="mono"><a href="${esc(s.url)}" rel="noreferrer noopener" target="_blank">${esc(s.url)}</a>${s.note ? `<span class="note">${esc(s.note)}</span>` : ''}${s.error ? `<span class="note err">${esc(s.error)}</span>` : ''}</td>
        <td class="mono">${esc(statusText(s))}</td>
        <td class="mono">${esc(roundTrip(s))}</td>
        <td class="mono">${esc(s.at)}</td>
      </tr>`).join('')}</tbody>
  </table>`;
}

export function buildReportHTML(c, verification) {
  const generated = new Date().toISOString();
  const counts = c.items.reduce((acc, i) => {
    acc[i.verdict] = (acc[i.verdict] || 0) + 1;
    return acc;
  }, {});
  const body = c.items.map((item) => `
    <section class="item">
      <div class="item-head">
        <h3>${esc(item.seq)}. ${esc(item.title)}</h3>
        <span class="tag ${esc(item.verdict)}">${esc(item.verdict)}</span>
      </div>
      <p class="summary">${esc(item.summary)}</p>
      <p class="meta">Query <span class="mono">${esc(item.query)}</span> (${esc(item.kind)}) &middot; module <span class="mono">${esc(item.module)}</span> &middot; recorded ${esc(item.addedAt)}</p>
      ${rowsTable(item.rows)}
      <details><summary>Sources and raw data</summary>
        ${sourcesTable(item.sources)}
        <pre>${esc(JSON.stringify(item.data, null, 2))}</pre>
      </details>
      <p class="hash">item hash <span class="mono">${esc(item.hash)}</span><br>previous <span class="mono">${esc(item.prevHash || 'genesis')}</span></p>
    </section>`).join('');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(c.name)} - Anveshana evidence report</title>
<style>
  /* The exported report is a document of its own: it is opened on its own, printed,
     and mailed on, so it cannot read the site's theme.css. It keeps one palette,
     here, and names every colour from it - the same rule as the site, enforced by
     the same guard. */
  :root { color-scheme: light;
    --page:#f6f4ef; --sheet:#fffdf9; --ink:#17170f; --muted:#6b6a63;
    --rule:#d9d3c6; --rule-soft:#ece8de; --edge:#e2ddd2; --code:#f3f0e9;
    --accent:#8a5a2b; --ok:#1f6b45; --bad:#9b2c1c; --link:#1b3a6b;
    --print-paper:#fff; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 48px 24px; background: var(--page); color: var(--ink);
         font: 15px/1.55 ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; }
  main { max-width: 900px; margin: 0 auto; background: var(--sheet); border: 1px solid var(--edge); padding: 40px; }
  h1 { font: 400 30px/1.15 ui-serif, Georgia, serif; margin: 0 0 4px; letter-spacing: -0.01em; }
  h2 { font: 600 12px/1 ui-sans-serif, system-ui; letter-spacing: 0.12em; text-transform: uppercase; color: var(--muted); margin: 36px 0 12px; }
  h3 { font: 600 17px/1.3 ui-sans-serif, system-ui; margin: 0; }
  .kicker { font: 500 12px/1 ui-monospace, monospace; letter-spacing: 0.18em; text-transform: uppercase; color: var(--accent); }
  .meta-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px 24px; margin-top: 18px; }
  .meta-grid div { border-top: 1px solid var(--rule-soft); padding-top: 8px; }
  .meta-grid dt { font: 500 11px/1 ui-sans-serif; letter-spacing: 0.08em; text-transform: uppercase; color: var(--muted); margin-bottom: 4px; }
  .meta-grid dd { margin: 0; font-size: 14px; overflow-wrap: anywhere; word-break: break-word; }
  .mono { font-family: ui-monospace, SFMono-Regular, Menlo, monospace; font-size: 12.5px; }
  .item { border-top: 1px solid var(--rule); padding-top: 22px; margin-top: 26px; }
  .item-head { display: flex; align-items: baseline; gap: 12px; justify-content: space-between; }
  .tag { font: 600 10px/1 ui-sans-serif; letter-spacing: 0.1em; text-transform: uppercase; padding: 4px 7px; border: 1px solid currentColor; }
  .tag.ok { color: var(--ok); } .tag.note { color: var(--muted); } .tag.warn { color: var(--accent); } .tag.risk, .tag.error { color: var(--bad); }
  .summary { margin: 8px 0 6px; }
  .meta { color: var(--muted); font-size: 13px; margin: 0 0 14px; }
  table { width: 100%; border-collapse: collapse; margin: 6px 0 10px; }
  th, td { text-align: left; vertical-align: top; padding: 6px 10px 6px 0; border-bottom: 1px solid var(--rule-soft); font-size: 13.5px; }
  th { font-weight: 500; color: var(--muted); width: 32%; }
  .note { display: block; color: var(--muted); font-size: 12px; margin-top: 2px; }
  .err { color: var(--bad); }
  details { margin-top: 10px; }
  summary { cursor: pointer; font-size: 13px; color: var(--muted); }
  pre { background: var(--code); border: 1px solid var(--edge); padding: 12px; overflow: auto; font-size: 12px; max-height: 320px; }
  .hash { font-size: 11.5px; color: var(--muted); margin-top: 12px; }
  a { color: var(--link); }
  .foot { margin-top: 40px; border-top: 1px solid var(--rule); padding-top: 16px; font-size: 12px; color: var(--muted); }
  @media print { body { background: var(--print-paper); padding: 0; } main { border: 0; padding: 0; } details { display: block; } }
</style>
</head>
<body>
<main>
  <p class="kicker">Anveshana &middot; evidence report</p>
  <h1>${esc(c.name)}</h1>
  <p class="summary">${c.subject ? esc(c.subject) : 'No subject recorded.'}</p>

  <div class="meta-grid">
    <div><dt>Case</dt><dd class="mono">${esc(c.id)}</dd></div>
    <div><dt>Generated</dt><dd class="mono">${esc(generated)}</dd></div>
    <div><dt>Case opened</dt><dd class="mono">${esc(c.createdAt)}</dd></div>
    <div><dt>Last change</dt><dd class="mono">${esc(c.updatedAt)}</dd></div>
    <div><dt>Evidence items</dt><dd>${c.items.length}</dd></div>
    <div><dt>Verdicts</dt><dd>${Object.entries(counts).map(([k, v]) => `${esc(k)} ${v}`).join(' &middot; ') || 'none'}</dd></div>
    <div><dt>Chain head</dt><dd class="mono">${esc(c.head || 'empty')}</dd></div>
    <div><dt>Chain check</dt><dd>${verification && verification.ok ? `intact over ${verification.checked} items` : 'BROKEN'}</dd></div>
  </div>

  <h2>How to check this report</h2>
  <p><button id="verify-report" type="button">Verify this report now</button> <span id="verify-result" class="mono"></span></p>
  <p>Each item stores a SHA-256 hash of its own content chained to the hash before it. To verify, recompute
  <span class="mono">sha256(previousHash + "|" + canonicalJSON(item))</span> in order, starting from
  <span class="mono">genesis</span>. Any edit to any field changes every hash after it. The same case as JSON is
  embedded at the end of this file, and the tool recomputes the chain on demand.</p>

  <h2>Evidence</h2>
  ${body || '<p class="empty">This case has no items.</p>'}

  <div class="foot">
    <p>Collected with Anveshana from public sources only: DNS over HTTPS, RDAP registries, Certificate Transparency,
    public service APIs and passive scan data. No leaked database, no login-gated data, no paid API was used.
    Every request the tool made is listed under its item with its URL, HTTP status, round-trip time and timestamp.</p>
  </div>
</main>
<script type="application/json" id="anveshana-case">${JSON.stringify({ tool: 'anveshana', version: 1, exportedAt: generated, case: c }).replace(/</g, '\\u003c')}</script>
<script>
// Recomputed here, in the file itself, so whoever holds it does not need the tool.
(function () {
  function canonical(value) {
    if (value === null || typeof value !== 'object') return JSON.stringify(value);
    if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
    return '{' + Object.keys(value).sort().map(function (k) {
      return JSON.stringify(k) + ':' + canonical(value[k]);
    }).join(',') + '}';
  }
  function normalize(value) { return JSON.parse(JSON.stringify(value)); }
  function hex(buffer) {
    return [].slice.call(new Uint8Array(buffer)).map(function (b) {
      return b.toString(16).padStart(2, '0');
    }).join('');
  }
  async function sha256(text) {
    return hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)));
  }
  document.getElementById('verify-report').addEventListener('click', async function () {
    var out = document.getElementById('verify-result');
    out.textContent = 'checking...';
    var data = JSON.parse(document.getElementById('anveshana-case').textContent);
    var items = data.case.items || [];
    var prev = null;
    for (var i = 0; i < items.length; i++) {
      var item = items[i];
      var body = {
        seq: item.seq, module: item.module, title: item.title, verdict: item.verdict,
        summary: item.summary, rows: item.rows, data: item.data, sources: item.sources,
        query: item.query, kind: item.kind, addedAt: item.addedAt
      };
      var expected = await sha256((prev || 'genesis') + '|' + canonical(normalize(body)));
      if (expected !== item.hash || item.prevHash !== prev) {
        out.textContent = 'BROKEN at item ' + item.seq + ': stored ' + item.hash.slice(0, 16) + ', recomputed ' + expected.slice(0, 16);
        return;
      }
      prev = item.hash;
    }
    out.textContent = 'chain intact over ' + items.length + ' item(s), head ' + (prev || 'empty').slice(0, 16);
  });
})();
</script>
</body>
</html>`;
}

export function buildReportJSON(c) {
  return JSON.stringify({ tool: 'anveshana', version: 1, exportedAt: new Date().toISOString(), case: c }, null, 2);
}

export function download(filename, text, type) {
  const blob = new Blob([text], { type: type || 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
