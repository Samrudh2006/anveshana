/* Phone numbers, parsed offline.
 *
 * The numbering data is assets/phone-metadata.json, generated from Google's
 * libphonenumber metadata (Apache-2.0, https://github.com/google/libphonenumber)
 * by scripts/build_phone_metadata.py: calling code, region, and the national
 * number patterns for mobile, fixed line and VoIP.
 *
 * What this can answer without a network: whether the number is well formed,
 * which country it belongs to, and which line type its national part matches.
 * What it cannot answer without a key: the live carrier, whether the number is
 * still in service, whether it appears in a breach, and any crowdsourced name.
 * Those are labelled in the page rather than guessed at.
 */
const NAME_RE = /^\+?([0-9][0-9\s\-().]*[0-9])$/;

function digitsOnly(raw) {
  return String(raw).replace(/[^\d+]/g, "").replace(/(?!^)\+/g, "");
}

export function parse(raw, metadata) {
  const text = String(raw).trim();
  if (!NAME_RE.test(text)) {
    return { ok: false, reason: "not a phone number: use digits, spaces, dashes or brackets, with a leading + and the country code" };
  }
  const cleaned = text.replace(/[^\d+]/g, "");
  if (!cleaned.startsWith("+")) {
    return { ok: false, reason: "no country code: write the number with its country code, for example +91 for India, rather than guessing which country it belongs to" };
  }
  const rest = cleaned.slice(1);
  const codes = Object.keys(metadata).sort((a, b) => b.length - a.length);
  const matched = codes.find((code) => rest.startsWith(code));
  if (!matched) return { ok: false, reason: "unknown country calling code" };
  const national = rest.slice(matched.length);
  if (!national) return { ok: false, reason: "country code with no national number" };
  const len = national.length;
  // A published length is not a published number. The metadata also carries the
  // national number pattern per line type, and a ten-digit Indian number beginning
  // 1 is the right length for a fixed line only if it also matches that pattern -
  // length alone accepted every ten-digit string.
  const fitsPattern = (entry, kind) => {
    const pattern = entry.patterns && entry.patterns[kind];
    if (!pattern) return true;  // no pattern published: the length is all there is
    try {
      return new RegExp("^(?:" + pattern + ")$").test(national);
    } catch (err) {
      return true;  // an unparseable pattern must not turn a number into an invalid one
    }
  };
  const candidates = [];
  for (const t of metadata[matched]) {
    const byLength = ["mobile", "fixed", "voip"].filter((k) => (t[k] || []).includes(len));
    const types = byLength.filter((k) => fitsPattern(t, k));
    if (types.length) candidates.push({ region: t.region, types });
  }
  if (!candidates.length && metadata[matched].some((t) => t.patterns)) {
    return { ok: true, valid: false, code: "+" + matched, national,
             reason: "the length is published for this country but the number does not match the published pattern for any line type" };
  }
  if (!candidates.length) {
    const anyLengths = [...new Set(metadata[matched].flatMap((t) => t.any || []))].sort((a, b) => a - b);
    return { ok: true, valid: false, code: "+" + matched, national,
             reason: "the country code is known but " + len + " digits is not one of its published national lengths (" + anyLengths.join(", ") + ")" };
  }
  const best = candidates[0];
  return {
    ok: true, valid: true, code: "+" + matched, national, region: best.region,
    types: best.types,
    type: best.types.length === 1 ? best.types[0] : best.types.join(" or "),
    ambiguous: best.types.length > 1,
    otherRegions: candidates.slice(1).map((c) => c.region),
    source: "libphonenumber possible-length metadata (Apache-2.0), parsed in this page"
  };
}

export function carrier(national, code, carriers) {
  const digits = code + national;
  const table = (carriers || {})[code];
  if (!table) return null;
  let best = null;
  for (const prefix of Object.keys(table)) {
    if (digits.startsWith(prefix) && (!best || prefix.length > best.length)) best = prefix;
  }
  if (!best) return null;
  return { prefix: best, carrier: table[best],
           note: "prefix mapping from libphonenumber's carrier data, not a live lookup: it says which carrier the number was allocated to, not which network it is on today" };
}

export function circle(national, code, table) {
  if (code !== "91" || !table) return null;
  const prefix = national.slice(0, 4);
  const row = table[prefix];
  if (!row) return null;
  return { prefix, operator: row[0] || null, circle: row[1] || null,
           note: "4-digit series table for India (CC BY 4.0, hstsethi/in-mob-prefix, compiled from DoT, TRAI and Wikipedia): the circle is the licensed service area the series was allotted to" };
}

export const UNAVAILABLE = [
  { what: "live carrier and whether the number is still in service", why: "the carrier below is the allocation record, not a live lookup; a live one needs a keyed provider (Twilio Lookups, numverify, IPQualityScore), and every one of them returned 401 without a key when tested on 26 Dec 2026" },
  { what: "crowdsourced name tag", why: "needs a Truecaller account or API; the name is submitted by users and is not an official record even when it exists" },
  { what: "breach exposure", why: "needs a keyed breach API (Have I Been Pwned and similar); no keyless source returned data when tested" },
  { what: "complaints and public mentions", why: "the sites that carry them block scraping; DuckDuckGo's HTML endpoint answered with a bot check, not results" },
  { what: "which cell the number is on now, and its location", why: "the circle below is an allocation record, not a location; live location needs the carrier or law enforcement" },
  { what: "tower location, IMEI, MAC address", why: "not available to anyone outside a carrier or law enforcement; a page that shows these for a phone number is inventing them" }
];

export const FOOTPRINT = [
  { label: "Google", url: (n) => "https://www.google.com/search?q=%22" + encodeURIComponent(n) + "%22" },
  { label: "Bing", url: (n) => "https://www.bing.com/search?q=%22" + encodeURIComponent(n) + "%22" },
  { label: "DuckDuckGo", url: (n) => "https://duckduckgo.com/?q=%22" + encodeURIComponent(n) + "%22" },
  { label: "GitHub code search", url: (n) => "https://github.com/search?q=" + encodeURIComponent(n) + "&type=code" },
  { label: "Have I Been Pwned (manual)", url: () => "https://haveibeenpwned.com/" }
];
