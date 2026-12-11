// Decision storage on Forge KVS. Small, flat records; the matcher runs over the full active set.
import { kvs, WhereConditions } from '@forge/kvs';
import { extractRejectedOptions, findDuplicate } from './matcher.js';

const DEC_PREFIX = 'dec:';
const SEQ_KEY = 'meta:seq';
const SOURCE_PREFIX = 'src:';
const ACK_PREFIX = 'ack:';

export const STATUSES = ['active', 'superseded', 'revisited'];

function clean(str, max = 2000) {
  return typeof str === 'string' ? str.trim().slice(0, max) : '';
}

function toList(v) {
  if (Array.isArray(v)) return v.map((x) => clean(String(x), 80)).filter(Boolean);
  if (typeof v === 'string') return v.split(/[,;\n]/).map((x) => clean(x, 80)).filter(Boolean);
  return [];
}

async function nextId() {
  const n = ((await kvs.get(SEQ_KEY)) || 0) + 1;
  await kvs.set(SEQ_KEY, n);
  return `D-${n}`;
}

export async function listDecisions({ includeInactive = true } = {}) {
  const all = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(DEC_PREFIX)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    for (const r of page.results) all.push(r.value);
    cursor = page.nextCursor;
  } while (cursor);
  all.sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || ''));
  return includeInactive ? all : all.filter((d) => d.status === 'active');
}

export async function getDecision(id) {
  if (!id) return null;
  return (await kvs.get(DEC_PREFIX + String(id).toUpperCase().trim())) || null;
}

/**
 * Save a new decision. Returns { decision, created: boolean, duplicateOf? }.
 * If a near-identical decision already exists, it is returned instead of creating a second one.
 */
export async function createDecision(input, { accountId } = {}) {
  const title = clean(input.title, 200);
  const decisionText = clean(input.decision, 2000) || title;
  if (!title && !decisionText) throw new Error('A decision needs at least a title or the decision text.');

  const existing = await listDecisions();
  const dup = findDuplicate({ title, decision: decisionText }, existing);
  if (dup && !input.force) return { decision: dup, created: false, duplicateOf: dup.id };

  const rejected = toList(input.rejectedOptions);
  for (const opt of extractRejectedOptions(decisionText)) if (!rejected.some((r) => r.toLowerCase() === opt.toLowerCase())) rejected.push(opt);

  const now = new Date().toISOString();
  const decision = {
    id: await nextId(),
    title: title || decisionText.slice(0, 80),
    decision: decisionText,
    rationale: clean(input.rationale, 2000),
    rejectedOptions: rejected.slice(0, 8),
    tags: toList(input.tags).slice(0, 10),
    status: 'active',
    decidedBy: clean(input.decidedBy, 200),
    decidedById: clean(input.decidedById, 128) || null,
    decidedOn: clean(input.decidedOn, 40) || now.slice(0, 10),
    sourceUrl: clean(input.sourceUrl, 500),
    sourceType: clean(input.sourceType, 40) || 'manual',
    sourceRef: clean(input.sourceRef, 200),
    createdAt: now,
    createdBy: accountId || null,
    supersededBy: null,
    supersedes: input.supersedes ? String(input.supersedes).toUpperCase() : null,
    history: [{ at: now, by: accountId || null, event: 'created' }],
  };
  await kvs.set(DEC_PREFIX + decision.id, decision);

  if (decision.supersedes) await supersedeDecision(decision.supersedes, decision.id, 'Replaced by a newer decision', { accountId });
  return { decision, created: true };
}

export async function updateDecision(id, patch, { accountId } = {}) {
  const d = await getDecision(id);
  if (!d) throw new Error(`Decision ${id} not found.`);
  const allowed = ['title', 'decision', 'rationale', 'decidedBy', 'decidedOn', 'sourceUrl'];
  for (const k of allowed) if (typeof patch[k] === 'string') d[k] = clean(patch[k], k === 'title' ? 200 : 2000);
  if (patch.tags !== undefined) d.tags = toList(patch.tags).slice(0, 10);
  if (patch.rejectedOptions !== undefined) d.rejectedOptions = toList(patch.rejectedOptions).slice(0, 8);
  if (patch.status && STATUSES.includes(patch.status)) d.status = patch.status;
  d.history = [...(d.history || []), { at: new Date().toISOString(), by: accountId || null, event: 'edited' }].slice(-30);
  await kvs.set(DEC_PREFIX + d.id, d);
  return d;
}

export async function supersedeDecision(id, newId, reason, { accountId } = {}) {
  const d = await getDecision(id);
  if (!d) throw new Error(`Decision ${id} not found.`);
  d.status = 'superseded';
  d.supersededBy = newId ? String(newId).toUpperCase() : null;
  d.history = [
    ...(d.history || []),
    { at: new Date().toISOString(), by: accountId || null, event: 'superseded', note: clean(reason, 300), newId: d.supersededBy },
  ].slice(-30);
  await kvs.set(DEC_PREFIX + d.id, d);
  return d;
}

export async function deleteDecision(id) {
  await kvs.delete(DEC_PREFIX + String(id).toUpperCase());
}

/** Remember which source snippets were already imported, so scans are idempotent. */
export async function wasImported(sourceKey) {
  return Boolean(await kvs.get(SOURCE_PREFIX + sourceKey));
}
export async function importedRecord(sourceKey) {
  return (await kvs.get(SOURCE_PREFIX + sourceKey)) || null;
}
export async function markImported(sourceKey, decisionId) {
  await kvs.set(SOURCE_PREFIX + sourceKey, { decisionId, at: new Date().toISOString() });
}

/** A person confirmed an issue intentionally revisits a decision; stop warning about it. */
export async function acknowledge(issueKey, decisionId, { accountId, note } = {}) {
  const rec = { issueKey, decisionId, by: accountId || null, note: clean(note, 500), at: new Date().toISOString() };
  await kvs.set(`${ACK_PREFIX}${issueKey}:${decisionId}`, rec);
  const d = await getDecision(decisionId);
  if (d) {
    d.history = [...(d.history || []), { at: rec.at, by: rec.by, event: 'revisit-acknowledged', note: `${issueKey}${rec.note ? `: ${rec.note}` : ''}` }].slice(-30);
    await kvs.set(DEC_PREFIX + d.id, d);
  }
  return rec;
}
export async function acknowledgedFor(issueKey) {
  const page = await kvs.query().where('key', WhereConditions.beginsWith(`${ACK_PREFIX}${issueKey}:`)).limit(50).getMany();
  return new Set(page.results.map((r) => r.value.decisionId));
}

/** Simple hash for source keys. */
export function hashText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}
