// Handle checks, limited to the services whose public APIs actually answer
// "does this account exist" without a key or a sign-in.
import { fetchJSON, fetchText, source } from './http.js';

const enc = encodeURIComponent;

export const SITES = [
  {
    id: 'github',
    label: 'GitHub',
    url: (u) => `https://api.github.com/users/${enc(u)}`,
    profile: (u) => `https://github.com/${u}`,
    read: (j) => j && j.login ? [
      ['Name', j.name], ['Repos', j.public_repos], ['Followers', j.followers], ['Joined', j.created_at && j.created_at.slice(0, 10)], ['Company', j.company], ['Location', j.location], ['Blog', j.blog]
    ] : null,
    missing: (r) => r.status === 404
  },
  {
    id: 'gitlab',
    label: 'GitLab',
    url: (u) => `https://gitlab.com/api/v4/users?username=${enc(u)}`,
    profile: (u) => `https://gitlab.com/${u}`,
    read: (j) => Array.isArray(j) && j.length ? (() => {
      const u = j.find((x) => (x.username || '').toLowerCase() === String(j.__handle || '').toLowerCase()) || j[0];
      return [['Name', u.name], ['State', u.state], ['Joined', u.created_at && u.created_at.slice(0, 10)], ['Projects', u.projects_limit]];
    })() : null,
    missing: () => false
  },
  {
    id: 'keybase',
    label: 'Keybase',
    url: (u) => `https://keybase.io/_/api/1.0/user/lookup.json?username=${enc(u)}`,
    profile: (u) => `https://keybase.io/${u}`,
    read: (j) => j && j.them ? [['Name', j.them.profile && j.them.profile.full_name], ['Proofs', (j.them.proofs_summary && (j.them.proofs_summary.all || []).length) || 0]] : null,
    missing: () => false
  },
  {
    id: 'devto',
    label: 'DEV.to',
    url: (u) => `https://dev.to/api/users/by_username?url=${enc(u)}`,
    profile: (u) => `https://dev.to/${u}`,
    // by_username answers for near-matches, so the returned handle must match exactly.
    read: (j, handle) => (j && j.username && j.username.toLowerCase() === String(handle || '').toLowerCase())
      ? [['Name', j.name], ['Joined', j.joined_at], ['Summary', j.summary]] : null,
    missing: (r) => r.status === 404
  },
  {
    id: 'huggingface',
    label: 'Hugging Face',
    url: (u) => `https://huggingface.co/api/users/${enc(u)}/overview`,
    profile: (u) => `https://huggingface.co/${u}`,
    read: (j) => j && (j.fullname || j.user || j._id) ? [['Name', j.fullname || j.user], ['Models', j.numModels], ['Datasets', j.numDatasets], ['Pro', j.isPro ? 'yes' : 'no']] : null,
    missing: (r) => r.status === 404
  },
  {
    id: 'bluesky',
    label: 'Bluesky',
    url: (u) => `https://public.api.bsky.app/xrpc/com.atproto.identity.resolveHandle?handle=${enc(`${u}.bsky.social`)}`,
    profile: (u) => `https://bsky.app/profile/${u}.bsky.social`,
    read: (j) => j && j.did ? [['DID', j.did], ['Handle', j.handle || `${j.did}`]] : null,
    // A handle on a custom domain cannot be guessed from the name, so a miss
    // here only means there is no <name>.bsky.social account.
    absentLabel: 'no .bsky.social handle',
    missing: (r) => r.status === 400 || r.status === 404
  },
  {
    id: 'codeforces',
    label: 'Codeforces',
    url: (u) => `https://codeforces.com/api/user.info?handles=${enc(u)}`,
    profile: (u) => `https://codeforces.com/profile/${u}`,
    read: (j) => j && j.status === 'OK' && j.result && j.result.length ? [['Rating', j.result[0].rating], ['Rank', j.result[0].rank], ['Country', j.result[0].country], ['Organisation', j.result[0].organization]] : null,
    // An absent handle is a 400 with {"status":"FAILED","comment":"handles: User
    // with handle X not found"}, not a 404. Read as an error it was reported as
    // "could not check" on every invented handle: the 28 Dec latency run had 12 of
    // 12 Codeforces checks errored, five of them this answer.
    missing: (r) => r.status === 400 && /not found/i.test(r.text || '')
  },
  {
    id: 'stackoverflow',
    label: 'Stack Overflow',
    url: (u) => `https://api.stackexchange.com/2.3/users?inname=${enc(u)}&site=stackoverflow&pagesize=5`,
    profile: (u) => `https://stackoverflow.com/users?tab=Reputation&filter=all&search=${enc(u)}`,
    read: (j) => {
      const items = (j && j.items) || [];
      return items.length ? items.map((i) => ['Reputation', i.reputation]).slice(0, 1) : null;
    },
    missing: () => false
  },
  {
    id: 'hackernews',
    label: 'Hacker News',
    url: (u) => `https://hacker-news.firebaseio.com/v0/user/${enc(u)}.json`,
    profile: (u) => `https://news.ycombinator.com/user?id=${enc(u)}`,
    read: (j) => j && j.id ? [['Karma', j.karma], ['Joined', j.created ? new Date(j.created * 1000).toISOString().slice(0, 10) : null], ['About', (j.about || '').replace(/<[^>]+>/g, '').slice(0, 120)]] : null,
    missing: () => false
  },
  {
    id: 'codeberg',
    label: 'Codeberg',
    url: (u) => `https://codeberg.org/api/v1/users/${enc(u)}`,
    profile: (u) => `https://codeberg.org/${u}`,
    read: (j) => j && j.login ? [['Name', j.full_name], ['Joined', j.created && j.created.slice(0, 10)], ['Repos', j.public_repos], ['Location', j.location]] : null,
    missing: (r) => r.status === 404
  },
  {
    id: 'mastodon',
    label: 'Mastodon (mastodon.social)',
    url: (u) => `https://mastodon.social/api/v1/accounts/lookup?acct=${enc(u)}`,
    profile: (u) => `https://mastodon.social/@${u}`,
    read: (j) => j && j.username ? [['Display name', j.display_name], ['Joined', j.created_at && j.created_at.slice(0, 10)], ['Statuses', j.statuses_count], ['Followers', j.followers_count]] : null,
    missing: (r) => r.status === 404
  },
  {
    id: 'lichess',
    label: 'Lichess',
    // Public API, no key. Documented rate limit: one request per second per IP
    // (https://lichess.org/api#section/Introduction/Rate-limiting), so calls to
    // this site are spaced rather than fired together.
    minIntervalMs: 1100,
    url: (u) => `https://lichess.org/api/user/${enc(u)}`,
    profile: (u) => `https://lichess.org/@/${u}`,
    read: (j) => j && j.username ? [['Title', j.title], ['Games', j.count && j.count.all], ['Joined', j.createdAt && new Date(j.createdAt).toISOString().slice(0, 10)]] : null,
    missing: (r) => r.status === 404
  },
  {
    id: 'codewars',
    label: 'Codewars',
    // Public API, no key. The docs ask for a maximum of 4 requests per second
    // (https://dev.codewars.com/#rate-limiting).
    minIntervalMs: 260,
    url: (u) => `https://www.codewars.com/api/v1/users/${enc(u)}`,
    profile: (u) => `https://www.codewars.com/users/${u}`,
    read: (j) => j && j.username ? [['Name', j.name], ['Honor', j.honor], ['Clan', j.clan]] : null,
    missing: (r) => r.status === 404
  },
  {
    id: 'npm',
    label: 'npm',
    url: (u) => `https://registry.npmjs.org/-/v1/search?text=maintainer:${enc(u)}&size=1`,
    profile: (u) => `https://www.npmjs.com/~${u}`,
    read: (j) => j && typeof j.total === 'number' ? (j.total > 0 ? [['Packages maintained', j.total]] : null) : null,
    missing: () => false
  }
];

