// Infrastructure fingerprint. Every line names the record it was read from,
// so a reader can check the claim instead of trusting it.
import { cleanTxt } from './dns.js';

const NS = [
  [/\.ns\.cloudflare\.com$|cloudflare\.com$/i, 'Cloudflare DNS'],
  [/\.awsdns-\d+\.(com|net|org|co\.uk)$/i, 'AWS Route 53'],
  [/\.azure-dns\.(com|net|info|org)$/i, 'Azure DNS'],
  [/ns-cloud-[a-z]\d?\.googledomains\.com$|\.google\.com$/i, 'Google Cloud DNS'],
  [/\.domaincontrol\.com$/i, 'GoDaddy DNS'],
  [/\.dnsimple\.com$/i, 'DNSimple'],
  [/\.nsone\.net$/i, 'NS1'],
  [/\.p01\.dynect\.net$|\.dynect\.net$/i, 'Oracle Dyn'],
  [/\.ultradns\.(com|net|org)$/i, 'UltraDNS'],
  [/\.gandi\.net$/i, 'Gandi'],
  [/\.registrar-servers\.com$/i, 'Namecheap DNS'],
  [/\.hostinger\.(com|in)$/i, 'Hostinger DNS'],
  [/\.digitalocean\.com$/i, 'DigitalOcean DNS'],
  [/\.linode\.com$/i, 'Linode DNS'],
  [/\.vultr\.com$/i, 'Vultr DNS'],
  [/\.hetzner\.(com|de)$/i, 'Hetzner DNS'],
  [/\.ovh\.net$/i, 'OVH DNS'],
  [/\.dnspod\.net$/i, 'DNSPod'],
  [/\.alidns\.com$/i, 'Alibaba Cloud DNS'],
  [/\.yandex\.(net|com)$/i, 'Yandex DNS'],
  [/\.porkbun\.com$/i, 'Porkbun DNS'],
  [/\.siteground\.net$/i, 'SiteGround DNS'],
  [/\.cloudns\.net$/i, 'ClouDNS'],
  [/\.name\.com$/i, 'Name.com DNS']
];

const MX = [
  [/\.google\.com$|\.googlemail\.com$/i, 'Google Workspace mail'],
  [/\.outlook\.com$|\.protection\.outlook\.com$|\.microsoft\.com$/i, 'Microsoft 365 mail'],
  [/\.zoho\.(com|in|eu)$/i, 'Zoho Mail'],
  [/\.pphosted\.com$|\.proofpoint\.com$/i, 'Proofpoint mail filter'],
  [/\.mimecast\.com$/i, 'Mimecast mail filter'],
  [/\.barracudanetworks\.com$/i, 'Barracuda mail filter'],
  [/\.messagelabs\.com$|\.symanteccloud\.com$/i, 'Symantec mail filter'],
  [/\.yandex\.net$/i, 'Yandex Mail'],
  [/\.qq\.com$/i, 'Tencent Exmail'],
  [/\.mail\.ru$/i, 'Mail.ru'],
  [/\.secureserver\.net$/i, 'GoDaddy mail'],
  [/\.ionos\.(com|de)$|\.1and1\.com$/i, 'IONOS mail'],
  [/\.hostinger\.com$/i, 'Hostinger mail'],
  [/\.fastmail\.com$|\.messagingengine\.com$/i, 'Fastmail'],
  [/\.improvmx\.com$/i, 'ImprovMX forwarding'],
  [/\.forwardemail\.net$/i, 'Forward Email'],
  [/\.mxroute\.com$/i, 'MXroute'],
  [/\.protonmail\.ch$|\.proton\.me$/i, 'Proton Mail'],
  [/\.gmx\.(net|com)$/i, 'GMX mail'],
  [/\.rackspace\.com$/i, 'Rackspace mail'],
  [/\.registrar-servers\.com$/i, 'Namecheap mail'],
  [/\.zoho\.com$/i, 'Zoho Mail']
];

const TARGET = [
  [/\.vercel-dns\.com$|\.vercel\.app$/i, 'Vercel hosting'],
  [/\.netlify\.app$|\.netlify\.com$/i, 'Netlify hosting'],
  [/\.github\.io$/i, 'GitHub Pages'],
  [/\.pages\.dev$/i, 'Cloudflare Pages'],
  [/\.herokudns\.com$|\.herokuapp\.com$/i, 'Heroku'],
  [/\.firebaseapp\.com$|\.web\.app$/i, 'Firebase Hosting'],
  [/\.cloudfront\.net$/i, 'AWS CloudFront'],
  [/\.akamaiedge\.net$|\.akamai\.net$|\.edgekey\.net$/i, 'Akamai CDN'],
  [/\.fastly\.net$|\.fastlylb\.net$/i, 'Fastly CDN'],
  [/\.azurefd\.net$|\.azurewebsites\.net$|\.trafficmanager\.net$/i, 'Azure hosting'],
  [/\.elasticbeanstalk\.com$/i, 'AWS Elastic Beanstalk'],
  [/\.s3\.amazonaws\.com$|\.s3-website[.-]/i, 'AWS S3 website'],
  [/\.myshopify\.com$/i, 'Shopify'],
  [/\.squarespace\.com$/i, 'Squarespace'],
  [/\.wixsite\.com$/i, 'Wix'],
  [/\.webflow\.io$/i, 'Webflow'],
  [/\.wordpress\.com$/i, 'WordPress.com'],
  [/\.wpengine\.com$/i, 'WP Engine'],
  [/\.kinsta\.com$|\.kinstacdn\.com$/i, 'Kinsta'],
  [/\.ghost\.io$/i, 'Ghost'],
  [/\.notion\.site$/i, 'Notion Sites'],
  [/\.onrender\.com$/i, 'Render'],
  [/\.railway\.app$/i, 'Railway'],
  [/\.fly\.dev$/i, 'Fly.io'],
  [/\.deno\.dev$/i, 'Deno Deploy'],
  [/\.ngrok\.io$/i, 'ngrok tunnel'],
  [/\.gitlab\.io$/i, 'GitLab Pages'],
  [/\.surge\.sh$/i, 'Surge'],
  [/\.carrd\.co$/i, 'Carrd'],
  [/\.readthedocs\.io$/i, 'Read the Docs'],
  [/\.sendgrid\.net$/i, 'SendGrid (email)'],
  [/\.mailgun\.org$/i, 'Mailgun (email)'],
  [/\.klaviyo\.com$/i, 'Klaviyo (email)'],
  [/\.hubspotemail\.net$|\.hubspot\.com$/i, 'HubSpot'],
  [/\.zendesk\.com$/i, 'Zendesk'],
  [/\.statuspage\.io$/i, 'Atlassian Statuspage'],
  [/\.helpscoutdocs\.com$/i, 'Help Scout docs']
];

