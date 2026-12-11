// Thin wrappers over the Jira and Confluence REST APIs used by Decision Memory.
import api, { route } from '@forge/api';
import { storageToText, extractDecisionsFromStorage, titleFrom, splitRationale } from './matcher.js';

let cachedBase = null;

async function json(res, what) {
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`${what} failed (${res.status}): ${body.slice(0, 300)}`);
  }
  return res.status === 204 ? null : res.json();
}

export async function siteBaseUrl() {
  if (cachedBase) return cachedBase;
  try {
    const info = await json(await api.asApp().requestJira(route`/rest/api/3/serverInfo`), 'serverInfo');
    cachedBase = info.baseUrl;
  } catch {
    cachedBase = '';
  }
  return cachedBase;
}

/** Plain text from Atlassian Document Format. */
export function adfToText(node) {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text || '';
  const inner = (node.content || []).map(adfToText).join(node.type === 'doc' ? '\n' : '');
  return ['paragraph', 'heading', 'listItem', 'blockquote', 'codeBlock'].includes(node.type) ? `${inner}\n` : inner;
}

export async function getIssue(issueKey) {
  const data = await json(
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}?fields=summary,description,labels,status,issuetype,project`),
    `Reading ${issueKey}`
  );
  const f = data.fields || {};
  return {
    key: data.key,
    id: data.id,
    summary: f.summary || '',
    description: adfToText(f.description).trim(),
    labels: f.labels || [],
    status: f.status ? f.status.name : '',
    project: f.project ? f.project.key : '',
    text: `${f.summary || ''}\n${adfToText(f.description)}\n${(f.labels || []).join(' ')}`,
    url: `${await siteBaseUrl()}/browse/${data.key}`,
  };
}

export async function getIssueProperty(issueKey, prop) {
  const res = await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${prop}`);
  if (res.status === 404) return null;
  const data = await json(res, 'Reading issue property');
  return data.value;
}

export async function setIssueProperty(issueKey, prop, value) {
  await json(
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/properties/${prop}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(value),
    }),
    'Saving issue property'
  );
}

/** Post an ADF comment that lists the decisions an issue runs into. */
export async function commentConflicts(issueKey, matches, base) {
  const items = matches.map((m) => {
    const d = m.decision;
    const label = `${d.id}: ${d.title}`;
    const textNodes = [
      d.sourceUrl ? { type: 'text', text: label, marks: [{ type: 'strong' }, { type: 'link', attrs: { href: d.sourceUrl } }] } : { type: 'text', text: label, marks: [{ type: 'strong' }] },
      { type: 'text', text: ` (decided ${d.decidedOn || 'earlier'}${d.decidedBy ? ` by ${d.decidedBy}` : ''}). ${m.reason}` },
    ];
    if (d.rationale) textNodes.push({ type: 'text', text: ` Why: ${d.rationale.slice(0, 280)}` });
    return { type: 'listItem', content: [{ type: 'paragraph', content: textNodes }] };
  });
  const body = {
    type: 'doc',
    version: 1,
    content: [
      {
        type: 'panel',
        attrs: { panelType: 'warning' },
        content: [
          {
            type: 'paragraph',
            content: [
              { type: 'text', text: 'Decision Memory: ', marks: [{ type: 'strong' }] },
              { type: 'text', text: 'this issue may reopen something the team already decided.' },
            ],
          },
          { type: 'bulletList', content: items },
          {
            type: 'paragraph',
            content: [
              {
                type: 'text',
                text: 'If this is an intentional revisit, mark it in the Decision Memory panel so the decision log stays accurate.',
                marks: [{ type: 'em' }],
              },
            ],
          },
        ],
      },
    ],
  };
  await json(
    await api.asApp().requestJira(route`/rest/api/3/issue/${issueKey}/comment`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ body }),
    }),
    'Posting comment'
  );
  return base;
}

/**
 * Recently edited Confluence pages, newest first. The extractor decides which ones hold decisions:
 * keyword CQL misses native decision items, so we scan instead of pre-filtering.
 */
export async function searchDecisionPages({ spaceKey, sinceDays = 3650, limit = 25 } = {}) {
  const days = Math.max(1, Math.min(Number(sinceDays) || 3650, 3650));
  const clauses = ['type = page', `lastmodified >= now("-${days}d")`];
  if (spaceKey && /^[A-Za-z0-9~_-]+$/.test(spaceKey)) clauses.push(`space = "${spaceKey}"`);
  const cql = `${clauses.join(' AND ')} ORDER BY lastmodified DESC`;
  const want = Math.min(Number(limit) || 25, 200);
  const out = [];
  let start = 0;
  while (out.length < want) {
    const size = Math.min(50, want - out.length);
    const res = await api.asApp().requestConfluence(route`/wiki/rest/api/search?cql=${cql}&limit=${size}&start=${start}`);
    const data = await json(res, 'Confluence search');
    const batch = (data.results || []).filter((r) => r.content && r.content.id);
    for (const r of batch) out.push({ id: r.content.id, title: r.content.title || r.title, webui: (r.content._links && r.content._links.webui) || r.url });
    if ((data.results || []).length < size) break;
    start += size;
  }
  console.log(`Confluence search (${cql}) returned ${out.length} page(s)`);
  return out;
}

export async function getPage(pageId) {
  const data = await json(
    await api.asApp().requestConfluence(route`/wiki/api/v2/pages/${pageId}?body-format=storage`),
    `Reading page ${pageId}`
  );
  const base = await confluenceBase();
  const storage = (data.body && data.body.storage && data.body.storage.value) || '';
  return {
    id: data.id,
    title: data.title,
    storage,
    text: storageToText(storage),
    url: data._links && data._links.webui ? `${base}${data._links.webui}` : '',
    authorId: data.authorId || null,
    createdAt: data.createdAt || null,
    version: data.version ? data.version.number : null,
    lastModified: data.version ? data.version.createdAt : null,
  };
}

async function confluenceBase() {
  const base = await siteBaseUrl();
  return base ? `${base}/wiki` : '';
}

/** Candidate decisions found in a page, ready to be stored. */
export function decisionCandidatesFromPage(page) {
  return extractDecisionsFromStorage(page.storage).map((c) => ({
    title: titleFrom(c.text),
    decision: c.text,
    rationale: splitRationale(c.text).rationale,
    decidedOn: (page.lastModified || page.createdAt || '').slice(0, 10),
    sourceUrl: page.url,
    sourceType: 'confluence',
    sourceRef: `${page.id}`,
    origin: c.source,
    pageTitle: page.title,
  }));
}

export async function displayName(accountId) {
  if (!accountId) return '';
  try {
    const u = await json(await api.asApp().requestJira(route`/rest/api/3/user?accountId=${accountId}`), 'user');
    return u.displayName || '';
  } catch {
    return '';
  }
}
