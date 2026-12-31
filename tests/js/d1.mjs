import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import worker from '../../server/worker.js';

// Cloudflare D1's interface on an SQLite database, enough for server/worker.js. file: for server/dev.mjs, in memory for tests.
export const SCHEMA = readFileSync(new URL('../../server/schema.sql', import.meta.url), 'utf8');
export function d1(file = ':memory:') {
  const db = new DatabaseSync(file);
  db.exec(SCHEMA);
  const statement = (sql, args = []) => ({
    bind: (...a) => statement(sql, a),
    exec() {
      const s = db.prepare(sql);
      if (/^\s*SELECT/i.test(sql)) return { results: s.all(...args).map((r) => ({ ...r })), meta: { changes: 0 } };
      return { results: [], meta: { changes: Number(s.run(...args).changes) } };
    },
    async run() { return this.exec(); },
    async all() { return this.exec(); },
    async first() { return this.exec().results[0] ?? null; },
  });
  return { raw: db, prepare: (sql) => statement(sql), async batch(list) {
    db.exec('BEGIN');
    try { const out = list.map((s) => s.exec()); db.exec('COMMIT'); return out; } catch (e) { db.exec('ROLLBACK'); throw e; }
  } };
}

export const ORIGIN = 'https://site.example';
export function server() {
  const env = { DB: d1(), GROUP_PROOF: 'proof', ORIGIN };
  const call = async (what, body, token, init = {}) => {
    const res = await worker.fetch(new Request(`https://api.example/${what}`, { method: 'POST', body: JSON.stringify(body), headers: { origin: ORIGIN, ...(token ? { authorization: `Bearer ${token}` } : {}) }, ...init }), env);
    return { status: res.status, headers: res.headers, ...(await res.json().catch(() => ({}))) };
  };
  return { env, call };
}
