// Every outbound request goes through here so that each finding can carry
// the exact URL, HTTP status, round-trip time and timestamp it came from.

const DEFAULT_TIMEOUT = 12000;

// A run over a list asks the same sources about the same infrastructure many
// times. The cache is opt-in and lives on disk only in the CLI: the browser
// never sets it, so a page cannot serve a stale answer from a previous visit.
let cache = null;
const stats = { hits: 0, misses: 0 };

export function useCache(dir, ttlSeconds = 900) {
  cache = { dir, ttl: ttlSeconds * 1000 };
}

export function cacheStats() {
  return { hits: stats.hits, misses: stats.misses, enabled: !!cache };
}

async function keyFor(url, opts) {
  const { createHash } = await import('node:crypto');
  return createHash('sha256')
    .update(url)
    .update('\n')
    .update(JSON.stringify(opts.headers || {}))
    .digest('hex');
}

export function nowISO() {
  return new Date().toISOString();
}

function clock() {
  return typeof performance !== 'undefined' && performance.now ? performance.now() : Date.now();
}

export async function fetchText(url, opts = {}) {
  const timeout = opts.timeout || DEFAULT_TIMEOUT;

  if (cache && !opts.noCache) {
    const { readFile, mkdir, writeFile } = await import('node:fs/promises');
    const { join } = await import('node:path');
    const key = await keyFor(url, opts);
    const file = join(cache.dir, `${key}.json`);
    try {
      const hit = JSON.parse(await readFile(file, 'utf8'));
      if (Date.now() - hit.storedAt < cache.ttl) {
        stats.hits += 1;
        return { ...hit.record, cached: true, cachedAt: hit.record.at, ms: 0 };
      }
    } catch { /* not cached, or unreadable: fetch it */ }
    stats.misses += 1;
    const record = await fetchText(url, { ...opts, noCache: true });
    if (record.ok) {
      await mkdir(cache.dir, { recursive: true });
      await writeFile(file, JSON.stringify({ storedAt: Date.now(), record: { ...record, headers: undefined } }));
    }
    return record;
  }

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
    // A cached answer keeps the timestamp it was actually fetched at, and says
    // so, so a reader can tell a live answer from a remembered one.
    cached: record.cached || undefined,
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
