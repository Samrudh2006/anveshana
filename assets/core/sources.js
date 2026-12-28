// Every source a run asked, in one sheet.
//
// Each section already records the endpoints behind it, with the URL, the status,
// the time it took and whether it was refused. That record is per section, so a
// reader who wants to know what the run actually reached has to open every sheet
// and collect them by hand. This collects them: one row per endpoint, the ones
// that did not answer at the top, and a count that separates "answered" from
// "asked and got nothing".
//
// It is deliberately not a score. A source that answered says nothing about
// whether the module read it correctly, and a source that refused says nothing
// about the subject.

const host = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return String(url || '').replace(/^https?:\/\//, '').split('/')[0] || 'unknown';
  }
};

// What was asked, in words a reader can tell apart. The host alone is not enough:
// one DoH endpoint answers MX, TXT, NS and A, and four rows reading
// "cloudflare-dns.com / answered" tell a reader nothing about which was which.
const askedFor = (url) => {
  try {
    const u = new URL(url);
    const q = u.searchParams;
    const type = q.get('type');
    const name = q.get('name');
    if (type && name) return `${type} ${name}`;
    for (const key of ['domain', 'ip', 'handle', 'email', 'q']) {
      const value = q.get(key);
      if (value) return `${key} ${value}`;
    }
    const search = q.toString();
    if (search) return `${u.pathname}?${search}`.slice(0, 70);
    return (u.pathname === '/' ? u.host : u.pathname).slice(0, 70);
  } catch {
    return String(url || '').slice(0, 70);
  }
};

// Three outcomes, not two. A 404 is the endpoint answering that it has no record
// for this subject, which is an answer; a 401, 403, 429, 451 or a 5xx is the
// endpoint refusing or failing, which is not. Reading every 404 as "did not
// answer" would call an ordinary "no such user" a broken source.
const REFUSALS = new Set([401, 403, 407, 429, 451]);
const classify = (s) => {
  if (s.error || s.refused) return 'failed';
  if (typeof s.status !== 'number' || s.status === 0) return 'failed';
  if (REFUSALS.has(s.status) || s.status >= 500) return 'failed';
  if (s.status === 404) return 'absent';
  return 'answered';
};

export function sourceLedger(sections = []) {
  const seen = new Map();
  for (const section of sections || []) {
    for (const src of (section && section.sources) || []) {
      if (!src || !src.url) continue;
      const key = `${src.url}|${src.note || ''}`;
      if (seen.has(key)) continue;
      seen.set(key, {
        outcome: null,
        url: src.url,
        final: src.final || null,
        host: host(src.url),
        status: typeof src.status === 'number' ? src.status : null,
        ms: typeof src.ms === 'number' ? src.ms : null,
        at: src.at || null,
        cached: !!src.cached,
        refused: !!src.refused,
        error: src.error || null,
        asked: src.note || section.title || section.id || ''
      });
    }
  }
  const all = [...seen.values()];
  for (const s of all) s.outcome = classify(s);
  const failed = all.filter((s) => s.outcome === 'failed');
  const absent = all.filter((s) => s.outcome === 'absent');
  const ok = all.filter((s) => s.outcome === 'answered');
  // The slowest *answer*. A source that failed is already counted as a failure,
  // and calling a 900 ms timeout "the slowest answer" would be a small lie.
  const slowest = ok.filter((s) => typeof s.ms === 'number').sort((a, b) => b.ms - a.ms)[0] || null;
  return { all, answered: ok, absent, failed, slowest, total: all.length };
}

export function sourceRows(ledger) {
  // The ones that did not answer come first: they are the rows that change how
  // the rest of the report should be read.
  const ordered = [...ledger.failed, ...ledger.absent, ...ledger.answered];
  return ordered.map((s) => {
    const parts = [];
    if (s.status !== null) parts.push(`HTTP ${s.status}`);
    if (s.ms !== null) parts.push(`${s.ms} ms`);
    if (s.cached) parts.push('from cache');
    if (s.error && String(s.error) !== `HTTP ${s.status}`) parts.push(String(s.error).slice(0, 80));
    if (s.refused) parts.push('refused');
    return {
      label: s.host,
      value: s.outcome === 'absent' ? `${askedFor(s.url)}: no record` : askedFor(s.url),
      note: [s.asked, parts.join(', ')].filter(Boolean).join(' | '),
      verdict: s.outcome === 'answered' ? 'ok' : (s.outcome === 'absent' ? 'note' : 'error'),
      link: s.url
    };
  });
}

export function sourceSummary(ledger) {
  if (!ledger.total) return 'No source was asked: this run read what you gave it and nothing else.';
  const tail = ledger.slowest ? ` Slowest answer ${ledger.slowest.host} at ${ledger.slowest.ms} ms.` : '';
  const asked = `${ledger.total} source${ledger.total === 1 ? '' : 's'} asked`;
  const absent = ledger.absent.length ? `, ${ledger.absent.length} answered that they hold no record` : '';
  if (!ledger.failed.length) {
    return `${asked}, ${ledger.answered.length} answered${absent}.${tail}`;
  }
  // One entry per host and reason: two handles refused by the same service in the
  // same way is one thing to know, not two.
  const reasons = new Map();
  for (const s of ledger.failed) {
    const key = `${s.host} (${s.error || (s.status === null ? 'no status' : `HTTP ${s.status}`)})`;
    reasons.set(key, (reasons.get(key) || 0) + 1);
  }
  const keys = [...reasons.keys()];
  const named = keys.slice(0, 3).join(', ');
  const more = keys.length > 3 ? ` and ${keys.length - 3} more` : '';
  return `${asked}, ${ledger.answered.length} answered${absent} and ` +
    `${ledger.failed.length} did not: ${named}${more}. A source that did not answer is not evidence either way.${tail}`;
}
