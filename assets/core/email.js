// The email run: domain mail posture, then the public traces an address leaves.
import { query, cleanTxt, parseSpf, parseDmarc, parseDkim, countSpfLookups, answeredQuery, whyUnanswered } from './dns.js';
import { fetchText, fetchJSON, source } from './http.js';

const DISPOSABLE = new Set(('mailinator.com guerrillamail.com 10minutemail.com temp-mail.org throwawaymail.com yopmail.com ' +
  'sharklasers.com guerrillamailblock.com grr.la guerrillamail.info guerrillamail.biz guerrillamail.de guerrillamail.net ' +
  'guerrillamail.org spam4.me tempail.com tempmail.com tempmail.net dispostable.com maildrop.cc getnada.com nada.email ' +
  'trashmail.com trashmail.net mailnesia.com mintemail.com mohmal.com emailondeck.com fakeinbox.com spamgourmet.com ' +
  'mytemp.email tempinbox.com burnermail.io mailcatch.com inboxbear.com discard.email discardmail.com emailfake.com ' +
  'generator.email luxusmail.org temp-mail.io 10mail.org mailto.plus fexbox.org fexpost.com').split(/\s+/));

const ROLE = new Set(('admin administrator postmaster hostmaster webmaster abuse security support info contact sales billing ' +
  'office hello help noreply no-reply donotreply mailer-daemon jobs hr careers press media legal privacy compliance ' +
  'root system devops it noc soc').split(/\s+/));

const DKIM_SELECTORS = ['default', 'google', 'selector1', 'selector2', 'k1', 'k2', 's1', 's2', 'mail', 'dkim', 'sig', 'mandrill', 'amazonses', 'cm'];

export function splitEmail(email) {
  const at = email.lastIndexOf('@');
  return { local: email.slice(0, at), domain: email.slice(at + 1).toLowerCase() };
}