// One site, one handle. Exported because the accuracy test has to score the
// code the tool actually runs; a second copy of this logic in the test is how
// the test and the tool drift apart.
// A documented rate limit is a property of the source, not of the caller's luck.
// Without this, a bulk run fired every handle at Lichess at once and every one of
// them came back 429: 12 of 12 in the 28 Dec latency run.
const nextSlot = new Map();
const blocked = new Set();
async function pace(site) {
  const gap = site.minIntervalMs || 0;
  if (!gap) return;
  const now = Date.now();
  const slot = Math.max(now, nextSlot.get(site.id) || 0);
  nextSlot.set(site.id, slot + gap);
  if (slot > now) await new Promise((resolve) => setTimeout(resolve, slot - now));
}

export async function checkHandleSite(site, handle) {
  const clean = String(handle).replace(/^@/, '');
  {
    await pace(site);
    const url = site.url(clean);
    const headers = site.id === 'github' ? { accept: 'application/vnd.github+json' } : {};
    let res = await fetchJSON(url, { timeout: 10000, headers });
    // A rate limit is not an answer about the account. One retry, after the delay
    // the service asks for when it says, otherwise a little over a second: Lichess
    // documents one request per second and DEV.to throttles bursts, and a bulk run
    // hits both.
    if (res.status === 429 && !blocked.has(site.id)) {
      const asked = Number((res.headers && res.headers.get && res.headers.get('retry-after')) || 0);
      const wait = Math.min(1500, asked > 0 ? asked * 1000 : 600);
      await new Promise((resolve) => setTimeout(resolve, wait));
      res = await fetchJSON(url, { timeout: 10000, headers });
      // A source that says 429 twice in one session is refusing this client, not
      // asking for a pause. Remembering that stops a bulk run paying the wait once
      // per handle: the first measurement of a single run showed 4.2 s median with
      // most of it in waits for sources that were going to refuse anyway.
      if (res.status === 429) blocked.add(site.id);
    }
    let found = false;
    let fields = null;
    if (res.ok && res.json !== undefined) {
      if (site.id === 'gitlab' && Array.isArray(res.json)) {
        res.json.__handle = clean;
        const exact = res.json.find((x) => (x.username || '').toLowerCase() === clean.toLowerCase());
        if (exact) { found = true; fields = [['Name', exact.name], ['State', exact.state], ['Joined', exact.created_at && exact.created_at.slice(0, 10)]]; }
      } else {
        fields = site.read(res.json, clean);
        found = !!fields;
      }
    }
    // The Firebase endpoint answers null for an account that has never posted,
    // while the profile page still carries it. Before reporting absence, read
    // the page: a real account is not a "no account".
    // A page that did not answer is a check that did not run. The 2026-12-27
    // head-to-head run reported @torvalds as "no account" on Hacker News from a
    // page read that came back empty under concurrency, while the page itself
    // carried the account - absence has to be the service saying so, never a
    // read that failed.
    let pageError = null;
    if (!found && site.id === 'hackernews' && res.ok && res.json === null) {
      const page = await fetchText(site.profile(clean), { timeout: 10000, headers: { accept: 'text/html' } });
      if (page.status === 200 && !/no such user/i.test(page.text) && /karma:<\/td>/.test(page.text)) {
        const created = /created:<\/td><td><span class="age"><a[^>]*>([^<]+)<\/a>/.exec(page.text);
        const karma = /karma:<\/td><td>(\d+)/.exec(page.text);
        found = true;
        fields = [['Karma', karma ? karma[1] : null], ['Joined', created ? created[1] : null], ['Source', 'profile page, the API returned no record']];
      } else if (page.error || page.status !== 200 || !page.text) {
        pageError = page.error || `profile page answered HTTP ${page.status} with nothing`;
      }
    }
    return { site, res, found, fields, pageError };
  }
}

