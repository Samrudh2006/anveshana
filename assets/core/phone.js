// The phone run: what the public numbering plan actually says, and nothing more.
const lib = typeof window !== 'undefined' && window.libphonenumber ? window.libphonenumber : null;

function libphonenumber() {
  if (lib) return lib;
  if (typeof globalThis !== 'undefined' && globalThis.libphonenumber) return globalThis.libphonenumber;
  return null;
}

const TYPE_LABEL = {
  MOBILE: 'mobile',
  FIXED_LINE: 'fixed line',
  FIXED_LINE_OR_MOBILE: 'fixed line or mobile',
  TOLL_FREE: 'toll free',
  PREMIUM_RATE: 'premium rate',
  SHARED_COST: 'shared cost',
  VOIP: 'VoIP',
  PERSONAL_NUMBER: 'personal number',
  PAGER: 'pager',
  UAN: 'universal access number',
  VOICEMAIL: 'voicemail'
};

export function runPhone(raw, ctx = {}) {
  const emit = ctx.emit || (() => {});
  const sections = [];
  const push = (s) => { sections.push(s); emit(s); };
  const lp = libphonenumber();

  if (!lp) {
    push({
      id: 'phone-parse', title: 'Number', verdict: 'error',
      summary: 'The numbering-plan library did not load, so the number was not parsed.',
      rows: [{ label: 'Input', value: raw, mono: true }], data: null, sources: []
    });
    return sections;
  }

  const digits = String(raw).replace(/[^\d+]/g, '');
  const guess = digits.startsWith('+') ? digits : (digits.length === 10 ? `+91${digits}` : digits);
  let parsed = null;
  try {
    parsed = lp.parsePhoneNumberFromString(guess) || lp.parsePhoneNumberFromString(digits, 'IN');
  } catch (err) {
    parsed = null;
  }

  if (!parsed) {
    push({
      id: 'phone-parse', title: 'Number', verdict: 'risk',
      summary: 'This is not a parseable phone number in any country plan.',
      rows: [{ label: 'Input', value: raw, mono: true }], data: null, sources: []
    });
    return sections;
  }

  const type = parsed.getType ? parsed.getType() : null;
  const country = parsed.country || null;
  const valid = parsed.isValid();
  const possible = parsed.isPossible();
  const rows = [
    { label: 'E.164', value: parsed.number, mono: true },
    { label: 'International', value: parsed.formatInternational(), mono: true },
    { label: 'National', value: parsed.formatNational(), mono: true },
    { label: 'RFC 3966', value: parsed.format('RFC3966'), mono: true },
    { label: 'Country', value: country ? `${country} (+${parsed.countryCallingCode})` : `+${parsed.countryCallingCode}`, mono: false },
    { label: 'Line type', value: TYPE_LABEL[type] || type || 'unknown', mono: false, note: 'from the ITU numbering plan metadata' },
    { label: 'Valid for its plan', value: valid ? 'yes' : 'no', mono: false, note: possible ? 'right length, wrong prefix' : 'wrong length for this country' },
    { label: 'National number', value: parsed.nationalNumber, mono: true }
  ];

  push({
    id: 'phone-parse',
    title: 'Numbering plan',
    verdict: valid ? 'ok' : 'warn',
    summary: `${valid ? 'Valid' : 'Not valid'} ${country ? `${country} ` : ''}number${type ? `, ${TYPE_LABEL[type] || type}` : ''}. Parsed with libphonenumber, the numbering-plan library Google publishes.`,
    rows,
    data: {
      e164: parsed.number,
      country,
      callingCode: parsed.countryCallingCode,
      nationalNumber: parsed.nationalNumber,
      type,
      valid,
      possible,
      international: parsed.formatInternational(),
      national: parsed.formatNational(),
      rfc3966: parsed.format('RFC3966')
    },
    sources: []
  });

  // India-specific numbering-plan facts that are genuinely derivable.
  if (country === 'IN') {
    const nsn = String(parsed.nationalNumber);
    const first = nsn.charAt(0);
    const series = nsn.slice(0, 4);
    const indian = [
      { label: 'National number', value: nsn, mono: true, note: `${nsn.length} digits` },
      { label: 'Series', value: `${first}${first === '9' || first === '8' || first === '7' || first === '6' ? 'xxx' : 'xxxx'}`, mono: true, note: 'allocated block, from the TRAI national numbering plan' },
      { label: 'Prefix block', value: series, mono: true, note: 'the block the number sits in' }
    ];
    push({
      id: 'phone-india',
      title: 'Indian numbering plan',
      verdict: 'note',
      summary: `National number ${nsn}, in the ${series} block. ${first >= '6' ? 'Mobile series.' : 'Non-mobile series.'}`,
      rows: indian,
      data: { nationalNumber: nsn, block: series, mobileSeries: first >= '6' },
      sources: []
    });
  }

  // Reachability links. A link is not evidence of an account.
  const wa = `https://wa.me/${parsed.number.replace('+', '')}`;
  push({
    id: 'phone-links',
    title: 'Public contact routes',
    verdict: 'note',
    summary: 'These links open the number in each service. They do not prove an account exists, and the tool does not claim that.',
    rows: [
      { label: 'WhatsApp', value: wa, mono: true, link: wa },
      { label: 'Dial', value: parsed.number, mono: true, link: `tel:${parsed.number}` }
    ],
    data: { whatsapp: wa },
    sources: []
  });

  return sections;
}
