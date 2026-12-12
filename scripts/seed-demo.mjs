// Seeds a demo site with decision pages in Confluence and test issues in Jira.
// Usage: SITE=https://your-site.atlassian.net node scripts/seed-demo.mjs pages|issues
//    or: CLOUD_ID=<id> node scripts/seed-demo.mjs pages|issues   (goes through the api.atlassian.com gateway)
// Auth: Basic auth header from env ATLASSIAN_AUTH ("email:token"), or injected by a proxy.
const SITE = process.env.SITE;
const CLOUD_ID = process.env.CLOUD_ID;
const phase = process.argv[2] || 'pages';
if (!SITE && !CLOUD_ID) throw new Error('Set SITE=https://<site>.atlassian.net or CLOUD_ID=<cloud id>');
const base = (path) =>
  CLOUD_ID ? `https://api.atlassian.com/ex/${path.startsWith('/wiki') ? 'confluence' : 'jira'}/${CLOUD_ID}${path}` : SITE + path;

const headers = { 'Content-Type': 'application/json', Accept: 'application/json' };
if (process.env.ATLASSIAN_AUTH) headers.Authorization = `Basic ${Buffer.from(process.env.ATLASSIAN_AUTH).toString('base64')}`;

async function call(method, path, body) {
  const res = await fetch(base(path), { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  if (!res.ok) throw new Error(`${method} ${path} -> ${res.status}: ${text.slice(0, 400)}`);
  return text ? JSON.parse(text) : null;
}

let n = 0;
const id = () => `dm-${Date.now().toString(36)}-${n++}`;
const p = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
const h = (text, level = 2) => ({ type: 'heading', attrs: { level }, content: [{ type: 'text', text }] });
const decisions = (...items) => ({
  type: 'decisionList',
  attrs: { localId: id() },
  content: items.map((t) => ({ type: 'decisionItem', attrs: { localId: id(), state: 'DECIDED' }, content: [{ type: 'text', text: t }] })),
});
const doc = (...content) => ({ type: 'doc', version: 1, content });

const PAGES = [
  {
    title: 'Architecture review - 12 March 2026',
    body: doc(
      p('Attendees: Ada Okafor (Eng lead), Tunde Bello (Platform), Mei Chen (Billing)'),
      h('Context'),
      p('The user service is moving off the legacy store. Billing needs to update accounts and invoices in one transaction, and the team has been burned by eventual consistency before (incident INC-214).'),
      h('Decisions'),
      decisions(
        'Use a relational database for the user service instead of a document database, because billing needs multi-row transactions.',
        'Keep the monolith until Q3 rather than splitting into microservices; the team is too small to run more services.'
      ),
      h('Follow-ups'),
      p('Tunde to write the migration plan. Revisit the monolith question at the Q3 planning offsite.')
    ),
  },
  {
    title: 'Mobile release train - decisions',
    body: doc(
      p('Owner: Mei Chen. Last reviewed 3 June 2026.'),
      decisions('We decided against a third-party feature flag SDK for the mobile apps because it adds 4 MB to the app size.'),
      p('Mobile ships every two weeks. Remote config covers the few toggles we need.')
    ),
  },
  {
    title: 'Support SLA - decision record',
    body: doc(
      p('Decision: Tier 1 support sends a first response within 4 business hours rather than 24 hours.'),
      p('Why: churn analysis showed customers who waited more than a day were 3x more likely to cancel.'),
      p('Decided by the Support leadership group on 20 August 2026.')
    ),
  },
  {
    title: 'Public API guidelines',
    body: doc(
      h('Versioning'),
      p('We decided to version all public APIs in the URL path instead of custom headers, because it is easier to cache and to debug.'),
      h('Authentication'),
      p('OAuth 2.0 for third parties; API keys only for internal tools.')
    ),
  },
];

const ISSUES = [
  { summary: 'Migrate user service storage to a document database', description: 'Profile reads are slow. A document database would let us store the profile as-is and make reads faster for the user service.', expect: 'conflict with the database decision' },
  { summary: 'Add a third-party feature flag SDK to the iOS app', description: 'Product wants to roll out the new onboarding gradually on mobile using a third-party feature flag SDK.', expect: 'conflict with the mobile decision' },
  { summary: 'Add a read replica for the user service relational database', description: 'Offload profile reads from the primary relational database instance.', expect: 'related, no comment' },
  { summary: 'Fix typo in pricing page footer', description: 'The footer says "Prcing".', expect: 'nothing' },
];

async function pickSpace() {
  const spaces = await call('GET', '/wiki/api/v2/spaces?limit=50&type=global');
  const s = spaces.results.find((x) => x.status === 'current') || spaces.results[0];
  if (!s) throw new Error('No Confluence space found');
  return s;
}

async function seedPages() {
  const space = await pickSpace();
  console.log(`Space: ${space.key} (${space.name})`);
  for (const pg of PAGES) {
    const existing = await call('GET', `/wiki/api/v2/pages?title=${encodeURIComponent(pg.title)}&space-id=${space.id}`);
    if (existing.results.length) {
      console.log(`exists: ${pg.title}`);
      continue;
    }
    const created = await call('POST', '/wiki/api/v2/pages', {
      spaceId: space.id,
      status: 'current',
      title: pg.title,
      body: { representation: 'atlas_doc_format', value: JSON.stringify(pg.body) },
    });
    console.log(`created page ${created.id}: ${pg.title}`);
  }
}

async function pickProject() {
  const res = await call('GET', '/rest/api/3/project/search?maxResults=50&typeKey=software');
  const proj = res.values[0] || (await call('GET', '/rest/api/3/project/search?maxResults=50')).values[0];
  if (!proj) throw new Error('No Jira project found');
  const full = await call('GET', `/rest/api/3/project/${proj.key}`);
  const type = full.issueTypes.find((t) => t.name === 'Task') || full.issueTypes.find((t) => !t.subtask);
  return { key: proj.key, name: proj.name, issueTypeId: type.id };
}

async function seedIssues() {
  const proj = await pickProject();
  console.log(`Project: ${proj.key} (${proj.name})`);
  for (const is of ISSUES) {
    const created = await call('POST', '/rest/api/3/issue', {
      fields: {
        project: { key: proj.key },
        issuetype: { id: proj.issueTypeId },
        summary: is.summary,
        description: doc(p(is.description)),
      },
    });
    console.log(`created ${created.key}: ${is.summary}  (expect: ${is.expect})`);
  }
}

if (phase === 'pages') await seedPages();
else if (phase === 'issues') await seedIssues();
else throw new Error('phase must be pages or issues');