const TXT = [
  [/^google-site-verification=/i, 'Google Search Console verification'],
  [/^MS=ms\d+/i, 'Microsoft 365 domain verification'],
  [/^atlassian-domain-verification=/i, 'Atlassian verification'],
  [/^shopify-verification=/i, 'Shopify verification'],
  [/^facebook-domain-verification=/i, 'Meta domain verification'],
  [/^stripe-verification=/i, 'Stripe verification'],
  [/^zoom-site-verification=/i, 'Zoom verification'],
  [/^adobe-idp-site-verification=/i, 'Adobe verification'],
  [/^docusign=/i, 'DocuSign verification'],
  [/^apple-domain-verification=/i, 'Apple verification'],
  [/^notion-domain-verification=/i, 'Notion verification'],
  [/^hubspot-developer-verification=/i, 'HubSpot verification'],
  [/^status-page-domain-verification=/i, 'Statuspage verification'],
  [/^sentry-verification=/i, 'Sentry verification'],
  [/^postmark-domain-verification=/i, 'Postmark verification'],
  [/^miro-verification=/i, 'Miro verification'],
  [/^loom-site-verification=/i, 'Loom verification'],
  [/^canva-site-verification=/i, 'Canva verification'],
  [/^airtable-verification=/i, 'Airtable verification'],
  [/^cisco-ci-domain-verification=/i, 'Cisco verification'],
  [/^1password-site-verification=/i, '1Password verification'],
  [/^logmein-verification=/i, 'LogMeIn verification'],
  [/^v=spf1/i, 'SPF policy'],
  [/^v=DMARC1/i, 'DMARC policy'],
  [/^v=DKIM1/i, 'DKIM public key'],
  [/^k=rsa;\s*p=/i, 'DKIM public key'],
  [/^_github-pages-challenge/i, 'GitHub Pages domain challenge'],
  [/^_gitlab-pages-verification/i, 'GitLab Pages verification'],
  [/^yandex-verification=/i, 'Yandex verification'],
  [/^baidu-site-verification=/i, 'Baidu verification'],
  [/^openai-domain-verification=/i, 'OpenAI domain verification']
];

function scan(list, values, kind, out) {
  for (const value of values) {
    for (const [re, label] of list) {
      if (re.test(value)) {
        const existing = out.find((o) => o.service === label);
        if (existing) {
          if (!existing.evidence.includes(value)) existing.evidence.push(value);
        } else {
          out.push({ service: label, kind, evidence: [value] });
        }
      }
    }
  }
}

export function buildFingerprint({ dns, ct, shodan }) {
  const found = [];
  const get = (type) => (dns && dns[type] ? dns[type].answers.map((a) => a.data) : []);

  scan(NS, get('NS').map((v) => v.replace(/\.$/, '')), 'name servers', found);
  scan(MX, get('MX').map((v) => v.split(/\s+/).pop().replace(/\.$/, '')), 'mail exchangers', found);

  const targets = [...get('CNAME'), ...get('A'), ...get('AAAA')].map((v) => v.replace(/\.$/, ''));
  scan(TARGET, targets, 'hosting target', found);

  const txt = get('TXT').map(cleanTxt);
  scan(TXT, txt, 'TXT record', found);

  const cpes = (shodan && shodan.cpes) || [];
  for (const cpe of cpes) {
    const parts = String(cpe).split(':');
    let vendor = null;
    let product = null;
    if (parts[0] === 'cpe' && parts[1] === '/a') { vendor = parts[2]; product = parts[3]; }
    else if (parts[0] === 'cpe' && parts[1] === '2.3') { vendor = parts[3]; product = parts[4]; }
    const label = vendor && product ? `${vendor} ${product}` : cpe;
    const existing = found.find((f) => f.service === label && f.kind === 'software');
    if (existing) existing.evidence.push(cpe);
    else found.push({ service: label, kind: 'software', evidence: [cpe] });
  }

  const issuers = ct && ct.issuers ? Object.keys(ct.issuers) : [];
  for (const issuer of issuers) {
    found.push({ service: issuer, kind: 'certificate authority', evidence: [`${ct.issuers[issuer]} certificates in CT logs`] });
  }

  const rows = found.map((f) => ({
    label: f.kind,
    value: f.service,
    note: f.evidence.slice(0, 3).join(' ; '),
    mono: f.kind === 'TXT record'
  }));

  return {
    id: 'fingerprint',
    title: 'Infrastructure fingerprint',
    verdict: found.length ? 'ok' : 'note',
    summary: found.length
      ? `${found.length} services identified from DNS, certificate logs and passive scan data.`
      : 'No known services matched the records returned.',
    rows,
    data: { services: found },
    sources: []
  };
}
