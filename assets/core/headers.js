// Email header analysis. Paste the raw headers of a message and this reads the
// delivery path, the authentication verdicts the receiving server recorded, and
// whether the visible sender matches the envelope.

export function splitHeaders(raw) {
  const text = String(raw || '').replace(/\r\n/g, '\n');
  const cut = text.indexOf('\n\n');
  const headerBlock = cut === -1 ? text : text.slice(0, cut);
  const body = cut === -1 ? '' : text.slice(cut + 2);
  // Unfold continuation lines (they start with a space or tab).
  const unfolded = headerBlock.replace(/\n[ \t]+/g, ' ');
  const fields = [];
  for (const line of unfolded.split('\n')) {
    const m = line.match(/^([!-9;-~]+):\s*(.*)$/);
    if (m) fields.push({ name: m[1].toLowerCase(), value: m[2].trim() });
  }
  return { fields, body };
}

export function getAll(fields, name) {
  return fields.filter((f) => f.name === name.toLowerCase()).map((f) => f.value);
}

export function getOne(fields, name) {
  const all = getAll(fields, name);
  return all.length ? all[all.length - 1] : null;
}

function addressOf(value) {
  if (!value) return null;
  const angle = value.match(/<([^>]+)>/);
  const candidate = angle ? angle[1] : value;
  const bare = candidate.match(/[^\s<>,;]+@[^\s<>,;]+/);
  return bare ? bare[0].replace(/[.,;]$/, '').toLowerCase() : null;
}

function displayName(value) {
  if (!value) return null;
  const angle = value.indexOf('<');
  if (angle === -1) return null;
  const name = value.slice(0, angle).trim().replace(/^"|"$/g, '');
  return name || null;
}

function domainOf(address) {
  if (!address) return null;
  const at = address.lastIndexOf('@');
  return at === -1 ? null : address.slice(at + 1).toLowerCase();
}

function isPrivateIp(ip) {
  return /^10\./.test(ip) || /^127\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^169\.254\./.test(ip) || ip === '::1';
}

// One Received header, broken into the parts that matter.
export function parseReceived(value) {
  const out = { raw: value, from: null, fromIp: null, by: null, withProto: null, id: null, date: null, dateRaw: null, privateIp: false };
  const fromMatch = value.match(/\bfrom\s+([^\s;]+)/i);
  if (fromMatch) out.from = fromMatch[1].replace(/[(),;]$/, '');
  const ipMatch = value.match(/\[([0-9a-fA-F.:]+)\]/);
  if (ipMatch) {
    out.fromIp = ipMatch[1];
    out.privateIp = isPrivateIp(ipMatch[1]);
  } else {
    const bareIp = value.match(/\(([0-9]{1,3}(\.[0-9]{1,3}){3})\)/);
    if (bareIp) {
      out.fromIp = bareIp[1];
      out.privateIp = isPrivateIp(bareIp[1]);
    }
  }
  const byMatch = value.match(/\bby\s+([^\s;]+)/i);
  if (byMatch) out.by = byMatch[1].replace(/[(),;]$/, '');
  const protoMatch = value.match(/\bwith\s+([A-Za-z0-9+._-]+)/i);
  if (protoMatch) out.withProto = protoMatch[1];
  const idMatch = value.match(/\bid\s+([A-Za-z0-9._-]+)/);
  if (idMatch) out.id = idMatch[1];
  const semi = value.lastIndexOf(';');
  if (semi !== -1) {
    const dateRaw = value.slice(semi + 1).trim().replace(/\s+/g, ' ');
    out.dateRaw = dateRaw;
    const parsed = Date.parse(dateRaw);
    if (Number.isFinite(parsed)) out.date = new Date(parsed).toISOString();
  }
  return out;
}