export async function runEmail(email, ctx = {}) {
  const emit = ctx.emit || (() => {});
  const sections = [];
  const push = (s) => { sections.push(s); emit(s); };
  const { local, domain } = splitEmail(email);

  // 1. Address shape
  const tags = [];
  if (ROLE.has(local.toLowerCase())) tags.push('role account');
  if (DISPOSABLE.has(domain)) tags.push('disposable mail provider');
  if (local.includes('+')) tags.push('plus-addressed');
  if (/^\d+$/.test(local)) tags.push('numeric local part');
  push({
    id: 'email-shape',
    title: 'Address',
    verdict: tags.includes('disposable mail provider') ? 'warn' : 'note',
    summary: tags.length ? tags.join(', ') : 'A normal-looking mailbox.',
    rows: [
      { label: 'Local part', value: local, mono: true },
      { label: 'Domain', value: domain, mono: true },
      { label: 'Normalised', value: email.toLowerCase().trim(), mono: true }
    ],
    data: { local, domain, tags },
    sources: []
  });

  // 2. Mail posture of the domain
  const [mxRes, txtRes, dmarcRes] = await Promise.all([
    query(domain, 'MX'), query(domain, 'TXT'), query(`_dmarc.${domain}`, 'TXT')
  ]);
  const txt = txtRes.answers.map((a) => cleanTxt(a.data));
  const spf = txt.find((t) => /^v=spf1\b/i.test(t));
  const dmarcTxt = dmarcRes.answers.map((a) => cleanTxt(a.data)).find((t) => /^v=DMARC1/i.test(t));
  const dmarc = parseDmarc(dmarcTxt);
  const spfParsed = parseSpf(spf);
  const mxHosts = mxRes.answers.map((a) => a.data.split(/\s+/).pop().replace(/\.$/, ''));
  // The same distinction the domain module makes: a lookup that failed is not a
  // record that is absent, and "missing" is a claim about the domain.
  const txtKnown = answeredQuery(txtRes);
  const dmarcKnown = answeredQuery(dmarcRes);

  const dkimFound = [];
  const dkimChecks = await Promise.all(DKIM_SELECTORS.map((sel) => query(`${sel}._domainkey.${domain}`, 'TXT').then((r) => ({ sel, r }))));
  for (const { sel, r } of dkimChecks) {
    for (const a of r.answers) {
      const parsed = parseDkim(cleanTxt(a.data));
      if (parsed) dkimFound.push({ selector: sel, keyType: parsed.k || 'unknown', flags: parsed.t || '', created: parsed.t || '' });
    }
  }

  const postureRows = [];
  postureRows.push({ label: 'MX', value: mxHosts.length ? mxHosts.join(', ') : 'none', mono: true });
  postureRows.push({
    label: 'SPF',
    value: spf || (txtKnown ? 'missing' : `unknown: the TXT lookup did not answer (${whyUnanswered(txtRes)})`),
    mono: true, block: !!spf, verdict: spf ? 'ok' : (txtKnown ? 'risk' : 'error')
  });
  postureRows.push({
    label: 'DMARC',
    value: dmarc
      ? `p=${dmarc.p || 'none'}${dmarc.pct ? `, pct=${dmarc.pct}` : ''}`
      : (dmarcKnown ? 'missing' : `unknown: the _dmarc TXT lookup did not answer (${whyUnanswered(dmarcRes)})`),
    mono: true, verdict: dmarc ? (dmarc.p === 'reject' ? 'ok' : 'note') : (dmarcKnown ? 'risk' : 'error'),
    note: dmarc && dmarc.rua ? dmarc.rua : ''
  });
  postureRows.push({ label: 'DKIM selectors found', value: dkimFound.length ? dkimFound.map((d) => `${d.selector} (${d.keyType})`).join(', ') : `none of ${DKIM_SELECTORS.length} common selectors`, mono: true, note: dkimFound.length ? '' : 'a missing selector only means it is not one of the names probed' });

  push({
    id: 'email-posture',
    title: 'Domain mail posture',
    verdict: !mxHosts.length ? 'note' : (spf && dmarc ? 'ok' : 'warn'),
    summary: !mxHosts.length
      ? 'The domain has no MX records, so it cannot receive mail.'
      : `Mail handled by ${mxHosts.length} exchangers. SPF ${spf ? 'published' : (txtKnown ? 'missing' : 'unknown: the TXT lookup did not answer')}, ` +
        `DMARC ${dmarc ? `p=${dmarc.p || 'none'}` : (dmarcKnown ? 'missing' : 'unknown: the _dmarc lookup did not answer')}, ${dkimFound.length} DKIM selectors found.`,
    rows: postureRows,
    data: { mx: mxHosts, spf: spf || null, spfParsed, dmarc: dmarcTxt || null, dmarcParsed: dmarc, dkim: dkimFound, spfKnown: txtKnown, dmarcKnown },
    sources: [source(mxRes.record, 'MX'), source(txtRes.record, 'TXT'), source(dmarcRes.record, '_dmarc TXT')].filter(Boolean)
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

  // 3. Gravatar
  const hash = md5(email.toLowerCase().trim());
  const avatarUrl = `https://gravatar.com/avatar/${hash}?d=404&s=200`;
  const grav = await fetchText(avatarUrl, { timeout: 8000 });
  // The endpoint is asked with d=404, so 404 is the service saying "no profile"
  // and 200 is it saying "here it is". Anything else - a rate limit, a 5xx, a
  // connection that never opened - is the question going unanswered, and "no
  // Gravatar for this address" would be a claim the request never earned.
  const gravExists = grav.status === 200;
  const gravAbsent = grav.status === 404;
  const gravWhy = grav.error || `HTTP ${grav.status}`;
  push({
    id: 'email-gravatar',
    title: 'Gravatar',
    verdict: gravExists ? 'ok' : (gravAbsent ? 'note' : 'warn'),
    summary: gravExists
      ? 'A Gravatar profile is registered for this address.'
      : gravAbsent
        ? 'No Gravatar for this address.'
        : `Gravatar did not answer (${gravWhy}), so whether a profile is registered is unknown.`,
    rows: [
      { label: 'MD5', value: hash, mono: true },
      {
        label: 'Result',
        value: gravExists ? 'profile exists' : (gravAbsent ? 'no profile' : `unknown: ${gravWhy}`),
        verdict: gravExists ? 'ok' : (gravAbsent ? 'note' : 'error'),
        note: gravAbsent || gravExists ? `HTTP ${grav.status}` : ''
      }
    ],
    data: { hash, exists: gravExists, avatar: gravExists ? avatarUrl : null, known: gravExists || gravAbsent },
    sources: [source(grav, 'Gravatar avatar endpoint with d=404')]
  });

  // 4. GitHub commits authored with this address
  const ghUrl = `https://api.github.com/search/commits?q=${encodeURIComponent(`author-email:${email}`)}&per_page=5`;
  const gh = await fetchJSON(ghUrl, { headers: { accept: 'application/vnd.github+json' }, timeout: 12000 });
  if (gh.ok && gh.json && typeof gh.json.total_count === 'number') {
    const logins = [...new Set((gh.json.items || []).map((i) => i.author && i.author.login).filter(Boolean))];
    push({
      id: 'email-github',
      title: 'GitHub commits',
      verdict: gh.json.total_count ? 'ok' : 'note',
      summary: gh.json.total_count
        ? `${gh.json.total_count} commits on GitHub carry this address as author.`
        : 'No public GitHub commits carry this address.',
      rows: [
        { label: 'Commits found', value: String(gh.json.total_count), mono: true, note: gh.json.incomplete_results ? 'incomplete result set' : '' },
        ...logins.map((l) => ({ label: 'Account', value: l, mono: true, link: `https://github.com/${l}` })),
        ...((gh.json.items || []).slice(0, 5).map((i) => ({ label: 'Repo', value: i.repository && i.repository.full_name, mono: true, note: i.commit && i.commit.author ? i.commit.author.date : '' })))
      ],
      data: { total: gh.json.total_count, logins, items: (gh.json.items || []).map((i) => ({ repo: i.repository && i.repository.full_name, date: i.commit && i.commit.author && i.commit.author.date, sha: i.sha })) },
      sources: [source(gh, 'GitHub commit search by author email')]
    });
  } else {
    push({
      id: 'email-github',
      title: 'GitHub commits',
      verdict: gh.status === 403 ? 'warn' : 'error',
      summary: gh.status === 403
        ? 'GitHub rate limit hit for unauthenticated search. Try again in a minute.'
        : `GitHub commit search failed (${gh.error || `HTTP ${gh.status}`}).`,
      rows: [],
      data: null,
      sources: [source(gh, 'GitHub commit search by author email')]
    });
  }

  // 5. Keybase
  const kb = await fetchJSON(`https://keybase.io/_/api/1.0/user/lookup.json?email=${encodeURIComponent(email)}`, { timeout: 10000 });
  const kbThem = kb.ok && kb.json && kb.json.them && kb.json.them[0];
  push({
    id: 'email-keybase',
    title: 'Keybase',
    verdict: kbThem ? 'ok' : 'note',
    summary: kbThem ? `Linked to Keybase user ${kbThem.basics && kbThem.basics.username}.` : 'No Keybase account for this address.',
    rows: kbThem
      ? [
          { label: 'Username', value: kbThem.basics.username, mono: true, link: `https://keybase.io/${kbThem.basics.username}` },
          { label: 'Full name', value: (kbThem.profile && kbThem.profile.full_name) || 'not published' },
          { label: 'Proofs', value: String((kbThem.proofs_summary && (kbThem.proofs_summary.all || []).length) || 0), mono: true, note: ((kbThem.proofs_summary && kbThem.proofs_summary.all) || []).map((p) => p.proof_type).join(', ') }
        ]
      : [{ label: 'Result', value: 'no account' }],
    data: kbThem ? { username: kbThem.basics.username, fullName: kbThem.profile && kbThem.profile.full_name, proofs: (kbThem.proofs_summary && kbThem.proofs_summary.all) || [] } : null,
    sources: [source(kb, 'Keybase user lookup by email')]
  });

  // 6. PGP key published for the address
  const pgp = await fetchText(`https://keys.openpgp.org/vks/v1/by-email/${encodeURIComponent(email)}`, { timeout: 10000 });
  push({
    id: 'email-pgp',
    title: 'PGP key',
    verdict: pgp.status === 200 ? 'ok' : 'note',
    summary: pgp.status === 200 ? 'A public key is published for this address on keys.openpgp.org.' : 'No verified key for this address on keys.openpgp.org.',
    rows: [{ label: 'keys.openpgp.org', value: pgp.status === 200 ? 'key found' : 'no key', note: `HTTP ${pgp.status}` }],
    data: { found: pgp.status === 200 },
    sources: [source(pgp, 'keys.openpgp.org lookup by email')]
  });

  // 7. HIBP catalogue for the domain (the free endpoint; per-account exposure needs a paid key)
  const hibp = await loadHibpCatalog();
  if (hibp.error) {
    push({
      id: 'email-hibp', title: 'Breach catalogue', verdict: 'error',
      summary: `HIBP catalogue unavailable (${hibp.error}).`,
      rows: [], data: null, sources: hibp.sources
    });
  } else {
    const hits = hibp.breaches.filter((b) => (b.Domain || '').toLowerCase() === domain);
    const total = hits.reduce((sum, b) => sum + (b.PwnCount || 0), 0);
    push({
      id: 'email-hibp',
      title: 'Breach catalogue',
      verdict: hits.length ? 'warn' : 'ok',
      summary: hits.length
        ? `${hits.length} breach${hits.length === 1 ? '' : 's'} in the HIBP catalogue involve this domain, ${total.toLocaleString()} accounts in total. Whether this specific mailbox appears needs HIBP's paid account API, which this tool does not use.`
        : 'No breach in the HIBP catalogue is filed under this domain.',
      rows: hits.length
        ? hits.map((b) => ({ label: b.BreachDate, value: b.Title, note: `${(b.PwnCount || 0).toLocaleString()} accounts, data: ${(b.DataClasses || []).join(', ')}` }))
        : [{ label: 'Catalogue', value: `${hibp.breaches.length} breaches checked`, mono: true, note: `catalogue fetched ${hibp.at}` }],
      data: { domain, hits: hits.map((b) => ({ name: b.Name, title: b.Title, date: b.BreachDate, accounts: b.PwnCount, classes: b.DataClasses })), catalogueSize: hibp.breaches.length },
      sources: hibp.sources
    });
  }

  return sections;
}

let hibpCache = null;

export async function loadHibpCatalog() {
  if (hibpCache) return hibpCache;
  const res = await fetchJSON('https://haveibeenpwned.com/api/v3/breaches', { timeout: 20000 });
  if (!res.ok || !Array.isArray(res.json)) {
    hibpCache = { error: res.error || `HTTP ${res.status}`, sources: [source(res, 'HIBP breach catalogue')] };
    return hibpCache;
  }
  hibpCache = {
    breaches: res.json,
    at: res.at,
    sources: [source(res, `HIBP breach catalogue (${res.json.length} entries)`)]
  };
  return hibpCache;
}

// MD5, needed because Gravatar keys on it and Web Crypto does not offer it.
export function md5(input) {
  function rotl(x, c) { return (x << c) | (x >>> (32 - c)); }
  function add(a, b) { return (a + b) | 0; }
  const bytes = new TextEncoder().encode(input);
  const len = bytes.length;
  const withPad = new Uint8Array((((len + 8) >> 6) + 1) * 64);
  withPad.set(bytes);
  withPad[len] = 0x80;
  const bitLen = len * 8;
  const view = new DataView(withPad.buffer);
  view.setUint32(withPad.length - 8, bitLen >>> 0, true);
  view.setUint32(withPad.length - 4, Math.floor(bitLen / 4294967296), true);

  let a0 = 0x67452301, b0 = 0xefcdab89, c0 = 0x98badcfe, d0 = 0x10325476;
  const S = [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22,
    5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20,
    4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23,
    6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21];
  const K = new Int32Array(64);
  for (let i = 0; i < 64; i++) K[i] = Math.floor(Math.abs(Math.sin(i + 1)) * 4294967296) | 0;

  for (let chunk = 0; chunk < withPad.length; chunk += 64) {
    const M = new Int32Array(16);
    for (let i = 0; i < 16; i++) M[i] = view.getInt32(chunk + i * 4, true);
    let A = a0, B = b0, C = c0, D = d0;
    for (let i = 0; i < 64; i++) {
      let F, g;
      if (i < 16) { F = (B & C) | (~B & D); g = i; }
      else if (i < 32) { F = (D & B) | (~D & C); g = (5 * i + 1) % 16; }
      else if (i < 48) { F = B ^ C ^ D; g = (3 * i + 5) % 16; }
      else { F = C ^ (B | ~D); g = (7 * i) % 16; }
      F = add(add(add(F, A), K[i]), M[g]);
      A = D; D = C; C = B;
      B = add(B, rotl(F, S[i]));
    }
    a0 = add(a0, A); b0 = add(b0, B); c0 = add(c0, C); d0 = add(d0, D);
  }
  const out = new Uint8Array(16);
  const ov = new DataView(out.buffer);
  ov.setInt32(0, a0, true); ov.setInt32(4, b0, true); ov.setInt32(8, c0, true); ov.setInt32(12, d0, true);
  return [...out].map((b) => b.toString(16).padStart(2, '0')).join('');
}
