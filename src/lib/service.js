// Shared operations used by the Rovo actions, the UI resolvers and the event triggers.
import { matchDecisions } from './matcher.js';
import {
  listDecisions,
  createDecision,
  wasImported,
  importedRecord,
  updateDecision,
  markImported,
  acknowledgedFor,
  hashText,
  getDecision,
  deleteDecision,
} from './store.js';
import {
  getIssue,
  getIssueProperty,
  setIssueProperty,
  commentConflicts,
  searchDecisionPages,
  getPage,
  decisionCandidatesFromPage,
  displayName,
} from './atlassian.js';

const FLAG_PROP = 'decision-memory-flags';

export function summarize(d) {
  return {
    id: d.id,
    title: d.title,
    decision: d.decision,
    rationale: d.rationale || undefined,
    rejectedOptions: d.rejectedOptions && d.rejectedOptions.length ? d.rejectedOptions : undefined,
    status: d.status,
    decidedOn: d.decidedOn,
    decidedBy: d.decidedBy || undefined,
    source: d.sourceUrl || undefined,
    supersededBy: d.supersededBy || undefined,
    tags: d.tags && d.tags.length ? d.tags : undefined,
  };
}

export async function findDecisions(query, { includeInactive = false, limit = 8 } = {}) {
  const all = await listDecisions();
  if (!query || !String(query).trim()) {
    return all.filter((d) => includeInactive || d.status === 'active').slice(0, limit).map((d) => ({ ...summarize(d), match: 'recent' }));
  }
  const byId = /\bD-\d+\b/i.exec(query);
  if (byId) {
    const d = await getDecision(byId[0]);
    if (d) return [{ ...summarize(d), match: 'id' }];
  }
  return matchDecisions(query, all, { includeInactive, limit, minScore: 0.12, minShared: 1 }).map((m) => ({
    ...summarize(m.decision),
    match: m.kind,
    score: m.score,
    reason: m.reason,
  }));
}

/** Decisions an issue (or any text) relates to or conflicts with, minus ones already acknowledged. */
export async function checkText(text, { issueKey } = {}) {
  let all = await listDecisions();
  // A decision logged from this issue is its outcome, not something it reopens.
  const loggedHere = issueKey ? all.filter((d) => d.sourceType === 'jira' && d.sourceRef === issueKey).map((d) => d.id) : [];
  if (loggedHere.length) all = all.filter((d) => !loggedHere.includes(d.id));
  let matches = matchDecisions(text, all, { limit: 5 });
  let acknowledged = [];
  if (issueKey) {
    const ack = await acknowledgedFor(issueKey);
    acknowledged = matches.filter((m) => ack.has(m.decision.id)).map((m) => m.decision.id);
    matches = matches.filter((m) => !ack.has(m.decision.id));
  }
  return { matches, acknowledged, loggedHere };
}

export async function checkIssue(issueKey) {
  const issue = await getIssue(issueKey);
  const { matches, acknowledged, loggedHere } = await checkText(issue.text, { issueKey });
  return { issue, matches, acknowledged, loggedHere };
}

/**
 * Trigger path: when an issue is created or its summary/description changes, warn once per decision.
 * Only conflicts produce a comment; related decisions show in the issue panel without noise.
 */
export async function checkIssueAndFlag(issueKey) {
  const { matches } = await checkIssue(issueKey);
  const conflicts = matches.filter((m) => m.kind === 'conflict');
  if (conflicts.length === 0) return { flagged: [] };
  const already = (await getIssueProperty(issueKey, FLAG_PROP)) || { flagged: [] };
  const fresh = conflicts.filter((m) => !already.flagged.includes(m.decision.id));
  if (fresh.length === 0) return { flagged: [] };
  await commentConflicts(issueKey, fresh);
  await setIssueProperty(issueKey, FLAG_PROP, {
    flagged: [...already.flagged, ...fresh.map((m) => m.decision.id)],
    at: new Date().toISOString(),
  });
  return { flagged: fresh.map((m) => m.decision.id) };
}

/** Pull decisions out of Confluence pages into the log. Safe to run repeatedly. */
export async function importFromConfluence({ spaceKey, sinceDays, limit = 100, accountId } = {}) {
  const pages = await searchDecisionPages({ spaceKey, sinceDays, limit });
  const imported = [];
  const duplicates = [];
  const retired = [];
  let candidatesSeen = 0;
  for (const p of pages) {
    let page;
    try {
      page = await getPage(p.id);
    } catch (e) {
      continue;
    }
    const author = await authorName(page.authorId);
    const candidates = decisionCandidatesFromPage(page);
    retired.push(...(await retireRemovedPageDecisions(page, candidates, { accountId })));
    for (const c of candidates) {
      candidatesSeen++;
      const sourceKey = `${page.id}:${hashText(c.decision)}`;
      const prior = await importedRecord(sourceKey);
      if (prior) {
        // Backfill a reason for decisions imported before reasons were extracted.
        const d = c.rationale ? await getDecision(prior.decisionId) : null;
        if (d && !d.rationale) await updateDecision(d.id, { rationale: c.rationale }, { accountId });
        continue;
      }
      const res = await createDecision({ ...c, decidedBy: author, decidedById: page.authorId || null }, { accountId });
      await markImported(sourceKey, res.decision.id);
      if (res.created) imported.push({ id: res.decision.id, title: res.decision.title, page: page.title, url: page.url });
      else duplicates.push({ id: res.decision.id, page: page.title });
    }
  }
  return { pagesScanned: pages.length, candidatesSeen, imported, duplicates, retired };
}

/**
 * A decision imported from a page whose text is no longer on that page was edited or deleted
 * at the source. Remove it, unless a person edited it in the log: then mark it superseded.
 */
async function retireRemovedPageDecisions(page, candidates, { accountId } = {}) {
  const current = new Set();
  for (const c of candidates) {
    const rec = await importedRecord(`${page.id}:${hashText(c.decision)}`);
    if (rec) current.add(rec.decisionId);
  }
  const retired = [];
  for (const d of await listDecisions()) {
    if (d.sourceType !== 'confluence' || String(d.sourceRef) !== String(page.id)) continue;
    if (d.status && d.status !== 'active') continue;
    if (current.has(d.id)) continue;
    const editedByPerson = (d.history || []).some((h) => h.event === 'edited' && h.by);
    if (editedByPerson) await updateDecision(d.id, { status: 'superseded' }, { accountId });
    else await deleteDecision(d.id);
    retired.push({ id: d.id, title: d.title, page: page.title, removed: !editedByPerson });
  }
  return retired;
}

const nameCache = new Map();
async function authorName(accountId) {
  if (!accountId) return '';
  if (!nameCache.has(accountId)) nameCache.set(accountId, await displayName(accountId));
  return nameCache.get(accountId);
}

/** Text and existing decisions for one Confluence page, for the agent to reason over. */
export async function readPageForAgent(pageId) {
  const page = await getPage(pageId);
  const all = await listDecisions();
  return {
    page: { id: page.id, title: page.title, url: page.url, lastModified: page.lastModified },
    detectedDecisions: decisionCandidatesFromPage(page).map((c) => c.decision),
    text: page.text,
    relatedExisting: matchDecisions(page.text, all, { limit: 5 }).map((m) => ({ ...summarize(m.decision), match: m.kind, reason: m.reason })),
  };
}
