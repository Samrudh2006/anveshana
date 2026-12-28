// A check that did not run is not a check that came back negative, and the count
// of checks that did not run has to come from the rows, where the verdicts are.
//
// This is the third place tonight with the same shape of bug: the bulk summary
// counted "rate-limited" by matching a phrase in the rendered text, so a run
// where five sources answered 403 or 429 reported zero - the phrase had changed,
// the count went quietly to zero, and the line still looked fine. Reading the
// count off the rows is the same fix the handle summary needed.
//
// "Could not be checked" is deliberately one bucket. The reason is shown beside
// the source, so a service that refused us (HTTP 403) and a service that answered
// something unreadable (not JSON) are both visible without the count deciding
// which one it was.

const FAILED_ROW = /^check failed \((.+)\)$/;

// Every source a module asked and did not get an answer from, named.
export function notChecked(sections = []) {
  const found = [];
  for (const section of sections || []) {
    if (!section) continue;
    const module = section.id || '';
    for (const row of section.rows || []) {
      if (!row) continue;
      const m = FAILED_ROW.exec(String(row.value == null ? '' : row.value));
      if (m) {
        found.push({ module, source: String(row.label || section.title || module), reason: String(m[1]).trim() });
      }
    }
    // A section whose own verdict is error never got to its rows: the endpoint
    // refused the request, or the module threw before it could ask anything.
    if (section.verdict === 'error') {
      const why = String(section.summary || 'the check failed').replace(/\s+/g, ' ').trim();
      found.push({ module, source: String(section.title || module), reason: why.slice(0, 80) });
    }
  }
  return found;
}

// One line for a whole run: how many subjects lost a check, then which sources
// refused them and why. Sorted by how many subjects each source cost, so the
// biggest gap is the first thing read.
export function reliabilityLine(entries = [], { subjects = 0, limit = 4 } = {}) {
  if (!entries.length) return '';
  const bySource = new Map();
  const affected = new Set();
  for (const entry of entries) {
    if (!entry || !entry.source) continue;
    const subject = String(entry.subject == null ? '' : entry.subject);
    affected.add(subject);
    const rec = bySource.get(entry.source) || { source: entry.source, subjects: new Set(), reasons: new Map() };
    rec.subjects.add(subject);
    rec.reasons.set(entry.reason, (rec.reasons.get(entry.reason) || 0) + 1);
    bySource.set(entry.source, rec);
  }
  const ranked = [...bySource.values()].sort((a, b) => b.subjects.size - a.subjects.size || a.source.localeCompare(b.source));
  const named = ranked.slice(0, limit).map((rec) => {
    const reasons = [...rec.reasons.keys()];
    const why = reasons.slice(0, 2).join(' / ') + (reasons.length > 2 ? ` / ${reasons.length - 2} more` : '');
    const many = rec.subjects.size > 1 ? ` on ${rec.subjects.size}` : '';
    return `${rec.source} (${why})${many}`;
  });
  const rest = ranked.length - named.length;
  const tail = rest > 0 ? `, and ${rest} more source${rest === 1 ? '' : 's'}` : '';
  const head = subjects > 1
    ? `could not be checked on ${affected.size} of ${subjects} subjects: `
    : 'could not be checked: ';
  return head + named.join(', ') + tail;
}

// The per-subject note for the running log, kept short: the count, then names.
// One subject cannot ask the same source twice, so an identical pair is one gap.
export function perSubjectLine(items = [], { limit = 3 } = {}) {
  const seen = new Set();
  items = (items || []).filter((i) => {
    if (!i) return false;
    const key = `${i.source}\u0000${i.reason}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  if (!items.length) return '';
  const names = items.slice(0, limit).map((i) => `${i.source} (${i.reason})`);
  const more = items.length > limit ? ` and ${items.length - limit} more` : '';
  return `, ${items.length} could not be checked: ${names.join(', ')}${more}`;
}
