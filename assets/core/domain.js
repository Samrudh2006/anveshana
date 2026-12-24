// The domain run: DNS, mail posture, certificate transparency, registration,
// hosting address and the fingerprint built from all of it.
import { resolveSet, query, cleanTxt, parseSpf, parseDmarc, countSpfLookups } from './dns.js';
import { source, firstError } from './http.js';
import { certificateTransparency } from './ct.js';
import { rdapDomain } from './rdap.js';
import { buildFingerprint } from './fingerprint.js';
import { ipGeo, reverseDns, shodanObserved } from './ip.js';

export async function runDomain(domain, ctx = {}) {
  const emit = ctx.emit || (() => {});
  const sections = [];
  const push = (s) => { sections.push(s); emit(s); };

  const records = await resolveSet(domain);
  const answers = (t) => (records[t] ? records[t].answers : []);
  const nxdomain = records.A && records.A.rcode === 3;

  // 1. Address records
  const addr = [...answers('A'), ...answers('AAAA')].map((a) => ({ label: a.type, value: a.data, mono: true, note: `TTL ${a.ttl}s` }));
  const cnames = answers('CNAME').map((a) => ({ label: 'CNAME', value: a.data, mono: true, note: `TTL ${a.ttl}s` }));
  push({
    id: 'dns-address',
    title: 'Address records',
    verdict: addr.length ? 'ok' : (nxdomain ? 'risk' : 'note'),
    summary: nxdomain
      ? 'The name does not exist (NXDOMAIN).'
      : addr.length ? `${addr.length} address records.` : 'No A or AAAA records. The name may be mail-only or parked.',
    rows: [...cnames, ...addr],
    data: { A: answers('A'), AAAA: answers('AAAA'), CNAME: answers('CNAME'), rcode: records.A && records.A.rcode },
    sources: [source(records.A && records.A.record, 'Cloudflare DoH'), source(records.AAAA && records.AAAA.record, 'Cloudflare DoH')].filter(Boolean)
  });

  // 2. Name servers and zone
  const ns = answers('NS').map((a) => ({ label: 'NS', value: a.data.replace(/\.$/, ''), mono: true }));
  const soa = answers('SOA')[0];
  const soaRows = soa
    ? [{ label: 'SOA', value: soa.data, mono: true, block: true, note: `TTL ${soa.ttl}s` }]
    : [];
  push({
    id: 'dns-ns',
    title: 'Name servers',
    verdict: ns.length ? 'ok' : 'note',
    summary: ns.length ? `${ns.length} authoritative name servers.` : 'No NS records returned.',
    rows: [...ns, ...soaRows],
    data: { NS: answers('NS'), SOA: answers('SOA') },
    sources: [source(records.NS && records.NS.record, 'Cloudflare DoH')].filter(Boolean)
  });

  // 3. Mail records
  const mx = answers('MX').map((a) => {
    const [pref, host] = a.data.split(/\s+/);
    if (host === '.') return { label: `MX ${pref}`, value: 'null MX - this domain accepts no mail', note: 'RFC 7505' };
    return { label: `MX ${pref}`, value: host.replace(/\.$/, ''), mono: true, note: `TTL ${a.ttl}s` };
  });
  const txtRecords = answers('TXT').map((a) => cleanTxt(a.data));
  const spf = txtRecords.find((t) => /^v=spf1\b/i.test(t));
  const dmarcRes = await query(`_dmarc.${domain}`, 'TXT');
  const dmarcTxt = dmarcRes.answers.map((a) => cleanTxt(a.data)).find((t) => /^v=DMARC1/i.test(t));
  const dmarc = parseDmarc(dmarcTxt);
  const spfParsed = parseSpf(spf);
  const mailRows = [...mx];
  mailRows.push({ label: 'SPF', value: spf ? spf : 'missing', mono: true, block: !!spf, verdict: spf ? 'ok' : 'risk' });
  if (spfParsed && spfParsed.all) {
    const qual = spfParsed.all.qualifier;
    mailRows.push({
      label: 'SPF catch-all',
      value: `${qual}all`,
      mono: true,
      note: qual === '-' ? 'strict: unlisted senders are rejected' : qual === '~' ? 'soft fail' : qual === '?' ? 'neutral: no enforcement' : 'pass: no enforcement'
    });
  }
  mailRows.push({
    label: 'DMARC',
    value: dmarc ? `p=${dmarc.p || 'none'}${dmarc.pct ? `, pct=${dmarc.pct}` : ''}${dmarc.sp ? `, sp=${dmarc.sp}` : ''}` : 'missing',
    mono: true,
    verdict: dmarc ? (dmarc.p === 'reject' ? 'ok' : dmarc.p === 'quarantine' ? 'ok' : 'note') : 'risk',
    note: dmarc && dmarc.rua ? `reports to ${dmarc.rua}` : ''
  });
  push({
    id: 'dns-mail',
    title: 'Mail records',
    verdict: !mx.length ? 'note' : (spf && dmarc ? 'ok' : 'warn'),
    summary: !mx.length
      ? 'No MX records: the domain does not receive mail.'
      : `${mx.length} mail exchangers, SPF ${spf ? 'published' : 'missing'}, DMARC ${dmarc ? `p=${dmarc.p || 'none'}` : 'missing'}.`,
    rows: mailRows,
    data: { MX: answers('MX'), SPF: spf || null, SPFparsed: spfParsed, DMARC: dmarcTxt || null, DMARCparsed: dmarc },
    sources: [source(records.MX && records.MX.record, 'Cloudflare DoH'), source(dmarcRes.record, `TXT at _dmarc.${domain}`)].filter(Boolean)
  });

  if (spfParsed) {
    const counts = await countSpfLookups(domain);
    push({
      id: 'spf-budget',
      title: 'SPF lookup budget',
      verdict: counts.count > 10 ? 'risk' : counts.count >= 8 ? 'warn' : 'ok',
      summary: `${counts.count} of the 10 DNS lookups SPF allows (RFC 7208 4.6.4).`,
      rows: counts.chain.map((c) => ({ label: c.domain, value: `${c.lookups} lookup${c.lookups === 1 ? '' : 's'}`, mono: true, note: c.includes.length ? `includes ${c.includes.join(', ')}` : '' })),
      data: counts,
      sources: []
    });
  }

  // 4. TXT records
  if (txtRecords.length) {
    push({
      id: 'dns-txt',
      title: 'TXT records',
      verdict: 'note',
      summary: `${txtRecords.length} TXT records at the apex.`,
      rows: txtRecords.map((t, i) => ({ label: `#${i + 1}`, value: t.length > 220 ? `${t.slice(0, 220)}...` : t, mono: true, block: true })),
      data: { txt: txtRecords },
      sources: [source(records.TXT && records.TXT.record, 'Cloudflare DoH')].filter(Boolean)
    });
  }

  // 5. DNSSEC
  const ds = await query(domain, 'DS');
  const dnskeys = await query(domain, 'DNSKEY');
  const signed = (ds.answers.length > 0) || (dnskeys.answers.length > 0) || (records.A && records.A.ad === true);
  push({
    id: 'dns-dnssec',
    title: 'DNSSEC',
    verdict: signed ? 'ok' : 'note',
    summary: signed ? 'The zone is signed.' : 'The zone is unsigned. Answers can be forged by a network in the path.',
    rows: [
      { label: 'DS at parent', value: String(ds.answers.length), mono: true },
      { label: 'DNSKEY in zone', value: String(dnskeys.answers.length), mono: true },
      { label: 'Validated by resolver', value: records.A && records.A.ad ? 'yes (AD bit set)' : 'no', mono: false }
    ],
    data: { DS: ds.answers, DNSKEY: dnskeys.answers, ad: records.A && records.A.ad },
    sources: [source(ds.record, 'DS query'), source(dnskeys.record, 'DNSKEY query')].filter(Boolean)
  });

  // 6. Resolver agreement
  const [gA, gNs, gMx] = await Promise.all([query(domain, 'A', 'google'), query(domain, 'NS', 'google'), query(domain, 'MX', 'google')]);
  const norm = (list, strip) => list.map((a) => (strip ? a.data.replace(/\.$/, '') : a.data)).sort().join('|');
  const checks = [
    ['A', norm(answers('A'), false), norm(gA.answers, false)],
    ['NS', norm(answers('NS'), true), norm(gNs.answers, true)],
    ['MX', norm(answers('MX'), true), norm(gMx.answers, true)]
  ];
  const disagreements = checks.filter(([, a, b]) => a !== b);
  push({
    id: 'dns-consistency',
    title: 'Resolver agreement',
    verdict: 'note',
    summary: disagreements.length
      ? `${disagreements.length} of ${checks.length} record sets differ between Cloudflare and Google. For A records that is normal on geo-balanced hosting; for NS and MX it points at a stale or split zone.`
      : 'Cloudflare and Google return the same A, NS and MX sets.',
    rows: checks.map(([type, a, b]) => ({
      label: type,
      value: a === b ? 'identical' : 'different',
      note: a === b ? '' : `Cloudflare: ${a || 'none'} | Google: ${b || 'none'}`
    })),
    data: { checks },
    sources: [source(gA.record, 'Google DoH')].filter(Boolean)
  });

  // 7. Certificate transparency
  const ct = await certificateTransparency(domain);
  push(ct);

  // 8. Registration
  const reg = await rdapDomain(domain);
  push(reg);

  // 9. Hosting address
  const firstA = answers('A')[0];
  let shodan = null;
  if (firstA) {
    const ip = firstA.data;
    const [geo, ptr, ports] = await Promise.all([ipGeo(ip), reverseDns(ip), shodanObserved(ip)]);
    shodan = ports.data;
    geo.title = `Hosting address ${ip}`;
    push(geo);
    push(ptr);
    push(ports);
  }

  // 10. Fingerprint (needs everything above)
  const fp = buildFingerprint({ dns: records, ct: ct.data, shodan });
  fp.sources = [source(records.NS && records.NS.record, 'NS records'), source(records.TXT && records.TXT.record, 'TXT records')].filter(Boolean);
  push(fp);

  return sections;
}

export function domainHeader(domain, sections) {
  const err = firstError(sections.flatMap((s) => (s.sources || []).map((src) => ({ requested: src.url, status: src.status, error: src.error }))));
  return { domain, error: err };
}
