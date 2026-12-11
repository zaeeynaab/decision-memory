export const calls = [];
export const fixtures = { issues: {}, pages: {}, props: {}, comments: [] };
export function route(strings, ...vals) {
  return strings.reduce((acc, s, i) => acc + s + (i < vals.length ? encodeURIComponent(vals[i]) : ''), '');
}
const res = (status, body) => ({ ok: status < 400, status, json: async () => body, text: async () => JSON.stringify(body) });
async function handle(path, opts = {}) {
  calls.push({ path, method: opts.method || 'GET' });
  const [p, qs] = path.split('?');
  let m;
  if (p === '/rest/api/3/serverInfo') return res(200, { baseUrl: 'https://demo.atlassian.net' });
  if ((m = /^\/rest\/api\/3\/issue\/([^/]+)\/properties\/([^/]+)$/.exec(p))) {
    const k = `${m[1]}:${m[2]}`;
    if (opts.method === 'PUT') { fixtures.props[k] = JSON.parse(opts.body); return res(200, {}); }
    return k in fixtures.props ? res(200, { value: fixtures.props[k] }) : res(404, {});
  }
  if ((m = /^\/rest\/api\/3\/issue\/([^/]+)\/comment$/.exec(p))) { fixtures.comments.push({ key: m[1], body: JSON.parse(opts.body) }); return res(201, {}); }
  if ((m = /^\/rest\/api\/3\/issue\/([^/]+)$/.exec(p))) {
    const i = fixtures.issues[decodeURIComponent(m[1])];
    return i ? res(200, { key: i.key, id: '1', fields: { summary: i.summary, description: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: i.description }] }] }, labels: [], status: { name: 'To Do' }, project: { key: 'ENG' } } }) : res(404, {});
  }
  if (p === '/rest/api/3/user') return res(200, { displayName: 'Ada Lovelace' });
  if (p === '/wiki/rest/api/search') return res(200, { results: Object.values(fixtures.pages).map((pg) => ({ content: { id: pg.id, title: pg.title, _links: { webui: `/spaces/ENG/pages/${pg.id}` } } })) });
  if ((m = /^\/wiki\/api\/v2\/pages\/([^/]+)$/.exec(p))) {
    const pg = fixtures.pages[m[1]];
    return res(200, { id: pg.id, title: pg.title, authorId: 'acc-1', createdAt: '2026-03-12T10:00:00Z', version: { number: 3, createdAt: '2026-03-12T10:00:00Z' }, body: { storage: { value: pg.storage } }, _links: { webui: `/spaces/ENG/pages/${pg.id}` } });
  }
  return res(404, { path });
}
export default { asApp: () => ({ requestJira: handle, requestConfluence: handle }), asUser: () => ({ requestJira: handle, requestConfluence: handle }) };
export const privacyResponses = { list: [] };
export const privacy = { reportPersonalData: async (accounts) => privacyResponses.list.filter((r) => accounts.some((a) => a.accountId === r.accountId)) };