export function parseAuthResults(values) {
  const results = [];
  for (const value of values) {
    const entry = { raw: value, spf: null, dkim: null, dmarc: null, auth: null, signatures: [], outcomes: [] };
    // One header can record several results for the same mechanism: a message
    // signed twice shows two dkim= lines, and they can disagree.
    const re = /\b(spf|dkim|dmarc)\s*=\s*([a-z]+)([^;]*)/gi;
    let m;
    while ((m = re.exec(value)) !== null) {
      const mechanism = m[1].toLowerCase();
      const verdict = m[2].toLowerCase();
      const tail = m[3] || '';
      const domain = (tail.match(/header\.d=([^\s;]+)/i) || tail.match(/smtp\.mailfrom=([^\s;]+)/i) || [])[1] || null;
      const selector = (tail.match(/header\.s=([^\s;]+)/i) || [])[1] || null;
      const reason = (tail.match(/reason="([^"]+)"/i) || [])[1] || null;
      entry.outcomes.push({ mechanism, verdict, domain, selector, reason });
      if (mechanism === 'dkim' && domain) entry.signatures.push({ domain, selector, verdict, reason });
      if (!entry[mechanism]) entry[mechanism] = verdict;
    }
    const auth = value.match(/\b(?:auth|iprev)\s*=\s*([a-z]+)/i);
    if (auth) entry.auth = auth[1].toLowerCase();
    results.push(entry);
  }
  return results;
}

export function parseDkimSignatures(values) {
  return values.map((v) => {
    const tag = (name) => {
      const m = v.match(new RegExp(`(?:^|;)\\s*${name}=([^;]+)`, 'i'));
      return m ? m[1].trim() : null;
    };
    return { domain: tag('d'), selector: tag('s'), algorithm: tag('a'), canonicalization: tag('c'), timestamp: tag('t') };
  });
}

