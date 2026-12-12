import Resolver from '@forge/resolver';
import {
  createDecision,
  updateDecision,
  supersedeDecision,
  listDecisions,
  getDecision,
  acknowledge,
  deleteDecision,
} from './lib/store.js';
import {
  summarize,
  findDecisions,
  checkText,
  checkIssue,
  checkIssueAndFlag,
  importFromConfluence,
  readPageForAgent,
} from './lib/service.js';
import { getIssue } from './lib/atlassian.js';
import { runPersonalDataReport } from './lib/privacy.js';

// ---------- helpers ----------

function accountIdOf(payload, context) {
  return (
    (context && (context.accountId || (context.principal && context.principal.accountId))) ||
    (payload && payload.context && payload.context.accountId) ||
    null
  );
}

/** Rovo passes the current issue/page in payload.context when the agent is opened from one. */
function issueKeyFrom(payload) {
  const c = (payload && payload.context) || {};
  return payload.issueKey || (c.jira && (c.jira.issueKey || (c.jira.issue && c.jira.issue.key))) || null;
}
function pageIdFrom(payload) {
  const c = (payload && payload.context) || {};
  return payload.pageId || (c.confluence && (c.confluence.contentId || (c.confluence.content && c.confluence.content.id))) || null;
}

async function safe(fn) {
  try {
    return await fn();
  } catch (e) {
    console.error(e);
    return { error: String(e.message || e) };
  }
}

// ---------- Rovo agent actions & MCP tools ----------

export const actionFindDecisions = (payload) =>
  safe(async () => {
    const results = await findDecisions(payload.query || '', {
      includeInactive: String(payload.includeSuperseded) === 'true',
      limit: 8,
    });
    return results.length ? { decisions: results } : { decisions: [], note: 'No matching decisions in the log.' };
  });

export const actionCheckConflicts = (payload) =>
  safe(async () => {
    const issueKey = issueKeyFrom(payload);
    if (!payload.text && issueKey) {
      const { issue, matches, acknowledged } = await checkIssue(issueKey);
      return {
        checked: `${issue.key}: ${issue.summary}`,
        conflicts: matches.filter((m) => m.kind === 'conflict').map((m) => ({ ...summarize(m.decision), reason: m.reason })),
        related: matches.filter((m) => m.kind === 'related').map((m) => ({ ...summarize(m.decision), reason: m.reason })),
        acknowledgedRevisits: acknowledged,
      };
    }
    if (!payload.text) return { error: 'Give the text of the proposal, or an issueKey.' };
    const { matches } = await checkText(payload.text);
    return {
      conflicts: matches.filter((m) => m.kind === 'conflict').map((m) => ({ ...summarize(m.decision), reason: m.reason })),
      related: matches.filter((m) => m.kind === 'related').map((m) => ({ ...summarize(m.decision), reason: m.reason })),
    };
  });

export const actionLogDecision = (payload, context) =>
  safe(async () => {
    let sourceUrl = payload.sourceUrl || '';
    let sourceType = payload.sourceUrl ? 'link' : 'rovo';
    const issueKey = issueKeyFrom(payload);
    if (!sourceUrl && issueKey) {
      const issue = await getIssue(issueKey).catch(() => null);
      if (issue) {
        sourceUrl = issue.url;
        sourceType = 'jira';
      }
    }
    const res = await createDecision(
      {
        title: payload.title,
        decision: payload.decision,
        rationale: payload.rationale,
        rejectedOptions: payload.rejectedOptions,
        decidedBy: payload.decidedBy,
        decidedOn: payload.decidedOn,
        tags: payload.tags,
        supersedes: payload.supersedes,
        sourceUrl,
        sourceType,
        sourceRef: issueKey || '',
      },
      { accountId: accountIdOf(payload, context) }
    );
    return res.created
      ? { logged: summarize(res.decision) }
      : { notLogged: true, reason: `An almost identical decision already exists (${res.duplicateOf}).`, existing: summarize(res.decision) };
  });

export const actionSupersedeDecision = (payload, context) =>
  safe(async () => {
    const d = await supersedeDecision(payload.decisionId, payload.replacedBy, payload.reason, {
      accountId: accountIdOf(payload, context),
    });
    return { updated: summarize(d) };
  });

export const actionImportConfluence = (payload, context) =>
  safe(async () =>
    importFromConfluence({
      spaceKey: payload.spaceKey,
      sinceDays: payload.sinceDays,
      limit: 100,
      accountId: accountIdOf(payload, context),
    })
  );

export const actionReadPage = (payload) =>
  safe(async () => {
    const pageId = pageIdFrom(payload);
    if (!pageId) return { error: 'Give a Confluence pageId.' };
    return readPageForAgent(pageId);
  });

