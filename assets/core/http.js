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
  const record = { requested: url, url, status: 0, ok: false, text: '', ms: 0, at, error: null };
  try {
    if (NODE) {
      await nodeFetch(url, opts, timeout, record);
    } else {
      // The page cannot see a hop: fetch exposes no intermediate 3xx, no Location
      // and no Set-Cookie, only a final URL that differs from the requested one.
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeout);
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
      } finally {
        clearTimeout(timer);
      }
    }
  } catch (err) {
    record.error = err && err.name === 'AbortError' ? `timeout after ${timeout}ms` : String((err && err.message) || err);
  } finally {
    record.ms = Math.round(clock() - started);
  }
  return record;
}

// ---------------------------------------------------------------------------
// Redirects, in the two places this tool runs.
//
// The page cannot police a hop: fetch follows redirects inside the browser and
// exposes no intermediate response, so the only thing it can report afterwards is
// a final URL that differs from the one it asked for. That is provenance, and the
// limits say so.
//
// The CLI runs on the operator's machine, which does have a private network, and
// there a redirect target chosen by a third party is a request this tool would
// make on that network. So the CLI follows hops itself and refuses one that
// leaves the public internet: a non-http(s) scheme, or a hostname that resolves to
// a private, loopback, link-local, carrier-grade-NAT or metadata address.
// ---------------------------------------------------------------------------

const MAX_HOPS = 5;

const NODE = typeof process !== 'undefined' && !!(process.versions && process.versions.node);

function isPrivateAddress(ip) {
  const text = String(ip || '').trim().toLowerCase();
  if (!text) return false;
  const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(text);
  const v4 = mapped ? mapped[1] : text;
  if (/^\d+\.\d+\.\d+\.\d+$/.test(v4)) {
    const [a, b] = v4.split('.').map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;               // link-local, includes 169.254.169.254
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;      // carrier-grade NAT
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true;                              // multicast and reserved
    return false;
  }
  if (text === '::' || text === '::1') return true;
  if (/^f[cd][0-9a-f]{2}:/.test(text)) return true;         // unique local fc00::/7
  if (/^fe[89ab][0-9a-f]:/.test(text)) return true;         // link-local fe80::/10
  return false;
}

async function refusalFor(target, base) {
  let next;
  try {
    next = new URL(target, base);
  } catch {
    return 'redirect target is not a URL';
  }
  if (next.protocol !== 'http:' && next.protocol !== 'https:') {
    return `redirect to ${next.protocol} is refused: this tool only fetches http and https`;
  }
  const host = next.hostname.replace(/^\[|\]$/g, '');
  const { lookup } = await import('node:dns/promises');
  let addresses = [];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch (err) {
    return `redirect target ${host} does not resolve: ${(err && err.message) || err}`;
  }
  const bad = addresses.find((entry) => isPrivateAddress(entry.address));
  if (bad) {
    return `redirect to ${host} is refused: it resolves to ${bad.address}, which is not a public address`;
  }
  return null;
}

async function nodeFetch(url, opts, timeout, record) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  let current = url;
  try {
    for (let hop = 0; hop <= MAX_HOPS; hop += 1) {
      const res = await fetch(current, {
        headers: opts.headers || {},
        signal: controller.signal,
        redirect: 'manual',
        cache: opts.cache || 'default'
      });
      record.hops = hop;
      const location = res.headers.get && res.headers.get('location');
      if (res.status >= 300 && res.status < 400 && location) {
        const refusal = await refusalFor(location, current);
        if (refusal) {
          record.status = res.status;
          record.ok = false;
          record.url = current;
          record.refused = refusal;
          record.error = `redirect refused: ${refusal}`;
          return;
        }
        current = new URL(location, current).toString();
        continue;
      }
      record.status = res.status;
      record.ok = res.ok;
      record.url = current;
      record.text = await res.text();
      record.headers = res.headers;
      return;
    }
    record.error = `too many redirects: more than ${MAX_HOPS}`;
  } finally {
    clearTimeout(timer);
  }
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
    refused: record.refused || undefined,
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
