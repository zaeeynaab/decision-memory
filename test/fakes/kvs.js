export const store = new Map();
export const WhereConditions = { beginsWith: (p) => ({ beginsWith: p }) };
export const kvs = {
  async get(k) { return store.has(k) ? structuredClone(store.get(k)) : undefined; },
  async set(k, v) { store.set(k, structuredClone(v)); },
  async delete(k) { store.delete(k); },
  query() {
    const q = { cond: null, lim: 100, cur: 0 };
    const api = {
      where(_f, c) { q.cond = c; return api; },
      limit(n) { q.lim = n; return api; },
      cursor(c) { q.cur = Number(c); return api; },
      async getMany() {
        const keys = [...store.keys()].filter((k) => !q.cond || k.startsWith(q.cond.beginsWith)).sort();
        const slice = keys.slice(q.cur, q.cur + q.lim);
        const next = q.cur + q.lim < keys.length ? String(q.cur + q.lim) : undefined;
        return { results: slice.map((k) => ({ key: k, value: structuredClone(store.get(k)) })), nextCursor: next };
      },
    };
    return api;
  },
};
