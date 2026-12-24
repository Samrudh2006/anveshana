// Every outbound request goes through here so that each finding can carry
// the exact URL, HTTP status, round-trip time and timestamp it came from.

const DEFAULT_TIMEOUT = 12000;

export function nowISO() {
  return new Date().toISOString();
}

function clock() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

export async function fetchText(url, opts = {}) {
  const timeout = opts.timeout || DEFAULT_TIMEOUT;
  const at = nowISO();
  const started = clock();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const record = { requested: url, url, status: 0, ok: false, text: '', ms: 0, at, error: null };
  try {
    const res = await fetch(url, {
      headers: opts.headers || {},
      signal: controller.signal,
      redirect: 'follow',
      cache: opts.cache || 'default'
    });
    record.status = res.status;
    record.ok = res.ok;
    record.url = res.url || url;
    record.text = await res.text();
    record.headers = res.headers;
  } catch (err) {
    record.error = err && err.name === 'AbortError' ? `timeout after ${timeout}ms` : String((err && err.message) || err);
  } finally {
    clearTimeout(timer);
    record.ms = Math.round(clock() - started);
  }
  return record;
}

export async function fetchJSON(url, opts = {}) {
  const record = await fetchText(url, opts);
  if (record.text) {
    try {
      record.json = JSON.parse(record.text);
    } catch (err) {
      record.parseError = String((err && err.message) || err);
    }
  }
  return record;
}

// Provenance line attached to every section.
export function source(record, note) {
  if (!record) return null;
  return {
    url: record.requested,
    final: record.url && record.url !== record.requested ? record.url : undefined,
    status: record.status,
    ms: record.ms,
    at: record.at,
    note: note || undefined,
    error: record.error || undefined
  };
}

export function firstError(records) {
  for (const r of records) {
    if (!r) continue;
    if (r.error) return `${r.requested}: ${r.error}`;
    if (r.status >= 400) return `${r.requested}: HTTP ${r.status}`;
  }
  return null;
}
