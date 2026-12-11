import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  tokenize,
  extractRejectedOptions,
  matchDecisions,
  findDuplicate,
  extractDecisionsFromStorage,
  titleFrom,
} from '../src/lib/matcher.js';

const decisions = [
  {
    id: 'D-1',
    status: 'active',
    title: 'Use PostgreSQL for the user service',
    decision: 'We will use PostgreSQL instead of MongoDB for the user service because we need transactions across accounts.',
    rationale: 'Billing needs multi-row transactions and strong consistency.',
    tags: ['database', 'user-service'],
  },
  {
    id: 'D-2',
    status: 'active',
    title: 'No feature flags in the mobile release train',
    decision: 'Mobile releases ship every two weeks; we decided against LaunchDarkly for mobile because of SDK size.',
    rationale: 'App size budget.',
    tags: ['mobile', 'release'],
  },
  {
    id: 'D-3',
    status: 'active',
    title: 'Support tickets get a first response within 4 hours',
    decision: 'Tier 1 support must send a first response within 4 business hours.',
    rationale: 'Customer churn analysis.',
    tags: ['support', 'sla'],
  },
  {
    id: 'D-4',
    status: 'superseded',
    title: 'Deploy on Fridays',
    decision: 'We allow deploys on Fridays.',
    tags: ['deploy'],
  },
];

test('tokenize drops stopwords and stems', () => {
  assert.deepEqual(tokenize('We are migrating the caches'), ['migrat', 'cach']);
});

test('extractRejectedOptions finds ruled-out options', () => {
  assert.deepEqual(extractRejectedOptions('Use PostgreSQL instead of MongoDB because of transactions'), ['MongoDB']);
  assert.deepEqual(extractRejectedOptions('We decided against LaunchDarkly for mobile'), ['LaunchDarkly']);
  assert.deepEqual(extractRejectedOptions('We won\'t use GraphQL for public APIs.'), ['GraphQL']);
});

test('flags an issue that revives a rejected option as a conflict', () => {
  const issue = 'Migrate user service storage to MongoDB to speed up profile reads';
  const [top] = matchDecisions(issue, decisions);
  assert.equal(top.decision.id, 'D-1');
  assert.equal(top.kind, 'conflict');
  assert.equal(top.conflictOption, 'MongoDB');
});

test('finds related decisions without calling them conflicts', () => {
  const issue = 'Add read replica to the PostgreSQL database for the user service';
  const [top] = matchDecisions(issue, decisions);
  assert.equal(top.decision.id, 'D-1');
  assert.equal(top.kind, 'related');
});

test('ignores unrelated text and superseded decisions', () => {
  assert.equal(matchDecisions('Update the marketing website footer copy', decisions).length, 0);
  assert.equal(matchDecisions('Can we deploy on Fridays again?', decisions).some((r) => r.decision.id === 'D-4'), false);
});

test('support SLA question matches the support decision', () => {
  const [top] = matchDecisions('What is our first response time for support tickets?', decisions);
  assert.equal(top.decision.id, 'D-3');
});

test('findDuplicate spots a near-identical decision', () => {
  const dup = findDuplicate({ title: 'Use PostgreSQL for the user service', decision: 'PostgreSQL for user service instead of MongoDB' }, decisions);
  assert.equal(dup && dup.id, 'D-1');
  assert.equal(findDuplicate({ title: 'Adopt Kotlin for Android', decision: 'New Android code in Kotlin' }, decisions), null);
});

test('extracts native decision items and statements from Confluence storage', () => {
  const storage = `
    <h2>Architecture review 12 Mar</h2>
    <ac:adf-extension><ac:adf-node type="decision-list" local-id="a">
      <ac:adf-node type="decision-item" local-id="b"><ac:adf-attribute key="state">DECIDED</ac:adf-attribute><ac:adf-content>Use Kafka for order events instead of RabbitMQ</ac:adf-content></ac:adf-node>
    </ac:adf-node><ac:adf-fallback><ul><li>Use Kafka for order events instead of RabbitMQ</li></ul></ac:adf-fallback></ac:adf-extension>
    <p>After a long debate we decided to keep the monolith until Q3.</p>
    <p>Decision: all public APIs are versioned in the URL path</p>
    <p>Nothing else here.</p>`;
  const found = extractDecisionsFromStorage(storage);
  assert.deepEqual(
    found.map((f) => f.source),
    ['decision-item', 'statement', 'statement']
  );
  assert.match(found[0].text, /Kafka/);
  assert.match(found[1].text, /all public APIs are versioned/);
  assert.match(found[2].text, /keep the monolith/);
});

test('titleFrom makes a short title', () => {
  assert.equal(titleFrom('we decided to keep the monolith until Q3'), 'Keep the monolith until Q3');
});

test('titleFrom handles "decided against" and drops the reason', () => {
  assert.equal(titleFrom('We decided against LaunchDarkly for the mobile apps because the SDK is big'), 'No LaunchDarkly for the mobile apps');
});

test('splitRationale pulls out the reason', async () => {
  const { splitRationale } = await import('../src/lib/matcher.js');
  assert.equal(splitRationale('Use PostgreSQL instead of MongoDB, because billing needs transactions.').rationale, 'Billing needs transactions.');
  assert.equal(splitRationale('Keep the monolith until Q3; the team is too small.').rationale, 'The team is too small.');
  assert.equal(splitRationale('Version APIs in the URL path').rationale, '');
});