// "0 of 14" is two different answers depending on whether the other fourteen said
// no or were never asked successfully, and "3 could not be checked" is not much use
// to a reader who cannot see which three. The count stays, and the sources are named.
// The counts come from the rows themselves, because that is where the verdicts are.
// Reading a verdict off the raw results is how the "could not be checked" clause
// came to be dead code: the field did not exist there, so the count was always zero.
export function summariseAccounts({ handle, total, rows = [] }) {
  const found = rows.filter((r) => r.verdict === 'ok').length;
  const absent = rows.filter((r) => r.verdict !== 'ok' && r.verdict !== 'error').length;
  const failed = rows.filter((r) => r.verdict === 'error').map((r) => ({
    label: r.label,
    reason: (String(r.value).match(/check failed \((.*)\)$/) || [])[1] || r.note || 'no answer'
  }));
  const names = failed.slice(0, 3).map((f) => `${f.label} (${f.reason})`).join(', ');
  const more = failed.length > 3 ? ` and ${failed.length - 3} more` : '';
  const refused = failed.length ? `; refused: ${names}${more}` : '';
  if (found) {
    return `${found} of ${total} services answered that @${handle} exists` +
      (failed.length ? `, and ${failed.length} could not be checked${refused}` : '') + '.';
  }
  if (failed.length) {
    return `No service answered that @${handle} exists, but ${failed.length} of ${total} could not be checked${refused} - this is not the same as a clean absence.`;
  }
  return `No service answered that @${handle} exists: all ${absent} services that were checked answered no.`;
}

