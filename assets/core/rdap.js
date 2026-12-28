// RDAP: the structured replacement for WHOIS. The IANA bootstrap file maps a
// TLD or an address range to the registry that holds the record, so the query
// goes straight to the authoritative server.
import { fetchJSON, source } from './http.js';
import { expandIPv6 } from './dns.js';

const BOOTSTRAP = {
  dns: 'https://data.iana.org/rdap/dns.json',
  ipv4: 'https://data.iana.org/rdap/ipv4.json',
  ipv6: 'https://data.iana.org/rdap/ipv6.json',
  asn: 'https://data.iana.org/rdap/asn.json'
};

const cache = {};

async function bootstrap(kind) {
  if (cache[kind]) return cache[kind];
  const res = await fetchJSON(BOOTSTRAP[kind], { timeout: 15000 });
  if (!res.ok || !res.json || !Array.isArray(res.json.services)) {
    cache[kind] = null;
    return null;
  }
  cache[kind] = res.json.services;
  return cache[kind];
}

function v4ToInt(ip) {
  return ip.split('.').reduce((acc, part) => (acc * 256) + Number(part), 0);
}

function v6ToBigInt(ip) {
  const expanded = expandIPv6(ip);
  if (!expanded) return null;
  return expanded.split(':').reduce((acc, group) => (acc << 16n) + BigInt(parseInt(group, 16)), 0n);
}

function inCidr(ip, cidr) {
  const [base, bitsRaw] = cidr.split('/');
  const bits = Number(bitsRaw);
  if (ip.indexOf(':') === -1 && base.indexOf(':') === -1) {
    if (!Number.isFinite(bits)) return false;
    const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
    return (v4ToInt(ip) & mask) === (v4ToInt(base) & mask);
  }
  const a = v6ToBigInt(ip);
  const b = v6ToBigInt(base);
  if (a === null || b === null) return false;
  const shift = BigInt(128 - bits);
  return (a >> shift) === (b >> shift);
}

function serviceBase(services, predicate) {
  if (!services) return null;
  for (const [keys, urls] of services) {
    for (const key of keys) {
      if (predicate(key)) {
        const https = (urls || []).find((u) => u.startsWith('https://'));
        if (https) return https.endsWith('/') ? https : `${https}/`;
      }
    }
  }
  return null;
}

export async function registryForDomain(domain) {
  const tld = domain.split('.').pop().toLowerCase();
  const services = await bootstrap('dns');
  return serviceBase(services, (key) => key.toLowerCase() === tld);
}

export async function registryForIp(ip) {
  const kind = ip.indexOf(':') === -1 ? 'ipv4' : 'ipv6';
  const services = await bootstrap(kind);
  return serviceBase(services, (cidr) => inCidr(ip, cidr));
}

export async function registryForAsn(asn) {
  const id = Number(String(asn).replace(/^AS/i, ''));
  const services = await bootstrap('asn');
  return serviceBase(services, (range) => {
    const [start, end] = String(range).split('-').map(Number);
    return Number.isFinite(start) && Number.isFinite(end) && id >= start && id <= end;
  });
}

function vcardValue(entity, key) {
  const vcard = entity && entity.vcardArray && entity.vcardArray[1];
  if (!Array.isArray(vcard)) return null;
  const row = vcard.find((r) => r[0] === key);
  return row ? row[3] : null;
}

function entityName(entity) {
  return vcardValue(entity, 'fn') || vcardValue(entity, 'org') || (entity && entity.handle) || null;
}

function findEntity(entities, role, depth = 0) {
  if (!Array.isArray(entities) || depth > 2) return null;
  for (const e of entities) {
    if (Array.isArray(e.roles) && e.roles.includes(role)) return e;
    const nested = findEntity(e.entities, role, depth + 1);
    if (nested) return nested;
  }
  return null;
}

function abuseEmail(entities, depth = 0) {
  if (!Array.isArray(entities) || depth > 2) return null;
  for (const e of entities) {
    if (Array.isArray(e.roles) && e.roles.includes('abuse')) {
      const email = vcardValue(e, 'email');
      if (email) return email;
    }
    const nested = abuseEmail(e.entities, depth + 1);
    if (nested) return nested;
  }
  return null;
}

async function fetchRecord(base, path) {
  if (base) {
    const direct = await fetchJSON(`${base}${path}`, { timeout: 12000 });
    if (direct.ok && direct.json) return { res: direct, via: base };
  }
  const fallback = await fetchJSON(`https://rdap.org/${path}`, { timeout: 12000 });
  return { res: fallback, via: 'rdap.org' };
}

