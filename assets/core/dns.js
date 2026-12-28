// DNS over HTTPS. Two independent resolvers, every record kept with its TTL.
import { fetchJSON, source } from './http.js';

export const RESOLVERS = {
  cloudflare: {
    label: 'Cloudflare 1.1.1.1',
    url: (name, type) => `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=${type}`,
    headers: { accept: 'application/dns-json' }
  },
  google: {
    label: 'Google Public DNS',
    url: (name, type) => `https://dns.google/resolve?name=${encodeURIComponent(name)}&type=${type}`,
    headers: { accept: 'application/dns-json' }
  }
};

const TYPES = { 1: 'A', 2: 'NS', 5: 'CNAME', 6: 'SOA', 15: 'MX', 16: 'TXT', 28: 'AAAA', 257: 'CAA', 43: 'DS', 48: 'DNSKEY' };

// RFC 1035 writes a byte a zone file cannot print as \DDD, decimal: \010 is a
// newline. Cloudflare's DoH keeps that escape and Google's returns the byte, so a
// record holding a newline read as "\010" from one resolver and as a newline from
// the other - which is how flipkart.com's TXT set came to differ by one byte in the
// 28 Dec comparison. Decoding it here is what makes the two resolvers agree, and it
// matters for SPF and DKIM too: an escape left in place is a token that parses wrong.
export function decodeTxtEscapes(text) {
  return String(text).replace(/\\(\d{3}|.)/g, (match, esc) => {
    if (/^\d{3}$/.test(esc)) return String.fromCharCode(parseInt(esc, 10));
    return esc;
  });
}

export function cleanTxt(data) {
  if (typeof data !== 'string') return '';
  // A TXT record can come back as several quoted strings that belong together.
  const parts = data.match(/"([^"]*)"/g);
  if (parts && parts.length) return decodeTxtEscapes(parts.map((p) => p.slice(1, -1)).join(''));
  return decodeTxtEscapes(data.replace(/^"|"$/g, ''));
}

// A resolver that answered is not the same as a resolver that said "no such
// record". A transport error or a SERVFAIL leaves the question open, and every
// module that reads an empty answer set as "the record is not there" has to ask
// this first - otherwise a failed lookup becomes a high-severity finding that
// nobody can trace back to anything but a bad minute on the network.
export function answeredQuery(q) {
  if (!q || q.error) return false;
  return q.rcode === 0 || q.rcode === 3;
}

export function whyUnanswered(q) {
  if (!q) return 'the query was not made';
  if (q.error) return String(q.error);
  return q.rcode == null ? 'no rcode returned' : `rcode ${q.rcode}`;
}

export async function query(name, type, resolver = 'cloudflare') {
  const r = RESOLVERS[resolver];
  const res = await fetchJSON(r.url(name, type), { headers: r.headers, timeout: 9000 });
  const out = {
    name, type, resolver, record: res, url: res.requested,
    rcode: null, ad: null, answers: [], error: null, status: res.status, ms: res.ms, at: res.at
  };
  if (!res.ok || !res.json) {
    out.error = res.error || `HTTP ${res.status}`;
    return out;
  }
  out.rcode = res.json.Status;
  out.ad = res.json.AD === true;
  out.answers = (res.json.Answer || []).map((a) => ({
    name: a.name, type: TYPES[a.type] || String(a.type), ttl: a.TTL, data: a.data
  }));
  return out;
}

export async function resolveSet(domain, types = ['A', 'AAAA', 'MX', 'NS', 'TXT', 'CAA', 'SOA']) {
  const results = await Promise.all(types.map((t) => query(domain, t)));
  const byType = {};
  for (const r of results) byType[r.type] = r;
  return byType;
}

export function parseSpf(txt) {
  if (!txt || !/^v=spf1\b/i.test(txt)) return null;
  const tokens = txt.trim().split(/\s+/).slice(1);
  const mechanisms = [];
  const includes = [];
  const redirects = [];
  let all = null;
  for (const token of tokens) {
    const m = token.match(/^([+\-~?]?)(include|redirect|exists|a|mx|ptr|ip4|ip6|all)(?::([^\s]+))?$/i);
    if (!m) continue;
    const [, qualifier, name, arg] = m;
    mechanisms.push({ qualifier: qualifier || '+', name: name.toLowerCase(), arg: arg || null });
    if (name.toLowerCase() === 'include' && arg) includes.push(arg);
    if (name.toLowerCase() === 'redirect' && arg) redirects.push(arg);
    if (name.toLowerCase() === 'all') all = { qualifier: qualifier || '+', arg: null };
  }
  return { raw: txt, mechanisms, includes, redirects, all };
}

// RFC 7208 section 4.6.4: at most 10 terms that cause DNS lookups, includes counted recursively.
export async function countSpfLookups(domain, seen = new Set(), depth = 0) {
  if (depth > 3 || seen.has(domain)) return { count: 0, chain: [] };
  seen.add(domain);
  const txt = await query(domain, 'TXT');
  const records = txt.answers.filter((a) => a.type === 'TXT').map((a) => cleanTxt(a.data));
  const spf = records.find((r) => /^v=spf1\b/i.test(r));
  if (!spf) return { count: 0, chain: [], missing: true };
  const parsed = parseSpf(spf);
  const counted = parsed.mechanisms.filter((m) => ['include', 'a', 'mx', 'ptr', 'exists', 'redirect'].includes(m.name));
  let total = counted.length;
  const chain = [{ domain, lookups: counted.length, includes: parsed.includes }];
  for (const inc of parsed.includes) {
    const nested = await countSpfLookups(inc, seen, depth + 1);
    total += nested.count;
    chain.push(...nested.chain);
  }
  for (const red of parsed.redirects) {
    const nested = await countSpfLookups(red, seen, depth + 1);
    total += nested.count;
    chain.push(...nested.chain);
  }
  return { count: total, chain, parsed };
}

export function parseDmarc(txt) {
  if (!txt || !/^v=DMARC1/i.test(txt)) return null;
  const tags = {};
  for (const part of txt.split(';')) {
    const [k, ...rest] = part.split('=');
    if (!k || !rest.length) continue;
    tags[k.trim().toLowerCase()] = rest.join('=').trim();
  }
  return tags;
}

export function parseDkim(txt) {
  if (!txt || !/\bv=DKIM1\b/i.test(txt)) return null;
  const tags = {};
  for (const part of txt.split(';')) {
    const [k, ...rest] = part.split('=');
    if (!k || !rest.length) continue;
    tags[k.trim().toLowerCase()] = rest.join('=').trim();
  }
  return tags;
}

export function isIPv4(s) {
  return /^\d{1,3}(\.\d{1,3}){3}$/.test(s || '');
}

export function ipToArpa(ip) {
  if (isIPv4(ip)) return `${ip.split('.').reverse().join('.')}.in-addr.arpa`;
  const expanded = expandIPv6(ip);
  if (!expanded) return null;
  return `${expanded.replace(/:/g, '').split('').reverse().join('.')}.ip6.arpa`;
}

export function expandIPv6(ip) {
  if (!ip || ip.indexOf(':') === -1) return null;
  let addr = ip.split('%')[0];
  if (addr.indexOf('::') !== -1) {
    const [head, tail] = addr.split('::');
    const h = head ? head.split(':') : [];
    const t = tail ? tail.split(':') : [];
    const fill = new Array(8 - h.length - t.length).fill('0');
    addr = [...h, ...fill, ...t].join(':');
  }
  const groups = addr.split(':');
  if (groups.length !== 8) return null;
  return groups.map((g) => (g || '0').padStart(4, '0')).join(':');
}
