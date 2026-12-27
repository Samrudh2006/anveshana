// A redirect target chosen by a third party is not a URL this tool decided on.
//
// In the CLI the fetch runs on the operator's machine, which has a private
// network, so a hop that lands on a private, loopback, link-local, CGNAT or
// metadata address is refused and recorded by name. In the browser fetch exposes
// no intermediate 3xx at all, so the page can only report a final URL that
// differs - that is written down as a limit rather than pretended away.
//
// The servers here are on loopback on purpose: the first URL is the one the tool
// chose and is not policed, every redirect target is.
import { createServer } from 'node:http';
import { fetchJSON, source } from '../assets/core/http.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

const server = createServer((req, res) => {
  const target = {
    '/to-metadata': 'http://169.254.169.254/latest/meta-data/',
    '/to-loopback': `http://127.0.0.1:${port}/ok`,
    '/to-private': 'http://10.0.0.7/',
    '/to-file': 'file:///etc/passwd',
    '/to-cgnat': 'http://100.64.1.1/'
  }[req.url];
  if (target) {
    res.writeHead(302, { location: target });
    res.end();
    return;
  }
  res.writeHead(200, { 'content-type': 'application/json' });
  res.end('{"ok":true}');
});
let port = 0;
await new Promise((resolve) => server.listen(0, '127.0.0.1', () => { port = server.address().port; resolve(); }));

try {
  const direct = await fetchJSON(`http://127.0.0.1:${port}/ok`, { timeout: 5000 });
  check('the URL the tool chose is fetched normally', direct.ok && direct.json && direct.json.ok === true, `status ${direct.status}`);

  for (const [path, needle, label] of [
    ['/to-metadata', '169.254.169.254', 'metadata address'],
    ['/to-loopback', '127.0.0.1', 'loopback address'],
    ['/to-private', '10.0.0.7', 'private address'],
    ['/to-cgnat', '100.64.1.1', 'carrier-grade NAT address'],
    ['/to-file', 'http and https', 'non-http scheme']
  ]) {
    const r = await fetchJSON(`http://127.0.0.1:${port}${path}`, { timeout: 5000 });
    check(`a redirect to a ${label} is refused`, !r.ok && /redirect refused/.test(r.error || ''), r.error || 'no error recorded');
    check(`  and the refusal names ${needle}`, (r.error || '').includes(needle), (r.error || '').slice(0, 90));
  }

  const refused = await fetchJSON(`http://127.0.0.1:${port}/to-metadata`, { timeout: 5000 });
  const prov = source(refused, 'redirect probe');
  check('the provenance line records the refusal by name', !!prov.refused && /169\.254\.169\.254/.test(prov.refused), prov.refused);
  check('the provenance line still records the URL that was asked for', prov.url === `http://127.0.0.1:${port}/to-metadata`, prov.url);
  check('the redirect status is kept on the record', refused.status === 302, `status ${refused.status}`);
} finally {
  server.close();
}

console.log(`\n${pass}/${pass + fail} redirect checks passed`);
process.exit(fail ? 1 : 0);