export function runHeaders(raw, ctx = {}) {
  const emit = ctx.emit || (() => {});
  const sections = [];
  const push = (s) => { sections.push(s); emit(s); };
  const { fields, body } = splitHeaders(raw);

  if (!fields.length) {
    push({
      id: 'headers-parse', title: 'Headers', verdict: 'error',
      summary: 'No header fields found. Paste the block from the top of the message, ending at the first blank line.',
      rows: [], data: null, sources: []
    });
    return sections;
  }

  const from = getOne(fields, 'from');
  const to = getOne(fields, 'to');
  const subject = getOne(fields, 'subject');
  const date = getOne(fields, 'date');
  const messageId = getOne(fields, 'message-id');
  const returnPath = getOne(fields, 'return-path');
  const replyTo = getOne(fields, 'reply-to');

  const rows = [
    { label: 'From', value: from || 'absent' },
    { label: 'To', value: to || 'absent' },
    { label: 'Subject', value: subject || 'absent' },
    { label: 'Date', value: date || 'absent' },
    { label: 'Message-ID', value: messageId || 'absent', mono: true },
    { label: 'Header fields', value: String(fields.length), mono: true }
  ];
  push({
    id: 'headers-summary',
    title: 'Message as declared',
    verdict: 'note',
    summary: `${fields.length} header fields${subject ? `, subject "${subject.slice(0, 80)}"` : ''}.`,
    rows,
    data: { from, to, subject, date, messageId, fieldCount: fields.length, bodyBytes: body.length },
    sources: []
  });

  // Delivery path
  const received = getAll(fields, 'received').map(parseReceived);
  const path = received.slice().reverse(); // oldest first
  if (path.length) {
    const hopRows = path.map((hop, i) => {
      const previous = i > 0 ? path[i - 1] : null;
      let delay = '';
      if (previous && previous.date && hop.date) {
        const ms = new Date(hop.date) - new Date(previous.date);
        delay = ms >= 0 ? `+${(ms / 1000).toFixed(0)}s` : `${(ms / 1000).toFixed(0)}s (clock skew)`;
      }
      return {
        label: `Hop ${i + 1}`,
        value: `${hop.from || 'unknown'}${hop.fromIp ? ` [${hop.fromIp}]` : ''} -> ${hop.by || 'unknown'}${hop.withProto ? ` (${hop.withProto})` : ''}`,
        mono: true,
        note: [hop.dateRaw, delay, hop.privateIp ? 'private address' : ''].filter(Boolean).join(' | ')
      };
    });
    const external = path.filter((h) => h.fromIp && !h.privateIp);
    const origin = external.length ? external[0] : path[0];
    push({
      id: 'headers-path',
      title: 'Delivery path',
      verdict: 'note',
      summary: `${path.length} hops, oldest first. The first public address the message came from is ${origin && origin.fromIp ? origin.fromIp : 'not recorded'}.`,
      rows: hopRows,
      data: { hops: path, originIp: origin ? origin.fromIp : null },
      sources: []
    });
  }

  // Authentication as recorded by the receiving server
  const authValues = getAll(fields, 'authentication-results');
  const receivedSpf = getAll(fields, 'received-spf');
  const dkimHeaders = getAll(fields, 'dkim-signature');
  const arcSeals = getAll(fields, 'arc-seal').length;

  if (authValues.length || receivedSpf.length || dkimHeaders.length) {
    const auth = parseAuthResults(authValues);
    const sigs = parseDkimSignatures(dkimHeaders);
    const rows2 = [];
    for (const a of auth) {
      rows2.push({ label: 'SPF', value: a.spf || 'not stated', verdict: a.spf === 'pass' ? 'ok' : a.spf ? 'risk' : undefined, note: a.raw.slice(0, 160) });
      rows2.push({ label: 'DKIM', value: a.dkim || 'not stated', verdict: a.dkim === 'pass' ? 'ok' : a.dkim ? 'risk' : undefined, note: a.signatures.map((s) => `d=${s.domain} s=${s.selector}`).join(', ') });
      rows2.push({ label: 'DMARC', value: a.dmarc || 'not stated', verdict: a.dmarc === 'pass' ? 'ok' : a.dmarc ? 'risk' : undefined });
    }
    if (!auth.length && receivedSpf.length) {
      const verdict = (receivedSpf[0].match(/^\s*([a-z]+)/i) || [])[1] || 'unknown';
      rows2.push({ label: 'SPF', value: verdict.toLowerCase(), verdict: verdict.toLowerCase() === 'pass' ? 'ok' : 'risk', note: receivedSpf[0].slice(0, 160) });
    }
    for (const s of sigs) {
      rows2.push({ label: 'DKIM signature', value: `d=${s.domain || '?'} s=${s.selector || '?'} a=${s.algorithm || '?'}`, mono: true, note: s.canonicalization ? `c=${s.canonicalization}` : '' });
    }
    if (arcSeals) rows2.push({ label: 'ARC seals', value: String(arcSeals), mono: true });

    // A message can carry several Authentication-Results headers (the list's
    // own, then the filter's). The verdict that matters is the first one each
    // mechanism actually recorded.
    const outcomeList = auth.flatMap((a) => a.outcomes || []);
    const effective = {};
    const mixed = {};
    for (const mechanism of ['spf', 'dkim', 'dmarc']) {
      const verdicts = outcomeList.filter((o) => o.mechanism === mechanism).map((o) => o.verdict);
      if (!verdicts.length) { effective[mechanism] = null; continue; }
      const unique = [...new Set(verdicts)];
      effective[mechanism] = unique.length === 1 ? unique[0] : 'mixed';
      if (unique.length > 1) mixed[mechanism] = outcomeList.filter((o) => o.mechanism === mechanism);
    }
    const failed = [effective.spf, effective.dkim, effective.dmarc].filter((v) => v && v !== 'pass' && v !== 'none');
    for (const mechanism of Object.keys(mixed)) {
      for (const o of mixed[mechanism]) {
        rows2.push({ label: `DKIM ${o.verdict}`, value: `d=${o.domain || '?'} s=${o.selector || '?'}`, mono: true, verdict: o.verdict === 'pass' ? 'ok' : 'risk', note: o.reason || '' });
      }
    }
    push({
      id: 'headers-auth',
      title: 'Authentication',
      verdict: failed.length ? 'risk' : (auth.length || sigs.length ? 'ok' : 'note'),
      summary: auth.length
        ? `The receiving server recorded SPF ${effective.spf || 'not stated'}, DKIM ${effective.dkim || 'not stated'}, DMARC ${effective.dmarc || 'not stated'}.`
        : `${sigs.length} DKIM signature(s); no Authentication-Results header in this block.`,
      rows: rows2,
      data: { auth, effective, mixed, outcomes: outcomeList, receivedSpf, signatures: sigs, arcSeals },
      sources: []
    });
  } else {
    push({
      id: 'headers-auth',
      title: 'Authentication',
      verdict: 'note',
      summary: 'No Authentication-Results, Received-SPF or DKIM-Signature header. This message carries no authentication verdict, which is itself a finding.',
      rows: [], data: null, sources: []
    });
  }

  // Identity consistency
  const fromAddress = addressOf(from);
  const fromDomain = domainOf(fromAddress);
  const returnDomain = domainOf(addressOf(returnPath));
  const replyDomain = domainOf(addressOf(replyTo));
  const idDomain = messageId ? domainOf(messageId.replace(/[<>]/g, '')) : null;
  const identityRows = [];
  const flags = [];
  identityRows.push({ label: 'From domain', value: fromDomain || 'unknown', mono: true });
  identityRows.push({ label: 'Return-Path domain', value: returnDomain || 'absent', mono: true });
  if (replyDomain) identityRows.push({ label: 'Reply-To domain', value: replyDomain, mono: true });
  if (idDomain) identityRows.push({ label: 'Message-ID domain', value: idDomain, mono: true });
  if (fromDomain && returnDomain && fromDomain !== returnDomain) {
    flags.push(`Return-Path domain ${returnDomain} differs from From domain ${fromDomain}`);
  }
  if (fromDomain && replyDomain && fromDomain !== replyDomain) {
    flags.push(`Reply-To points at ${replyDomain}, not ${fromDomain}`);
  }
  if (fromDomain && idDomain && fromDomain !== idDomain) {
    flags.push(`Message-ID was generated at ${idDomain}, not ${fromDomain}`);
  }
  const name = displayName(from);
  if (name && /@/.test(name)) flags.push(`Display name contains an address: "${name}"`);
  if (fromDomain && /^xn--/.test(fromDomain.split('.').pop() || '')) flags.push(`From domain uses punycode: ${fromDomain}`);
  const publicIp = (path.find((h) => h.fromIp && !h.privateIp) || {}).fromIp;
  if (publicIp && fromDomain) identityRows.push({ label: 'First public IP', value: publicIp, mono: true, note: 'look it up in the IP module' });
  push({
    id: 'headers-identity',
    title: 'Identity consistency',
    verdict: flags.length ? 'risk' : 'ok',
    summary: flags.length ? flags.join('; ') : 'From, Return-Path, Reply-To and Message-ID agree on the domain.',
    rows: identityRows,
    data: { fromAddress, fromDomain, returnDomain, replyDomain, idDomain, displayName: name, flags, firstPublicIp: publicIp },
    sources: []
  });

  // Client fingerprint
  const clientRows = [];
  for (const name of ['x-mailer', 'user-agent', 'x-originating-ip', 'x-spam-status', 'x-spam-score', 'x-priority', 'organization']) {
    const value = getOne(fields, name);
    if (value) clientRows.push({ label: name, value: value.slice(0, 200), mono: true });
  }
  if (clientRows.length) {
    push({
      id: 'headers-client',
      title: 'Sending client',
      verdict: 'note',
      summary: 'Headers that identify the program or host that composed the message.',
      rows: clientRows,
      data: { client: Object.fromEntries(clientRows.map((r) => [r.label, r.value])) },
      sources: []
    });
  }

  // Date sanity
  const declared = date ? Date.parse(date) : NaN;
  const firstHop = path.find((h) => h.date);
  if (Number.isFinite(declared) && firstHop) {
    const skew = (new Date(firstHop.date) - declared) / 1000;
    if (Math.abs(skew) > 300) {
      push({
        id: 'headers-date',
        title: 'Clock skew',
        verdict: 'warn',
        summary: `The Date header and the first relay differ by ${Math.round(Math.abs(skew))} seconds.`,
        rows: [
          { label: 'Date header', value: new Date(declared).toISOString(), mono: true },
          { label: 'First relay', value: firstHop.date, mono: true }
        ],
        data: { declared: new Date(declared).toISOString(), firstRelay: firstHop.date, skewSeconds: Math.round(skew) },
        sources: []
      });
    }
  }

  return sections;
}