export async function runUsername(handle, ctx = {}) {
  const emit = ctx.emit || (() => {});
  const sections = [];
  const clean = String(handle).replace(/^@/, '');
  const results = await Promise.all(SITES.map((site) => checkHandleSite(site, clean)));

  const rows = results.map(({ site, res, found, fields, pageError }) => {
    // Absence has to be the service saying so (its own 404 or its own null
    // body). A rate limit or any other status means the check did not run, and
    // reporting that as "no account" would be a wrong answer dressed as one.
    // A 200 with a body that is not JSON is the service talking past the
    // question (DEV.to answers "Retry later" under load). That is a failed
    // check, not an account that does not exist.
    const unreadable = res.ok && res.json === undefined && res.text !== '';
    const saysAbsent = site.missing ? site.missing(res) : res.status === 404;
    const unexplained = !found && !saysAbsent && !res.ok;
    const err = pageError || res.error || (unexplained ? `HTTP ${res.status}` : null)
      || (unreadable ? 'response was not JSON' : null);
    return {
      label: site.label,
      value: found ? 'account found' : (err ? `check failed (${err})` : (site.absentLabel || 'no account')),
      note: fields ? fields.filter(([, v]) => v !== null && v !== undefined && v !== '').map(([k, v]) => `${k}: ${v}`).join(' | ') : (res.status ? `HTTP ${res.status}` : ''),
      link: found ? site.profile(clean) : null,
      verdict: found ? 'ok' : (err ? 'error' : 'note')
    };
  });

  const foundCount = rows.filter((r) => r.verdict === 'ok').length;
  const failedCount = rows.filter((r) => r.verdict === 'error').length;
  const summary = summariseAccounts({ handle: clean, total: SITES.length, rows });
  sections.push({
    id: 'username-accounts',
    title: 'Accounts found',
    verdict: foundCount ? 'ok' : (failedCount ? 'warn' : 'note'),
    summary: summary + ' Only services with a public, keyless API are checked here.',
    rows,
    data: {
      handle: clean,
      found: results.filter((r) => r.found).map((r) => ({ site: r.site.label, url: r.site.profile(clean), fields: r.fields })),
      checked: SITES.map((s) => s.label)
    },
    sources: results.map((r) => source(r.res, r.site.label)).filter(Boolean)
  });

  const links = [
    ['X', `https://x.com/${clean}`], ['Instagram', `https://instagram.com/${clean}`], ['Reddit', `https://reddit.com/user/${clean}`],
    ['Telegram', `https://t.me/${clean}`], ['Medium', `https://medium.com/@${clean}`], ['YouTube', `https://youtube.com/@${clean}`],
    ['Pinterest', `https://pinterest.com/${clean}`], ['TikTok', `https://tiktok.com/@${clean}`], ['Twitch', `https://twitch.tv/${clean}`],
    ['Kaggle', `https://kaggle.com/${clean}`], ['PyPI', `https://pypi.org/user/${clean}/`], ['Docker Hub', `https://hub.docker.com/u/${clean}`],
    ['LeetCode', `https://leetcode.com/${clean}`], ['HackerRank', `https://hackerrank.com/profile/${clean}`], ['Behance', `https://behance.net/${clean}`]
  ];
  sections.push({
    id: 'username-links',
    title: 'Manual checks',
    verdict: 'note',
    summary: 'These services do not answer a keyless cross-origin request, so the tool links to them and does not claim a result either way.',
    rows: links.map(([label, url]) => ({ label, value: url, mono: true, link: url })),
    data: { links: links.map(([label, url]) => ({ label, url })) },
    sources: []
  });

  return sections;
}

export const USERNAME_SITE_COUNT = SITES.length;