export async function rdapDomain(domain) {
  const base = await registryForDomain(domain);
  const { res, via } = await fetchRecord(base, `domain/${encodeURIComponent(domain)}`);
  const section = {
    id: 'rdap',
    title: 'Registration record',
    verdict: 'note',
    summary: '',
    rows: [],
    data: null,
    sources: [source(res, `RDAP at ${via}`)]
  };
  if (!res.ok || !res.json) {
    // 404 is the registry answering: it holds no record for this name. Anything
    // else is the endpoint failing to answer, which says nothing about the domain.
    section.verdict = res.status === 404 ? 'note' : 'error';
    section.summary = res.status === 404
      ? `The registry answered HTTP 404: it publishes no registration record for ${domain}.`
      : `The registry RDAP endpoint did not answer (${res.error || `HTTP ${res.status}`}).`;
    return section;
  }
  const d = res.json;
  const registrar = findEntity(d.entities, 'registrar');
  const events = {};
  for (const ev of d.events || []) events[ev.eventAction] = ev.eventDate;
  const nameservers = (d.nameservers || []).map((n) => n.ldhName || n.handle).filter(Boolean);
  const rows = [];
  if (registrar) rows.push({ label: 'Registrar', value: entityName(registrar) || 'not published', note: registrar.handle ? `IANA id ${registrar.handle}` : '' });
  if (events.registration) rows.push({ label: 'Registered', value: events.registration.slice(0, 10), note: isoAge(events.registration) });
  if (events.expiration) rows.push({ label: 'Expires', value: events.expiration.slice(0, 10), note: isoUntil(events.expiration) });
  if (events['last changed']) rows.push({ label: 'Last changed', value: events['last changed'].slice(0, 10) });
  if (d.status && d.status.length) rows.push({ label: 'Status', value: d.status.join(', ') });
  if (nameservers.length) rows.push({ label: 'Nameservers', value: nameservers.join(', '), mono: true });
  const abuse = abuseEmail(d.entities);
  if (abuse) rows.push({ label: 'Abuse contact', value: abuse, mono: true });
  if (d.secureDNS && typeof d.secureDNS.delegationSigned === 'boolean') {
    rows.push({ label: 'DNSSEC in registry', value: d.secureDNS.delegationSigned ? 'signed' : 'unsigned' });
  }
  section.rows = rows;
  section.data = {
    handle: d.handle,
    ldhName: d.ldhName,
    status: d.status || [],
    events,
    nameservers,
    registrar: registrar ? { name: entityName(registrar), handle: registrar.handle, ianaId: vcardValue(registrar, 'id') } : null,
    abuse
  };
  section.verdict = registrar ? 'ok' : 'note';
  section.summary = registrar
    ? `${entityName(registrar) || 'Registrar not published'}${events.registration ? `, registered ${events.registration.slice(0, 10)}` : ''}.`
    : 'Registry answered but published no registrar entity.';
  return section;
}

export async function rdapIp(ip) {
  const base = await registryForIp(ip);
  const { res, via } = await fetchRecord(base, `ip/${encodeURIComponent(ip)}`);
  const section = {
    id: 'rdap-ip',
    title: 'Network registration',
    verdict: 'note',
    summary: '',
    rows: [],
    data: null,
    sources: [source(res, `RDAP at ${via}`)]
  };
  if (!res.ok || !res.json) {
    section.verdict = res.status === 404 ? 'note' : 'error';
    section.summary = res.status === 404
      ? `The registry answered HTTP 404: it publishes no record for ${ip}.`
      : `No RDAP answer for this address (${res.error || `HTTP ${res.status}`}).`;
    return section;
  }
  const d = res.json;
  const org = findEntity(d.entities, 'registrant') || findEntity(d.entities, 'administrative');
  const rows = [];
  if (d.name) rows.push({ label: 'Network', value: d.name, mono: true });
  if (d.handle) rows.push({ label: 'Handle', value: d.handle, mono: true });
  if (d.startAddress && d.endAddress) rows.push({ label: 'Range', value: `${d.startAddress} - ${d.endAddress}`, mono: true });
  if (d.country) rows.push({ label: 'Country', value: d.country });
  if (org) rows.push({ label: 'Holder', value: entityName(org) || 'not published' });
  const abuse = abuseEmail(d.entities);
  if (abuse) rows.push({ label: 'Abuse contact', value: abuse, mono: true });
  for (const ev of d.events || []) {
    if (ev.eventAction === 'registration') rows.push({ label: 'Allocated', value: ev.eventDate.slice(0, 10) });
  }
  section.rows = rows;
  section.data = { name: d.name, handle: d.handle, start: d.startAddress, end: d.endAddress, country: d.country, holder: org ? entityName(org) : null, abuse };
  section.verdict = rows.length ? 'ok' : 'note';
  section.summary = d.name ? `Allocated to ${d.name}.` : 'Registry record has no network name.';
  return section;
}

export async function rdapAsn(asn) {
  const id = String(asn).replace(/^AS/i, '');
  const base = await registryForAsn(id);
  const { res, via } = await fetchRecord(base, `autnum/${encodeURIComponent(id)}`);
  const section = {
    id: 'rdap-asn', title: 'Autonomous system', verdict: 'note', summary: '', rows: [], data: null,
    sources: [source(res, `RDAP at ${via}`)]
  };
  if (!res.ok || !res.json) {
    section.verdict = res.status === 404 ? 'note' : 'error';
    section.summary = res.status === 404
      ? `The registry answered HTTP 404: it publishes no record for AS${id}.`
      : `No RDAP answer for AS${id} (${res.error || `HTTP ${res.status}`}).`;
    return section;
  }
  const d = res.json;
  const org = findEntity(d.entities, 'registrant') || findEntity(d.entities, 'administrative');
  if (d.name) section.rows.push({ label: 'Name', value: d.name, mono: true });
  if (d.handle) section.rows.push({ label: 'Handle', value: d.handle, mono: true });
  if (d.startAutnum && d.endAutnum) section.rows.push({ label: 'Range', value: `AS${d.startAutnum} - AS${d.endAutnum}`, mono: true });
  if (org) section.rows.push({ label: 'Holder', value: entityName(org) });
  section.verdict = section.rows.length ? 'ok' : 'note';
  section.summary = d.name ? `AS${id} is ${d.name}.` : `AS${id} record found.`;
  section.data = { name: d.name, handle: d.handle, holder: org ? entityName(org) : null };
  return section;
}

function isoAge(iso) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const years = (Date.now() - then) / (365.25 * 24 * 3600 * 1000);
  return `${years.toFixed(1)} years old`;
}

function isoUntil(iso) {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const days = Math.round((then - Date.now()) / (24 * 3600 * 1000));
  return days >= 0 ? `in ${days} days` : `${Math.abs(days)} days ago`;
}
