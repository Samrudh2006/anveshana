// A TXT record's bytes are not always printable, and the two resolvers spell them
// differently: Cloudflare keeps RFC 1035's decimal escape (\010 for a newline) and
// Google returns the byte itself. Left undecoded, the same record reads two ways.
import { cleanTxt, decodeTxtEscapes, answeredQuery, whyUnanswered } from '../assets/core/dns.js';

let pass = 0, fail = 0;
const check = (name, ok, detail = '') => {
  if (ok) { pass++; console.log(`PASS  ${name}${detail ? `  (${detail})` : ''}`); }
  else { fail++; console.log(`FAIL  ${name}${detail ? `  (${detail})` : ''}`); }
};

check('a decimal escape becomes its byte', decodeTxtEscapes('a\\010b') === 'a\nb', JSON.stringify(decodeTxtEscapes('a\\010b')));
check('an escaped backslash stays one backslash', decodeTxtEscapes('a\\\\b') === 'a\\b');
check('a plain record is untouched', decodeTxtEscapes('v=spf1 -all') === 'v=spf1 -all');
check('cleanTxt decodes a quoted record', cleanTxt('"v=spf1 include:_spf.example.com -all"') === 'v=spf1 include:_spf.example.com -all');
check('cleanTxt joins chunks then decodes', cleanTxt('"one " "two"') === 'one two', JSON.stringify(cleanTxt('"one " "two"')));
check('cleanTxt keeps a real newline as a newline', cleanTxt('"a\\010b"') === 'a\nb');

// A resolver that answered is not a resolver that said "no such record".
check('an answered query with records counts as answered', answeredQuery({ rcode: 0, answers: [{ data: 'x' }] }) === true);
check('an answered query with no records counts as answered', answeredQuery({ rcode: 0, answers: [] }) === true);
check('NXDOMAIN counts as answered, because the resolver said so', answeredQuery({ rcode: 3, answers: [] }) === true);
check('a transport error does not count as answered', answeredQuery({ rcode: null, error: 'HTTP 500', answers: [] }) === false);
check('SERVFAIL does not count as answered', answeredQuery({ rcode: 2, error: null, answers: [] }) === false);
check('no result at all does not count as answered', answeredQuery(null) === false);
check('the reason is carried for the row that reports it', whyUnanswered({ error: 'HTTP 500' }) === 'HTTP 500' && whyUnanswered({ rcode: 2 }) === 'rcode 2', `${whyUnanswered({ error: 'HTTP 500' })} / ${whyUnanswered({ rcode: 2 })}`);

console.log(`\n${pass}/${pass + fail} TXT parsing checks passed`);
process.exit(fail ? 1 : 0);
