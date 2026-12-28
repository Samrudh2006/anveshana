// IP intelligence: geolocation and ASN, reverse DNS, and the ports Shodan has
// already observed on the address (passive, no scan is performed).
import { fetchJSON, source } from './http.js';
import { query, ipToArpa, answeredQuery, whyUnanswered } from './dns.js';

export async function ipGeo(ip) {
  const res = await fetchJSON(`https://ipwho.is/${encodeURIComponent(ip)}`, { timeout: 10000 });
  const section = { id: 'ip-geo', title: 'Address and network', verdict: 'note', summary: '', rows: [], data: null, sources: [source(res, 'ipwho.is geolocation and ASN')] };
  if (!res.ok || !res.json || res.json.success === false) {
    section.verdict = 'error';
    section.summary = `No geolocation answer (${res.error || (res.json && res.json.message) || `HTTP ${res.status}`}).`;
    return section;
  }
  const d = res.json;
  const conn = d.connection || {};
  const rows = [];
  if (d.city || d.region || d.country) rows.push({ label: 'Location', value: [d.city, d.region, d.country].filter(Boolean).join(', '), note: d.postal ? `postal ${d.postal}` : '' });
  if (d.latitude != null) rows.push({ label: 'Coordinates', value: `${d.latitude}, ${d.longitude}`, mono: true, link: `https://www.openstreetmap.org/?mlat=${d.latitude}&mlon=${d.longitude}#map=12/${d.latitude}/${d.longitude}` });
  if (conn.asn) rows.push({ label: 'ASN', value: `AS${conn.asn}`, mono: true });
  if (conn.org) rows.push({ label: 'Organisation', value: conn.org });
  if (conn.isp) rows.push({ label: 'ISP', value: conn.isp });
  if (conn.domain) rows.push({ label: 'Network domain', value: conn.domain, mono: true });
  if (d.timezone && d.timezone.id) rows.push({ label: 'Timezone', value: `${d.timezone.id} (UTC${d.timezone.utc >= 0 ? '+' : ''}${d.timezone.utc})` });
  if (d.type) rows.push({ label: 'Address type', value: d.type });
  section.rows = rows;
  section.data = { city: d.city, region: d.region, country: d.country, country_code: d.country_code, lat: d.latitude, lon: d.longitude, asn: conn.asn, org: conn.org, isp: conn.isp, domain: conn.domain, type: d.type, timezone: d.timezone };
  section.verdict = 'ok';
  section.summary = [conn.org || conn.isp, d.city && d.country ? `${d.city}, ${d.country}` : d.country].filter(Boolean).join(' - ') || 'Answer received.';
  return section;
}


// What the address's network is, from the registry side rather than the geo
// side: RIPEstat answers with the announcing AS, the prefix it sits in and how
// much that AS announces. It sends CORS headers, so the browser can read it.
export async function prefixOverview(ip) {
  const section = { id: 'ip-prefix', title: 'Announcing network', verdict: 'note', summary: '', rows: [], data: null, sources: [] };
  const prefixRes = await fetchJSON(`https://stat.ripe.net/data/prefix-overview/data.json?resource=${encodeURIComponent(ip)}`, { timeout: 10000 });
  section.sources.push(source(prefixRes, 'RIPEstat prefix overview'));
  const prefix = prefixRes.json && prefixRes.json.data;
  if (!prefixRes.ok || !prefix) {
    section.verdict = 'error';
    section.summary = `No registry answer (${prefixRes.error || `HTTP ${prefixRes.status}`}).`;
    return section;
  }
  const rows = [];
  const asns = (prefix.asns || []).map((a) => `AS${a.asn}${a.holder ? ` (${a.holder})` : ''}`);
  if (prefix.resource) rows.push({ label: 'Prefix', value: prefix.resource, mono: true });
  if (asns.length) rows.push({ label: 'Announced by', value: asns.join(', ') });
  if (prefix.block && prefix.block.desc) rows.push({ label: 'Block', value: prefix.block.desc });
  if (prefix.announced === false) rows.push({ label: 'Announced', value: 'no - this address is not currently routed', note: 'RIPEstat' });

  // The AS itself: who holds it, and how much of the internet it announces.
  const first = (prefix.asns || [])[0];
  if (first && first.asn) {
    const asRes = await fetchJSON(`https://stat.ripe.net/data/as-overview/data.json?resource=AS${first.asn}`, { timeout: 10000 });
    section.sources.push(source(asRes, 'RIPEstat AS overview'));
    const as = asRes.json && asRes.json.data;
    if (as) {
      if (as.holder) rows.push({ label: 'AS holder', value: as.holder });
      // as-overview's `announced` is a boolean (is this AS announced at all),
      // not a count of prefixes, so it is labelled as what it is.
      if (as.announced != null) rows.push({ label: 'AS announced', value: as.announced ? 'yes' : 'no' });
    }
  }
  section.rows = rows;
  section.data = { prefix: prefix.resource, asns: prefix.asns || [], block: prefix.block || null, announced: prefix.announced };
  section.verdict = 'ok';
  section.summary = rows.length ? `${prefix.resource || ip}${asns.length ? `, ${asns[0]}` : ''}` : 'Answer received.';
  return section;
}

