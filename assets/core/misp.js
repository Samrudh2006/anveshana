// A MISP event for one investigation, so what Anveshana found can be pushed to
// the place an analyst already keeps indicators.
//
// The rule this file follows: only what a source actually confirmed becomes an
// attribute. A service that answered "no account" is a fact about the check, not
// an indicator, so it is counted in the event's comment and never exported as
// one. Anveshana does not judge whether a subject is malicious, so the event
// carries threat_level_id 4 (undefined) and no attribute is pushed to IDS.

// (type, category) pairs, all of them from MISP's own vocabulary:
//   link            -> External analysis   a confirmed profile URL
//   github-username -> Social network      a GitHub handle the API confirmed
//   email-src       -> Social network      an address the subject was given as
//   phone-number    -> Person              a number, in E.164
//   ip-dst          -> External analysis   an address
//   domain          -> External analysis   a registrable name
//   hostname        -> External analysis   a name that resolved
//   text            -> Person              the subject as the user typed it
const CATEGORY_FOR_TYPE = {
  link: 'External analysis',
  'github-username': 'Social network',
  'email-src': 'Social network',
  'phone-number': 'Person',
  'ip-dst': 'External analysis',
  domain: 'External analysis',
  hostname: 'External analysis',
  text: 'Person',
};

const KIND_TYPE = {
  email: 'email-src',
  phone: 'phone-number',
  ip: 'ip-dst',
  domain: 'domain',
  handle: 'text',
};

// A stable, UUID-shaped id per (tool, kind, subject, generatedAt). Not RFC 4122
// v5: it is FNV-1a over the text, formatted as a UUID so MISP accepts it, and it
// exists so re-exporting the same recorded case produces the same event.
function stableUuid(text) {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < text.length; i += 1) {
    h1 ^= text.charCodeAt(i);
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 = (Math.imul(h2 ^ text.charCodeAt(i), 0x85ebca6b) >>> 0);
  }
  const hex = (n, width) => n.toString(16).padStart(width, '0').slice(-width);
  const a = hex(h1, 8);
  const b = hex(h2 >>> 16, 4);
  const c = '5' + hex((h2 >>> 8) & 0xfff, 3);
  const d = '8' + hex(h2 & 0xfff, 3);
  const e = hex(h1 ^ h2, 8) + hex(Math.imul(h1, 31) >>> 0, 4);
  return `${a}-${b}-${c}-${d}-${e}`;
}

function attribute(type, value, comment) {
  return {
    type,
    category: CATEGORY_FOR_TYPE[type],
    value: String(value),
    to_ids: false,
    comment,
  };
}

const IPV4 = /^\d{1,3}(\.\d{1,3}){3}$/;
const IPV6 = /^[0-9a-f:]+$/i;
const HOSTNAME = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/i;

// Record values that name something the subject controls, from the sections
// where the meaning of the label is fixed: A/AAAA are addresses, NS and MX are
// host names, PTR is the name the address resolves back to. Anything that is not
// a literal address or host name (a null MX note, a port list) is not exported.
const RECORD_RULES = {
  'dns-address': { A: 'ip-dst', AAAA: 'ip-dst' },
  'dns-ns': { NS: 'hostname' },
  'dns-mail': { MX: 'hostname' },
  'ip-ptr': { PTR: 'hostname' },
};

function recordAttributes(sections) {
  const out = [];
  const seen = new Set();
  for (const section of sections || []) {
    const rules = RECORD_RULES[section.id];
    if (!rules) continue;
    for (const row of section.rows || []) {
      const label = String(row.label || '').split(' ')[0];
      const type = rules[label];
      if (!type) continue;
      const value = String(row.value || '').trim();
      const looksRight = type === 'ip-dst'
        ? (IPV4.test(value) || (value.includes(':') && IPV6.test(value)))
        : HOSTNAME.test(value);
      if (!looksRight) continue;
      const key = `${type}|${value.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(attribute(type, value, `${label} record for the subject, from ${section.title || section.id}`));
    }
  }
  return out;
}

function confirmedLinks(sections) {
  const out = [];
  for (const section of sections || []) {
    for (const row of section.rows || []) {
      if (row.verdict !== 'ok' || !row.link) continue;
      out.push({ site: row.label, link: row.link, note: row.note || '' });
    }
  }
  return out;
}

export function toMisp(caseData) {
  const { subject, kind, generatedAt, sections } = caseData;
  const links = confirmedLinks(sections);
  const attributes = [attribute(KIND_TYPE[kind] || 'text', subject,
    `subject as given, kind ${kind}`)];

  const seen = new Set();
  for (const found of links) {
    const key = `${found.site}|${found.link}`;
    if (seen.has(key)) continue;
    seen.add(key);
    attributes.push(attribute('link', found.link, `confirmed on ${found.site}`));
    if (found.site === 'GitHub') {
      const handle = found.link.replace(/\/+$/, '').split('/').pop();
      if (handle) attributes.push(attribute('github-username', handle, 'GitHub handle the API confirmed'));
    }
  }

  for (const extra of recordAttributes(sections)) {
    if (!attributes.some((a) => a.type === extra.type && a.value.toLowerCase() === extra.value.toLowerCase())) {
      attributes.push(extra);
    }
  }

  const confirmed = links.length;
  const checked = (sections || []).reduce((n, s) => n + (s.rows || []).length, 0);
  return {
    Event: {
      uuid: stableUuid(`anveshana|${kind}|${subject}|${generatedAt}`),
      info: `Anveshana: ${kind} ${subject}`,
      distribution: 0,
      threat_level_id: '4',
      analysis: 2,
      published: false,
      date: String(generatedAt || '').slice(0, 10),
      Attribute: attributes,
      Tag: [
        { name: 'anveshana:osint' },
        { name: `anveshana:kind="${kind}"` },
      ],
      comment: `${confirmed} confirmed source(s) of ${checked} checks in the recorded run; `
        + 'unconfirmed checks are not exported as attributes. Anveshana reports what a source said, '
        + 'not whether the subject is malicious: threat level is undefined and nothing is pushed to IDS.',
    },
  };
}

export function dumps(caseData) {
  return JSON.stringify(toMisp(caseData), null, 2) + '\n';
}

export { CATEGORY_FOR_TYPE };
