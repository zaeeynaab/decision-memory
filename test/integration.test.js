// Runs the real backend against in-memory fakes of Forge KVS, Jira and Confluence.
// Build first: npm run build:test (bundles src/index.js with the fakes aliased in).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as app from '../.test-build/index.mjs';

const { fixtures } = app.__fakes;

test('end to end: import from Confluence, flag a conflicting issue once, acknowledge it', async () => {
  fixtures.pages['101'] = {
    id: '101',
    title: 'Architecture review 12 Mar',
    storage: `<ac:adf-extension><ac:adf-node type="decision-list"><ac:adf-node type="decision-item"><ac:adf-attribute key="state">DECIDED</ac:adf-attribute><ac:adf-content>Use PostgreSQL for the user service instead of MongoDB</ac:adf-content></ac:adf-node></ac:adf-node></ac:adf-extension><p>We decided to keep the monolith until Q3 because the team is small.</p>`,
  };
  const imp = await app.actionImportConfluence({});
  assert.equal(imp.imported.length, 2, JSON.stringify(imp));
  const again = await app.actionImportConfluence({});
  assert.equal(again.imported.length, 0, 'second import is a no-op');

  const found = await app.actionFindDecisions({ query: 'what database for the user service' });
  assert.equal(found.decisions[0].id, 'D-1');
  assert.deepEqual(found.decisions[0].rejectedOptions, ['MongoDB']);
  assert.equal(found.decisions[0].decidedBy, 'Ada Lovelace');

  fixtures.issues['ENG-7'] = { key: 'ENG-7', summary: 'Move user service to MongoDB', description: 'Profile reads are slow; MongoDB would be faster for the user service.' };
  await app.onIssueEvent({ eventType: 'avi:jira:created:issue', issue: { key: 'ENG-7' } });
  assert.equal(fixtures.comments.length, 1);
  assert.match(JSON.stringify(fixtures.comments[0].body), /D-1/);
  await app.onIssueEvent({ eventType: 'avi:jira:updated:issue', issue: { key: 'ENG-7' }, changelog: { items: [{ field: 'summary' }] } });
  assert.equal(fixtures.comments.length, 1, 'no duplicate comment');

  const check = await app.actionCheckConflicts({ context: { jira: { issueKey: 'ENG-7' } } });
  assert.equal(check.conflicts[0].id, 'D-1');

  const panel = await app.uiHandler.issuePanel({ context: { accountId: 'acc-2', extension: { issue: { key: 'ENG-7' } } } });
  assert.equal(panel.matches[0].kind, 'conflict');
  await app.uiHandler.acknowledge({ payload: { issueKey: 'ENG-7', decisionId: 'D-1' }, context: { accountId: 'acc-2' } });
  const after = await app.uiHandler.issuePanel({ context: { accountId: 'acc-2', extension: { issue: { key: 'ENG-7' } } } });
  assert.equal(after.matches.length, 0);
  assert.deepEqual(after.acknowledged, ['D-1']);
});

test('log, dedupe, supersede through the agent actions', async () => {
  const a = await app.actionLogDecision({ title: 'API versioning in the URL path', decision: 'All public APIs are versioned in the URL path, not headers.', rationale: 'Easier caching.' }, { principal: { accountId: 'acc-3' } });
  assert.ok(a.logged, JSON.stringify(a));
  const dup = await app.actionLogDecision({ title: 'API versioning in the URL path', decision: 'Public APIs are versioned in the URL path.' });
  assert.equal(dup.notLogged, true);
  const sup = await app.actionSupersedeDecision({ decisionId: a.logged.id, reason: 'Moving to header versioning' });
  assert.equal(sup.updated.status, 'superseded');
  const active = await app.actionFindDecisions({ query: 'API versioning URL path' });
  assert.equal(active.decisions.some((d) => d.id === a.logged.id), false);
});

test('unrelated issue gets no comment and an empty panel', async () => {
  const before = fixtures.comments.length;
  fixtures.issues['ENG-8'] = { key: 'ENG-8', summary: 'Fix typo on pricing page footer', description: 'Footer says "Prcing".' };
  await app.onIssueEvent({ eventType: 'avi:jira:created:issue', issue: { key: 'ENG-8' } });
  assert.equal(fixtures.comments.length, before);
  const panel = await app.uiHandler.issuePanel({ context: { extension: { issue: { key: 'ENG-8' } } } });
  assert.equal(panel.matches.length, 0);
});

test('personal data report scrubs closed accounts', async () => {
  const kvsMod = await import('../.test-build/index.mjs');
  app.__fakes.privacyResponses.list = [{ accountId: 'acc-1', status: 'closed' }];
  const res = await app.personalDataReport();
  const found = await app.actionFindDecisions({ query: 'what database for the user service' });
  assert.equal(found.decisions[0].decidedBy, undefined, 'name of the closed account is gone');
  assert.ok(kvsMod);
});

test('editing a decision on its Confluence page replaces the old version in the log', async () => {
  fixtures.pages['202'] = {
    id: '202',
    title: 'Mobile release train',
    storage: '<p>We decided against hosted flag SDKs for the mobile apps because the SDK adds 4 MB.</p>',
  };
  const first = await app.actionImportConfluence({});
  const oldId = first.imported.find((d) => d.page === 'Mobile release train').id;
  fixtures.pages['202'].storage = '<p>We decided against third-party feature flag SDKs for the mobile apps because they add 4 MB.</p>';
  const second = await app.actionImportConfluence({});
  assert.deepEqual(second.retired.map((r) => r.id), [oldId]);
  assert.equal(second.imported.length, 1, JSON.stringify(second));
  const list = await app.uiHandler.listDecisions({ payload: {}, context: {} });
  const ids = (list.decisions || list).map((d) => d.id);
  assert.ok(!ids.includes(oldId), 'old version removed');
  assert.ok(ids.includes(second.imported[0].id));
  delete fixtures.pages['202'];
});

test('a decision logged from an issue never warns that same issue', async () => {
  fixtures.issues['ENG-9'] = { key: 'ENG-9', summary: 'Add a third-party feature flag SDK to the iOS app', description: 'Roll out onboarding gradually.' };
  const ctx = { accountId: 'acc-2', extension: { issue: { key: 'ENG-9' } } };
  const res = await app.uiHandler.logFromIssue({
    payload: { title: 'Use remote config for mobile feature toggles', decision: 'We will use remote config for mobile toggles.', rejectedOptions: 'third-party feature flag SDK' },
    context: ctx,
  });
  assert.equal(res.created, true);
  const panel = await app.uiHandler.issuePanel({ context: ctx });
  assert.ok(!panel.matches.some((m) => m.id === res.decision.id), 'own decision is not a conflict');
  assert.deepEqual(panel.loggedHere, [res.decision.id]);
});
