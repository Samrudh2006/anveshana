// A TXT record's bytes are not always printable, and the two resolvers spell them
// differently: Cloudflare keeps RFC 1035's decimal escape (\010 for a newline) and
// Google returns the byte itself. Left undecoded, the same record reads two ways.
import { cleanTxt, decodeTxtEscapes } from '../assets/core/dns.js';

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

console.log(`\n${pass}/${pass + fail} TXT parsing checks passed`);
process.exit(fail ? 1 : 0);
