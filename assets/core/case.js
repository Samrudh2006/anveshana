// Case workspace. Everything lives in this browser; nothing is uploaded.
import { canonical, chainHash } from './hash.js';

const KEY = 'anveshana.cases.v1';

// Hash the shape the item will have after a round trip through storage.
// JSON drops undefined fields, so hashing the in-memory object and then
// verifying the stored copy produced a different digest for the same item.
function normalize(value) {
  return JSON.parse(JSON.stringify(value));
}
let memoryFallback = null;

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : { cases: [], current: null };
  } catch (err) {
    if (!memoryFallback) memoryFallback = { cases: [], current: null };
    return memoryFallback;
  }
}

function write(state) {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch (err) {
    memoryFallback = state;
  }
}

export function listCases() {
  return read().cases.slice().sort((a, b) => (b.updatedAt || '').localeCompare(a.updatedAt || ''));
}

export function currentCaseId() {
  return read().current;
}

export function setCurrentCase(id) {
  const state = read();
  state.current = id;
  write(state);
}

export function getCase(id) {
  return read().cases.find((c) => c.id === id) || null;
}

export function createCase(name, subject) {
  const state = read();
  const now = new Date().toISOString();
  const item = {
    id: `case-${Date.now().toString(36)}`,
    name: name || `Case ${now.slice(0, 10)}`,
    subject: subject || '',
    createdAt: now,
    updatedAt: now,
    items: [],
    head: null
  };
  state.cases.push(item);
  state.current = item.id;
  write(state);
  return item;
}

export function renameCase(id, name, subject) {
  const state = read();
  const c = state.cases.find((x) => x.id === id);
  if (!c) return null;
  if (name) c.name = name;
  if (subject !== undefined) c.subject = subject;
  c.updatedAt = new Date().toISOString();
  write(state);
  return c;
}

export function deleteCase(id) {
  const state = read();
  state.cases = state.cases.filter((c) => c.id !== id);
  if (state.current === id) state.current = state.cases[0] ? state.cases[0].id : null;
  write(state);
}

export async function addItem(caseId, { query, kind, section }) {
  const state = read();
  const c = state.cases.find((x) => x.id === caseId);
  if (!c) return null;
  const body = {
    seq: c.items.length + 1,
    module: section.id,
    title: section.title,
    verdict: section.verdict,
    summary: section.summary,
    rows: section.rows || [],
    data: section.data || null,
    sources: section.sources || [],
    query,
    kind,
    addedAt: new Date().toISOString()
  };
  const prevHash = c.head || null;
  const hash = await chainHash(prevHash, normalize(body));
  const item = { id: `item-${Date.now().toString(36)}-${body.seq}`, ...body, prevHash, hash };
  c.items.push(item);
  c.head = hash;
  c.updatedAt = item.addedAt;
  write(state);
  return item;
}

export async function removeItem(caseId, itemId) {
  const state = read();
  const c = state.cases.find((x) => x.id === caseId);
  if (!c) return null;
  c.items = c.items.filter((i) => i.id !== itemId);
  write(state);
  // Re-hash the remaining chain so verification still means something.
  return rehash(caseId);
}

export async function rehash(caseId) {
  const state = read();
  const c = state.cases.find((x) => x.id === caseId);
  if (!c) return null;
  let prev = null;
  for (let i = 0; i < c.items.length; i++) {
    const item = c.items[i];
    const body = {
      seq: i + 1, module: item.module, title: item.title, verdict: item.verdict,
      summary: item.summary, rows: item.rows, data: item.data, sources: item.sources,
      query: item.query, kind: item.kind, addedAt: item.addedAt
    };
    const hash = await chainHash(prev, normalize(body));
    item.seq = i + 1;
    item.prevHash = prev;
    item.hash = hash;
    prev = hash;
  }
  c.head = prev;
  c.updatedAt = new Date().toISOString();
  write(state);
  return c;
}

export async function verifyChain(c) {
  if (!c || !c.items.length) return { ok: true, checked: 0, broken: null };
  let prev = null;
  for (const item of c.items) {
    const body = {
      seq: item.seq, module: item.module, title: item.title, verdict: item.verdict,
      summary: item.summary, rows: item.rows, data: item.data, sources: item.sources,
      query: item.query, kind: item.kind, addedAt: item.addedAt
    };
    const expected = await chainHash(prev, normalize(body));
    if (expected !== item.hash || item.prevHash !== prev) {
      return { ok: false, checked: item.seq, broken: item.id, expected };
    }
    prev = item.hash;
  }
  return { ok: true, checked: c.items.length, broken: null };
}

export function importCase(json) {
  const state = read();
  const c = json && json.case ? json.case : json;
  if (!c || !c.id || !Array.isArray(c.items)) throw new Error('Not an Anveshana case file');
  state.cases = state.cases.filter((x) => x.id !== c.id);
  state.cases.push(c);
  state.current = c.id;
  write(state);
  return c;
}

export function caseAsJSON(c) {
  return {
    tool: 'anveshana',
    version: 1,
    exportedAt: new Date().toISOString(),
    case: c
  };
}

export { canonical };
