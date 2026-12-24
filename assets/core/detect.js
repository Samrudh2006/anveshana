// Input classification. One box, six kinds of subject.

const EMAIL = /^[^\s@]+@[^\s@.]+(\.[^\s@.]+)+$/;
const IPV4 = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}(\/(3[0-2]|[12]?\d))?$/;
const IPV6 = /^(([0-9a-f]{1,4}:){7}[0-9a-f]{1,4}|([0-9a-f]{1,4}:){1,7}:|([0-9a-f]{1,4}:){1,6}:[0-9a-f]{1,4}|([0-9a-f]{1,4}:){1,5}(:[0-9a-f]{1,4}){1,2}|([0-9a-f]{1,4}:){1,4}(:[0-9a-f]{1,4}){1,3}|([0-9a-f]{1,4}:){1,3}(:[0-9a-f]{1,4}){1,4}|([0-9a-f]{1,4}:){1,2}(:[0-9a-f]{1,4}){1,5}|[0-9a-f]{1,4}:((:[0-9a-f]{1,4}){1,6})|:((:[0-9a-f]{1,4}){1,7}|:))$/i;
const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/i;
const HANDLE = /^[a-z0-9](?:[a-z0-9._-]{0,38}[a-z0-9])?$/i;
const ASN = /^as\d{1,10}$/i;

// TLDs seen often enough that "foo.dev" is a domain while "john.doe" is a handle.
// The check is a convenience, not a registry: anything with a 2+ letter last label
// that resolves as DNS is treated as a domain by the domain module anyway.
const COMMON_TLDS = new Set(('com net org io dev app ai co me in us uk de fr nl eu tech xyz info biz site online store ' +
  'cloud page blog sh run tools works wtf live life world today space website digital network systems software ' +
  'edu gov mil int asia mobi name pro travel club design email link news photo video zone academy agency ' +
  'company consulting finance financial global group holdings industries institute international law legal ' +
  'management marketing media partners productions properties realty services solutions studio support team ' +
  'technology ventures vision ai ml codes code science engineering university college school foundation charity ' +
  'gov.in co.in net.in org.in ac.in nic.in firm.in gen.in ind.in').split(/\s+/));

const HEADER_SIGNS = ['received:', 'dkim-signature:', 'authentication-results:', 'return-path:', 'message-id:', 'received-spf:', 'x-mailer:', 'reply-to:'];

export function detect(input) {
  const raw = String(input == null ? '' : input).trim();
  if (!raw) return { kind: 'empty', value: '' };

  // A pasted header block is recognised before anything else: it contains
  // line-leading field names, which no other subject kind does.
  const lower = raw.toLowerCase();
  const signs = HEADER_SIGNS.filter((s) => lower.includes(`\n${s}`) || lower.startsWith(s));
  if (signs.length >= 2) {
    return { kind: 'headers', value: 'email headers', note: `${signs.length} header fields recognised` };
  }
  const value = raw.replace(/^https?:\/\//i, '').replace(/\/.*$/, '').replace(/^www\./i, '');

  if (EMAIL.test(raw)) {
    return { kind: 'email', value: raw.toLowerCase(), note: 'email address' };
  }
  if (ASN.test(raw)) {
    return { kind: 'asn', value: raw.toUpperCase(), note: 'autonomous system number' };
  }
  const bare = value.replace(/^\[|\]$/g, '');
  if (IPV4.test(bare)) return { kind: 'ip', value: bare, note: 'IPv4 address' };
  if (IPV6.test(bare)) return { kind: 'ip', value: bare, note: 'IPv6 address' };
  const host = bare.replace(/:\d+$/, '');
  if (IPV4.test(host)) return { kind: 'ip', value: host, note: 'IPv4 address' };

  const digits = raw.replace(/[^\d+]/g, '');
  const digitBody = digits.replace(/^\+/, '');
  const looksPhone = /^[+(]?[\d][\d\s\-().]{5,}$/.test(raw) && digitBody.length >= 7 && digitBody.length <= 15 && !/^\d{1,3}\.\d/.test(raw);
  if (looksPhone) {
    return { kind: 'phone', value: digits.startsWith('+') ? `+${digitBody}` : digitBody, note: 'phone number' };
  }
  if (DOMAIN.test(value)) {
    const tld = value.split('.').pop().toLowerCase();
    if (COMMON_TLDS.has(tld) || value.split('.').length > 2) {
      return { kind: 'domain', value: value.toLowerCase(), note: 'domain name' };
    }
    // "john.doe" style: a single dot with an unknown TLD reads as a handle.
    if (value.split('.').length === 2) return { kind: 'username', value: value.toLowerCase(), note: 'handle' };
    return { kind: 'domain', value: value.toLowerCase(), note: 'domain name' };
  }
  if (HANDLE.test(raw)) return { kind: 'username', value: raw.replace(/^@/, ''), note: 'handle' };

  return { kind: 'unknown', value: raw, note: 'could not classify' };
}

export function describeKind(kind) {
  return {
    email: 'email address',
    domain: 'domain',
    ip: 'IP address',
    phone: 'phone number',
    username: 'handle',
    asn: 'ASN',
    image: 'image',
    unknown: 'unclassified'
  }[kind] || kind;
}
