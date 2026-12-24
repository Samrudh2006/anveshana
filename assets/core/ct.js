// Certificate Transparency: every certificate logged for a name, from the
// public CT logs through Cert Spotter's free API.
import { fetchJSON, source } from './http.js';

export async function certificateTransparency(domain) {
  const url = `https://api.certspotter.com/v1/issuances?domain=${encodeURIComponent(domain)}&include_subdomains=true&expand=dns_names&expand=issuer&expand=not_before&expand=not_after`;
  const res = await fetchJSON(url, { timeout: 15000 });
  const section = {
    id: 'ct',
    title: 'Certificate transparency',
    verdict: 'note',
    summary: '',
    rows: [],
    data: null,
    sources: [source(res, 'Cert Spotter CT search (free tier)')]
  };
  if (!res.ok || !Array.isArray(res.json)) {
    section.verdict = 'error';
    section.summary = res.status === 429
      ? 'Cert Spotter rate limit reached (free tier allows 100 searches per hour from one address).'
      : `CT search failed (${res.error || `HTTP ${res.status}`}).`;
    return section;
  }
  const issuances = res.json;
  const names = new Map();
  const issuers = new Map();
  let earliest = null;
  let latest = null;
  for (const cert of issuances) {
    const issuer = cert.issuer && (cert.issuer.friendly_name || cert.issuer.name);
    if (issuer) issuers.set(issuer, (issuers.get(issuer) || 0) + 1);
    const nb = cert.not_before ? new Date(cert.not_before) : null;
    const na = cert.not_after ? new Date(cert.not_after) : null;
    if (nb && (!earliest || nb < earliest)) earliest = nb;
    if (nb && (!latest || nb > latest)) latest = nb;
    for (const raw of cert.dns_names || []) {
      const name = String(raw).toLowerCase().trim();
      if (!name) continue;
      const wildcard = name.startsWith('*');
      const host = wildcard ? name.slice(2) : name;
      const entry = names.get(host) || { host, wildcard: false, certs: 0, first: null, last: null };
      entry.wildcard = entry.wildcard || wildcard;
      entry.certs += 1;
      if (nb && (!entry.first || nb < entry.first)) entry.first = nb;
      if (nb && (!entry.last || nb > entry.last)) entry.last = nb;
      names.set(host, entry);
    }
  }
  const hosts = [...names.values()].sort((a, b) => a.host.localeCompare(b.host));
  const wildcards = hosts.filter((h) => h.wildcard);
  const subdomains = hosts.filter((h) => h.host !== domain && !h.wildcard);
  section.rows = [
    { label: 'Certificates returned', value: String(issuances.length), mono: true, note: 'most recent first, one page' },
    { label: 'Distinct names', value: String(hosts.length), mono: true },
    { label: 'Subdomains', value: String(subdomains.length), mono: true },
    { label: 'Wildcard names', value: String(wildcards.length), mono: true },
    { label: 'Issuers', value: [...issuers.keys()].join(', ') || 'not published', note: [...issuers.entries()].map(([k, v]) => `${k}: ${v}`).join(' | ') },
    { label: 'Oldest certificate seen', value: earliest ? earliest.toISOString().slice(0, 10) : 'n/a' },
    { label: 'Newest certificate seen', value: latest ? latest.toISOString().slice(0, 10) : 'n/a' }
  ];
  if (subdomains.length) {
    section.rows.push({
      label: 'Subdomain list',
      value: subdomains.map((s) => s.host).join('\n'),
      mono: true,
      block: true
    });
  }
  section.data = {
    certificates: issuances.length,
    names: hosts.map((h) => ({ host: h.host, wildcard: h.wildcard, certs: h.certs, first: h.first && h.first.toISOString().slice(0, 10), last: h.last && h.last.toISOString().slice(0, 10) })),
    issuers: Object.fromEntries(issuers),
    oldest: earliest && earliest.toISOString(),
    newest: latest && latest.toISOString()
  };
  section.verdict = subdomains.length ? 'ok' : 'note';
  section.summary = `${issuances.length} certificates cover ${hosts.length} names, ${subdomains.length} of them subdomains.`;
  return section;
}
