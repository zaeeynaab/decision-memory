// Atlassian personal data reporting: tell Atlassian which accounts we store, then
// remove closed accounts and refresh names that changed.
import { privacy } from '@forge/api';
import { kvs, WhereConditions } from '@forge/kvs';
import { displayName } from './atlassian.js';

const BATCH = 90; // API limit per call

async function all(prefix) {
  const out = [];
  let cursor;
  do {
    let q = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) q = q.cursor(cursor);
    const page = await q.getMany();
    out.push(...page.results);
    cursor = page.nextCursor;
  } while (cursor);
  return out;
}

/** Every account ID the app stores, with the latest time it was stored. */
export function collectAccounts(decisions, acks) {
  const seen = new Map();
  const note = (id, at) => {
    if (!id || typeof id !== 'string') return;
    const t = at || new Date(0).toISOString();
    if (!seen.has(id) || seen.get(id) < t) seen.set(id, t);
  };
  for (const d of decisions) {
    note(d.createdBy, d.createdAt);
    note(d.decidedById, d.createdAt);
    for (const h of d.history || []) note(h.by, h.at);
  }
  for (const a of acks) note(a.by, a.at);
  return [...seen].map(([accountId, updatedAt]) => ({ accountId, updatedAt }));
}

/** Remove a closed account from a decision. Returns true if anything changed. */
export function scrubDecision(d, accountId) {
  let changed = false;
  if (d.createdBy === accountId) {
    d.createdBy = null;
    changed = true;
  }
  if (d.decidedById === accountId) {
    d.decidedById = null;
    d.decidedBy = '';
    changed = true;
  }
  for (const h of d.history || []) {
    if (h.by === accountId) {
      h.by = null;
      changed = true;
    }
  }
  return changed;
}

export async function runPersonalDataReport() {
  const decRows = await all('dec:');
  const ackRows = await all('ack:');
  const accounts = collectAccounts(decRows.map((r) => r.value), ackRows.map((r) => r.value));
  let closed = 0;
  let updated = 0;
  for (let i = 0; i < accounts.length; i += BATCH) {
    const results = (await privacy.reportPersonalData(accounts.slice(i, i + BATCH))) || [];
    for (const { accountId, status } of results) {
      if (status === 'closed') {
        closed++;
        for (const r of decRows) if (scrubDecision(r.value, accountId)) await kvs.set(r.key, r.value);
        for (const r of ackRows) {
          if (r.value.by === accountId) {
            r.value.by = null;
            await kvs.set(r.key, r.value);
          }
        }
      } else if (status === 'updated') {
        updated++;
        const name = await displayName(accountId);
        for (const r of decRows) {
          if (r.value.decidedById === accountId && name && r.value.decidedBy !== name) {
            r.value.decidedBy = name;
            await kvs.set(r.key, r.value);
          }
        }
      }
    }
  }
  console.log(`Personal data report: ${accounts.length} account(s) reported, ${closed} closed, ${updated} updated`);
  return { reported: accounts.length, closed, updated };
}