// ---------- Triggers ----------

const WATCHED_FIELDS = new Set(['summary', 'description', 'labels']);

export async function onIssueEvent(event) {
  const key = event && event.issue && event.issue.key;
  if (!key) return;
  if (event.eventType === 'avi:jira:updated:issue') {
    const items = (event.changelog && event.changelog.items) || [];
    if (!items.some((i) => WATCHED_FIELDS.has(String(i.field || i.fieldId).toLowerCase()))) return;
  }
  // Ignore edits made by this app itself (comments/properties do not fire this, but be safe).
  if (event.atlassianId && event.atlassianId.startsWith('app:')) return;
  try {
    const res = await checkIssueAndFlag(key);
    if (res.flagged.length) console.log(`Flagged ${key} against ${res.flagged.join(', ')}`);
  } catch (e) {
    console.error(`Decision check failed for ${key}`, e);
  }
}

/** The Jira installation owns the decision log; the Confluence installation only grants page access. */
function isConfluenceInstall(context) {
  return /confluence/i.test(String((context && (context.installContext || context.installation?.contexts?.[0])) || ''));
}

export async function scheduledImport(event, context) {
  if (isConfluenceInstall(context)) return;
  try {
    const res = await importFromConfluence({ sinceDays: 1, limit: 25 });
    console.log(`Scheduled import: ${res.imported.length} new decisions from ${res.pagesScanned} pages; ${res.retired.length} retired`);
  } catch (e) {
    console.error('Scheduled import failed', e);
  }
}

export async function personalDataReport() {
  try {
    await runPersonalDataReport();
  } catch (e) {
    console.error('Personal data report failed', e);
  }
}

// ---------- UI resolvers ----------

const resolver = new Resolver();

resolver.define('issuePanel', async ({ context }) => {
  const key = context.extension && context.extension.issue && context.extension.issue.key;
  const { issue, matches, acknowledged, loggedHere } = await checkIssue(key);
  return {
    issueKey: key,
    issueSummary: issue.summary,
    matches: matches.map((m) => ({ ...summarize(m.decision), kind: m.kind, reason: m.reason, score: m.score })),
    acknowledged,
    loggedHere,
  };
});

resolver.define('acknowledge', async ({ payload, context }) => {
  await acknowledge(payload.issueKey, payload.decisionId, { accountId: context.accountId, note: payload.note });
  return { ok: true };
});

resolver.define('logFromIssue', async ({ payload, context }) => {
  const key = context.extension && context.extension.issue && context.extension.issue.key;
  const issue = key ? await getIssue(key).catch(() => null) : null;
  const res = await createDecision(
    {
      ...payload,
      sourceUrl: issue ? issue.url : payload.sourceUrl,
      sourceType: issue ? 'jira' : 'manual',
      sourceRef: key || '',
    },
    { accountId: context.accountId }
  );
  return { created: res.created, decision: summarize(res.decision), duplicateOf: res.duplicateOf || null };
});

resolver.define('listDecisions', async ({ payload }) => {
  const q = payload && payload.query;
  if (q) return { decisions: await findDecisions(q, { includeInactive: true, limit: 50 }) };
  return { decisions: (await listDecisions()).map(summarize) };
});

resolver.define('getDecision', async ({ payload }) => {
  const d = await getDecision(payload.id);
  return d ? { ...summarize(d), history: d.history || [], createdAt: d.createdAt } : null;
});

resolver.define('createDecision', async ({ payload, context }) => {
  const res = await createDecision({ ...payload, sourceType: payload.sourceUrl ? 'link' : 'manual' }, { accountId: context.accountId });
  return { created: res.created, decision: summarize(res.decision), duplicateOf: res.duplicateOf || null };
});

resolver.define('updateDecision', async ({ payload, context }) => {
  const d = await updateDecision(payload.id, payload.patch || {}, { accountId: context.accountId });
  return summarize(d);
});

resolver.define('supersede', async ({ payload, context }) => {
  const d = await supersedeDecision(payload.id, payload.replacedBy, payload.reason, { accountId: context.accountId });
  return summarize(d);
});

resolver.define('deleteDecision', async ({ payload }) => {
  await deleteDecision(payload.id);
  return { ok: true };
});

resolver.define('importConfluence', async ({ payload, context }) =>
  importFromConfluence({ spaceKey: payload && payload.spaceKey, sinceDays: payload && payload.sinceDays, accountId: context.accountId })
);

resolver.define('checkText', async ({ payload }) => {
  const { matches } = await checkText(payload.text || '');
  return matches.map((m) => ({ ...summarize(m.decision), kind: m.kind, reason: m.reason, score: m.score }));
});

export const uiHandler = resolver.getDefinitions();
