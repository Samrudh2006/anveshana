// Claim validator. Fake lookup reports print every field so they look complete.
// This lists the fields those reports show, and why none of them can come from
// the input you gave it.

const FIELDS = {
  phone: [
    { field: 'Owner name', why: 'There is no public name registry for phone numbers. In India subscriber details are held by the operator and released only to the subscriber or on lawful request.' },
    { field: 'Owner address, hometown', why: 'Same source as the name: the operator subscriber record. Nothing public maps a number to an address.' },
    { field: 'IMEI', why: 'An IMEI identifies a handset, not a number. The number-to-handset pairing exists only in operator equipment registers; no public source derives one from the other.' },
    { field: 'MAC address', why: 'A MAC address is a local-network hardware identifier. It is never carried with a call or a message and is not linked to a phone number in any public data.' },
    { field: 'Live location, tower locations', why: 'Cell-site records belong to the operator and are released only under legal process. No public API returns them.' },
    { field: 'Tracking history', why: 'Would require carrier records or access to the device. Nothing public produces it.' },
    { field: 'Call and SMS history', why: 'Call detail records are operator data, available to the subscriber or on lawful request.' },
    { field: 'Social profiles', why: 'Some services let you look a number up if the owner enabled that. That is a per-service feature and the person can switch it off; it is not a public record.' },
    { field: 'Photo', why: 'No public source returns a photo for a number.' },
    { field: 'Personality from numerology', why: 'Not a data source at all. Any personality text in such a report is generated prose.' }
  ],
  email: [
    { field: 'Password', why: 'Not derivable from an address. A site that prints one is fabricating it or distributing stolen credentials.' },
    { field: 'Breached passwords', why: 'HIBP never returns passwords. Any service showing "passwords found for this email" is either guessing or republishing a leak.' },
    { field: 'Owner name, address, phone', why: 'Only published if the person put it in a public profile (Gravatar, Keybase, a PGP key, a website). This tool shows those when they exist and says when they do not.' },
    { field: 'IMEI, MAC address', why: 'Handset and network hardware identifiers have no relationship to an email address.' },
    { field: 'Location', why: 'Only what the person published. Mail headers can reveal a sending IP in some old clients, which is not a location record.' },
    { field: 'Account list across every site', why: 'Most services do not answer "does this email have an account". This tool only reports the services whose public API actually answers that question.' }
  ],
  domain: [
    { field: 'Owner name and home address', why: 'Registries redact registrant data by default since GDPR. The RDAP record shows what the registry publishes, which is usually the registrar only.' },
    { field: 'Owner email', why: 'Same redaction. Where a registrar publishes an abuse address, that is shown as the abuse contact, not as the owner.' },
    { field: 'Hosting location of a person', why: 'A server address is not a person\'s address. IP geolocation resolves to a data centre, often in another country.' },
    { field: 'All visitors, all users', why: 'Not public. Any site claiming traffic or visitor identities for a domain is guessing or selling analytics it does not have.' }
  ],
  username: [
    { field: 'Real name and address', why: 'A handle is not an identity record. Only what the person published on a profile can be reported.' },
    { field: 'Email address', why: 'Some services publish a contact address; most do not. Absence is not evidence either way.' },
    { field: 'Private messages, followers-only posts', why: 'Not public and not reachable without an account and the owner\'s permission.' }
  ],
  ip: [
    { field: 'Person using the address', why: 'An IP identifies a network endpoint at a moment in time, not a person. Attribution needs the ISP\'s subscriber record and a legal request.' },
    { field: 'Exact street address', why: 'IP geolocation resolves to a city or an ISP facility at best, and is frequently wrong by hundreds of kilometres.' }
  ]
};

const SUPPORTED = {
  phone: 'Format, country, line type, validity, numbering-plan block. Public spam reports are not included: the services that hold them forbid scraping and none offers a free API.',
  email: 'MX, SPF, DMARC, DKIM selectors, SPF lookup budget, Gravatar, Keybase, PGP key, GitHub commits authored with the address, HIBP catalogue matches for the domain.',
  domain: 'DNS records, mail posture, DNSSEC, resolver agreement, certificate transparency names, RDAP registration, hosting network, passive port observations.',
  username: 'Existence and public profile facts on the services whose public APIs answer, plus direct links to the rest for a manual check.',
  ip: 'Network owner, ASN, geolocation to city level, reverse DNS, passive port and CVE observations.'
};

export function claimValidation(kind) {
  const fields = FIELDS[kind];
  if (!fields) return null;
  return {
    id: 'claims',
    title: 'Claim validator',
    verdict: 'note',
    summary: `A "full report" on a ${kind} usually lists the ${fields.length} fields below. None of them can be derived from this input by any public source. What this tool can establish: ${SUPPORTED[kind]}`,
    rows: fields.map((f) => ({ label: f.field, value: 'not derivable from this input', note: f.why })),
    data: { kind, unsupportable: fields, supported: SUPPORTED[kind] },
    sources: []
  };
}

export const CLAIM_KINDS = Object.keys(FIELDS);