export async function reverseDns(ip) {
  const arpa = ipToArpa(ip);
  const section = { id: 'ip-ptr', title: 'Reverse DNS', verdict: 'note', summary: '', rows: [], data: null, sources: [] };
  if (!arpa) {
    section.verdict = 'error';
    section.summary = 'Could not build a reverse lookup name for this address.';
    return section;
  }
  const res = await query(arpa, 'PTR');
  section.sources.push(source(res.record, `PTR for ${arpa}`));
  const names = res.answers.map((a) => a.data.replace(/\.$/, ''));
  // An answered PTR query with no records is "no reverse name". A PTR query that
  // failed is not, and the finding that says the address has no reverse name
  // reads this row, so the two have to be different rows.
  const known = answeredQuery(res);
  if (!names.length) {
    section.rows = [{
      label: 'PTR',
      value: known ? 'none published' : `unknown: the PTR query did not answer (${whyUnanswered(res)})`,
      verdict: known ? 'note' : 'error',
      note: arpa
    }];
    section.verdict = known ? 'note' : 'warn';
    section.summary = known
      ? 'No PTR record. The address has no published reverse name.'
      : 'The PTR query did not answer, so whether the address has a reverse name is unknown.';
    return section;
  }
  section.rows = names.map((n) => ({ label: 'PTR', value: n, mono: true, note: `TTL ${res.answers[0].ttl}s` }));
  section.data = { names };
  section.verdict = 'ok';
  section.summary = names.join(', ');
  return section;
}

export async function shodanObserved(ip) {
  const res = await fetchJSON(`https://internetdb.shodan.io/${encodeURIComponent(ip)}`, { timeout: 12000 });
  const section = { id: 'ip-ports', title: 'Observed services', verdict: 'note', summary: '', rows: [], data: null, sources: [source(res, 'Shodan InternetDB (passive observation, no scan performed)')] };
  if (res.status === 404) {
    section.verdict = 'note';
    section.summary = 'Shodan holds no observation for this address.';
    return section;
  }
  if (!res.ok || !res.json) {
    section.verdict = 'error';
    section.summary = `Shodan InternetDB did not answer (${res.error || `HTTP ${res.status}`}).`;
    return section;
  }
  const d = res.json;
  const ports = d.ports || [];
  if (ports.length) section.rows.push({ label: 'Open ports', value: ports.join(', '), mono: true, note: `${ports.length} observed` });
  if (d.hostnames && d.hostnames.length) section.rows.push({ label: 'Hostnames', value: d.hostnames.join(', '), mono: true });
  if (d.tags && d.tags.length) section.rows.push({ label: 'Tags', value: d.tags.join(', ') });
  if (d.cpes && d.cpes.length) section.rows.push({ label: 'Software (CPE)', value: d.cpes.join('\n'), mono: true, block: true });
  if (d.vulns && d.vulns.length) section.rows.push({ label: 'Known CVEs', value: d.vulns.join(', '), mono: true, note: `${d.vulns.length} listed` });
  section.data = { ports, hostnames: d.hostnames || [], tags: d.tags || [], cpes: d.cpes || [], vulns: d.vulns || [] };
  section.verdict = d.vulns && d.vulns.length ? 'risk' : (ports.length ? 'ok' : 'note');
  section.summary = ports.length
    ? `${ports.length} ports seen by Shodan${d.vulns && d.vulns.length ? `, ${d.vulns.length} CVEs attached` : ''}. Passive data, not a live scan.`
    : 'No open ports in Shodan observations.';
  return section;
}
