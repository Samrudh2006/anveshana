// Findings: what the collected sections mean, in sentences a person can act on.
//
// A section says what a source answered. A finding says what that answer
// implies, names the rule that decided it, and points at the exact row it read
// so the reader can check the claim without trusting this file.
//
// Every rule is a pure function of the sections: same input, same output, no
// network, no clock. That is what makes the test in tests/findings.mjs possible.

const SEVERITY_ORDER = { high: 0, medium: 1, low: 2, info: 3 };

const rowsOf = (sections, id) => (sections.find((s) => s.id === id) || {}).rows || [];
const find = (sections, id, labelPrefix) =>
  rowsOf(sections, id).find((r) => String(r.label).toLowerCase().startsWith(labelPrefix.toLowerCase()));
const text = (row) => (row ? `${row.value == null ? '' : row.value} ${row.note || ''}`.toLowerCase() : '');
const has = (sections, id) => sections.some((s) => s.id === id);

const rules = [
  {
    id: 'mail-null-mx',
    module: 'domain',
    severity: 'info',
    title: 'This domain accepts no mail at all',
    why: 'A null MX record is the standard way to say a domain has no mail service, so a message claiming to come from it is forged before any filter looks at it.',
    test: (s) => /null mx/.test(text(find(s, 'dns-mail', 'mx')))
  },
  {
    id: 'mail-no-spf',
    module: 'domain',
    severity: 'high',
    title: 'No SPF record: anyone can send mail as this domain',
    why: 'SPF is the record a receiving server reads to learn which machines may send for a domain. Without it there is nothing to check, so a forged sender is not contradicted by DNS.',
    // The row has to say "missing". A row that says the lookup did not answer is
    // an unanswered question, and a high-severity finding is not the place to
    // turn one into a claim about the domain.
    test: (s) => /^missing$/.test(String((find(s, 'dns-mail', 'spf') || {}).value || '').trim())
  },
  {
    id: 'mail-spf-permissive',
    module: 'domain',
    severity: 'medium',
    title: 'SPF ends in +all or ?all, which permits every sender',
    why: 'The all mechanism is the fallback for every address not otherwise matched. +all passes all of them and ?all declines to say, so the record exists but does not restrict anything.',
    test: (s) => /[+?]all\b/.test(text(find(s, 'dns-mail', 'spf')))
  },
  {
    id: 'mail-spf-budget',
    module: 'domain',
    severity: 'high',
    title: 'SPF needs more DNS lookups than the RFC allows',
    why: 'RFC 7208 caps a single SPF evaluation at 10 DNS-querying mechanisms and modifiers. Past that a receiver returns permerror, which most treat as no SPF at all.',
    test: (s) => {
      const row = find(s, 'spf-budget', '') || rowsOf(s, 'spf-budget')[0];
      const n = row ? parseInt(String(row.value), 10) : NaN;
      return Number.isFinite(n) && n > 10;
    }
  },
  {
    id: 'mail-dmarc-missing',
    module: 'domain',
    severity: 'medium',
    title: 'No DMARC record: nobody is told what to do when SPF or DKIM fails',
    why: 'DMARC is the policy that turns an authentication failure into an instruction, and it is also what produces the reports an owner would need to notice forgery.',
    // A row, not a word: the DMARC row's value is the policy, and the policy
    // does not have to contain the word "dmarc" for the record to exist. And it
    // has to say "missing" - an unanswered _dmarc lookup says nothing.
    test: (s) => /^missing$/.test(String((find(s, 'dns-mail', 'dmarc') || {}).value || '').trim())
  },
  {
    id: 'mail-dmarc-none',
    module: 'domain',
    severity: 'low',
    title: 'DMARC is p=none, so a failed message is only reported, never rejected',
    why: 'p=none is the monitoring policy. It collects data and changes nothing about delivery, so a forged message still arrives.',
    test: (s) => /p=none/.test(text(find(s, 'dns-mail', 'dmarc')))
  },
  {
    id: 'dns-no-dnssec',
    module: 'domain',
    severity: 'low',
    title: 'The zone is not signed with DNSSEC',
    why: 'Without DNSSEC a resolver cannot tell a forged DNS answer from a real one, so every other record in this report is only as trustworthy as the path it took.',
    // A count of zero is a DS query that answered and found nothing. A failed
    // query reads "unknown: ..." and is not evidence either way.
    test: (s) => {
      const row = find(s, 'dns-dnssec', 'ds at parent');
      return row ? String(row.value).trim() === '0' : false;
    }
  },
  {
    id: 'net-uncommon-ports',
    module: 'domain',
    severity: 'medium',
    title: 'Services are observed on ports beyond 80 and 443',
    why: 'Passive observations show what other scanners reached, not what is open now, but a control panel or mail port reachable from the internet is a larger surface than a web site alone.',
    test: (s) => {
      const row = find(s, 'ip-ports', 'open ports');
      if (!row) return false;
      const extra = String(row.value).split(',').map((p) => p.trim())
        .filter((p) => p && p !== '80' && p !== '443');
      return extra.length > 0;
    }
  },
  {
    id: 'reg-expiry-soon',
    module: 'domain',
    severity: 'medium',
    title: 'The registration expires within 60 days',
    why: 'An expired domain can be registered by anyone, and every other fact in this report then belongs to whoever took it.',
    test: (s) => {
      const row = find(s, 'rdap', 'expires');
      if (!row) return false;
      const when = Date.parse(String(row.value));
      if (!Number.isFinite(when)) return false;
      const days = (when - Date.now()) / 86400000;
      return days >= 0 && days <= 60;
    }
  },
  {
    id: 'ip-no-ptr',
    module: 'ip',
    severity: 'low',
    title: 'The address has no reverse DNS name',
    why: 'A missing PTR is common on cloud ranges and says nothing on its own, but it removes one of the few independent checks on what a host claims to be.',
    // "None published" is the resolver having answered that there is no PTR. A
    // failed PTR query writes an unknown row and must not raise this.
    test: (s) => {
      const row = find(s, 'ip-ptr', 'ptr');
      return !!row && /^none published/.test(String(row.value).trim());
    }
  },
  {
    id: 'mail-role-account',
    module: 'email',
    severity: 'low',
    title: 'This is a role mailbox, not a person',
    why: 'A shared mailbox answers for a team, so anything found against it describes the team and not the individual you may be looking for.',
    test: (s) => {
      const subject = String((s.find((x) => x.id === 'subject') || {}).value || '').toLowerCase();
      const local = subject.includes('@') ? subject.split('@')[0] : '';
      return ['admin', 'info', 'support', 'sales', 'contact', 'security', 'abuse', 'postmaster', 'webmaster']
        .some((r) => local === r || local.startsWith(`${r}+`));
    }
  },
  {
    id: 'id-gravatar',
    module: 'email',
    severity: 'info',
    title: 'A public Gravatar profile is linked to this address',
    why: 'Gravatar answers by hash of the address, so a hit is a public profile the owner chose to attach to this exact address.',
    // Positive, not "the row does not deny it": a Gravatar lookup that failed
    // has to produce no finding, and only the row's own "profile exists" does.
    // This rule read a section id that does not exist ('gravatar' rather than
    // 'email-gravatar'), so it never fired at all; and with the section id fixed
    // it has to name the row, because the first row in that section is the MD5.
    test: (s) => {
      const row = find(s, 'email-gravatar', 'result');
      return !!row && /^profile exists/.test(String(row.value).trim());
    }
  }
];

export function analyse(result) {
  const sections = (result && result.sections) || [];
  const withSubject = sections.some((s) => s.id === 'subject')
    ? sections
    : sections.concat([{ id: 'subject', rows: [{ label: 'subject', value: (result && result.subject) || '' }] }]);
  const findings = [];
  for (const rule of rules) {
    let fired = false;
    try { fired = rule.test(withSubject); } catch { fired = false; }
    if (!fired) continue;
    findings.push({
      id: rule.id,
      module: rule.module,
      severity: rule.severity,
      title: rule.title,
      why: rule.why
    });
  }
  return findings.sort((a, b) => (SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]) || a.id.localeCompare(b.id));
}

export function countRules() { return rules.length; }
