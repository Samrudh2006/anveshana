// SHA-256 over strings and bytes, plus a stable JSON serialiser so a hash
// computed in one browser matches one computed in another.

export async function sha256Hex(input) {
  const bytes = typeof input === 'string' ? new TextEncoder().encode(input) : input;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export function canonical(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const keys = Object.keys(value).sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
}

export async function chainHash(previous, item) {
  return sha256Hex(`${previous || 'genesis'}|${canonical(item)}`);
}

export function shortHash(hash, length = 12) {
  return hash ? hash.slice(0, length) : '';
}
