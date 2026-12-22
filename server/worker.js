// Accounts for the character builder: a Cloudflare Worker with a D1 database (schema.sql), made for the free plan.
// The phone derives a key from the password (PBKDF2, slow) and sends only that; hashing it again here is cheap,
// because the free plan allows 10 ms of CPU per request. Signing in and signing up also need proof of the group password.
// Every call is a POST with a JSON body. Settings: DB (D1), GROUP_PROOF (secret), ORIGIN (the site's origin).

export const LIMITS = { users: 60, rows: 300, bodyChars: 100_000, changes: 20, requestChars: 2_200_000, fails: 10, lockMs: 15 * 60_000, sessionMs: 365 * 86_400_000 };

class Fail extends Error { constructor(status, code) { super(code); this.status = status; } }

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const isKey = (k) => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k);
const DOC_ID = /^(?:c\/[\w-]{1,40}|lists|favs)$/;

function names(raw) {
  const name = typeof raw === 'string' ? raw.normalize('NFC').trim().replace(/\s+/g, ' ') : '';
  if (name.length < 2 || name.length > 30) throw new Fail(400, 'name');
  return { name, key: name.toLowerCase() };
}

async function newSession(db, userId, now) {
  const token = random();
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires < ?').bind(now),
    db.prepare('INSERT INTO sessions (hash, user_id, expires) VALUES (?, ?, ?)').bind(await sha(token), userId, now + LIMITS.sessionMs),
    db.prepare('UPDATE users SET fails = 0, locked_until = 0 WHERE id = ?').bind(userId),
  ]);
  return token;
}

async function requireGroup(env, body) {
  if (!env.GROUP_PROOF) throw new Fail(503, 'setup');
  if (typeof body.proof !== 'string' || await sha(body.proof) !== await sha(env.GROUP_PROOF)) throw new Fail(403, 'group');
}

// Wrong passwords count per account; after LIMITS.fails of them it is locked for a while.
async function checkKey(db, user, key, now) {
  if (user.locked_until > now) throw new Fail(429, 'locked');
  if (isKey(key) && await sha(user.salt + key) === user.hash) return;
  const fails = user.fails + 1;
  await db.prepare('UPDATE users SET fails = ?, locked_until = ? WHERE id = ?').bind(fails >= LIMITS.fails ? 0 : fails, fails >= LIMITS.fails ? now + LIMITS.lockMs : 0, user.id).run();
  throw new Fail(401, 'password');
}

const setKey = async (db, userId, key) => {
  const salt = random();
  await db.prepare('UPDATE users SET salt = ?, hash = ? WHERE id = ?').bind(salt, await sha(salt + key), userId).run();
};

const calls = {
  async register(db, env, body, now) {
    await requireGroup(env, body);
    const { name, key } = names(body.name);
    if (!isKey(body.key)) throw new Fail(400, 'password');
    if ((await db.prepare('SELECT COUNT(*) AS n FROM users').first()).n >= LIMITS.users) throw new Fail(403, 'full');
    const salt = random();
    const r = await db.prepare('INSERT INTO users (name, name_key, salt, hash, created) VALUES (?, ?, ?, ?, ?) ON CONFLICT (name_key) DO NOTHING').bind(name, key, salt, await sha(salt + body.key), now).run();
    if (!r.meta.changes) throw new Fail(409, 'taken');
    const user = await db.prepare('SELECT id FROM users WHERE name_key = ?').bind(key).first();
    return { name, token: await newSession(db, user.id, now) };
  },

  async login(db, env, body, now) {
    await requireGroup(env, body);
    const user = await db.prepare('SELECT * FROM users WHERE name_key = ?').bind(names(body.name).key).first();
    if (!user) throw new Fail(401, 'password');
    if (user.hash === '' && isKey(body.key)) await setKey(db, user.id, body.key); // reset by the owner: this password becomes the new one
    else await checkKey(db, user, body.key, now);
    return { name: user.name, token: await newSession(db, user.id, now) };
  },
};

const userCalls = {
  // {since, docs: [{id, base, body}]}: writes each document whose base is still its current rev (0: new; body null: delete),
  // and returns every document changed after `since`. One transaction, so no change can slip between two devices.
  async sync(db, user, body) {
    const docs = Array.isArray(body.docs) ? body.docs : [];
    if (docs.length > LIMITS.changes) throw new Fail(400, 'changes');
    for (const x of docs) {
      if (!DOC_ID.test(x?.id) || !Number.isInteger(x.base) || !(x.body === null || typeof x.body === 'string')) throw new Fail(400, 'doc');
      if (x.body && x.body.length > LIMITS.bodyChars) throw new Fail(413, 'big');
    }
    if (docs.some((x) => !x.base) && (await db.prepare('SELECT COUNT(*) AS n FROM docs WHERE user_id = ?').bind(user.id).first()).n + docs.filter((x) => !x.base).length > LIMITS.rows) throw new Fail(403, 'full');
    const seq = '(SELECT seq FROM users WHERE id = ?)';
    const write = docs.map((x) => (x.base
      ? db.prepare(`UPDATE docs SET body = ?, rev = ${seq} WHERE user_id = ? AND id = ? AND rev = ?`).bind(x.body, user.id, user.id, x.id, x.base)
      : db.prepare(`INSERT INTO docs (user_id, id, body, rev) VALUES (?, ?, ?, ${seq}) ON CONFLICT (user_id, id) DO NOTHING`).bind(user.id, x.id, x.body, user.id)));
    const res = await db.batch([
      ...(write.length ? [db.prepare('UPDATE users SET seq = seq + 1 WHERE id = ?').bind(user.id), ...write] : []),
      db.prepare('SELECT seq FROM users WHERE id = ?').bind(user.id),
      db.prepare('SELECT id, rev, body FROM docs WHERE user_id = ? AND rev > ?').bind(user.id, Number(body.since) || 0),
    ]);
    const now = res.at(-2).results[0].seq;
    const saved = Object.fromEntries(docs.filter((_, i) => res[i + 1].meta.changes > 0).map((x) => [x.id, now]));
    return { seq: now, saved, docs: res.at(-1).results.filter((x) => saved[x.id] !== x.rev) };
  },

  async password(db, user, body, now, session) {
    await checkKey(db, user, body.key, now);
    if (!isKey(body.newKey)) throw new Fail(400, 'password');
    await setKey(db, user.id, body.newKey);
    await db.prepare('DELETE FROM sessions WHERE user_id = ? AND hash <> ?').bind(user.id, session).run(); // other devices sign in again
    return {};
  },

  async logout(db, user, body, now, session) {
    await db.prepare('DELETE FROM sessions WHERE hash = ?').bind(session).run();
    return {};
  },

  async remove(db, user, body, now) {
    await checkKey(db, user, body.key, now);
    await db.batch(['DELETE FROM docs WHERE user_id = ?', 'DELETE FROM sessions WHERE user_id = ?', 'DELETE FROM users WHERE id = ?'].map((q) => db.prepare(q).bind(user.id)));
    return {};
  },
};

async function handle(req, env, now) {
  if (req.method !== 'POST') throw new Fail(405, 'method');
  const what = new URL(req.url).pathname.slice(1);
  const text = await req.text();
  if (text.length > LIMITS.requestChars) throw new Fail(413, 'big');
  let body;
  try { body = JSON.parse(text); } catch { body = null; }
  if (!body || typeof body !== 'object') throw new Fail(400, 'json');
  if (Object.hasOwn(calls, what)) return calls[what](env.DB, env, body, now);
  if (!Object.hasOwn(userCalls, what)) throw new Fail(404, 'call');
  const token = /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') || '')?.[1];
  const session = token && await sha(token);
  const user = session && await env.DB.prepare('SELECT users.* FROM sessions JOIN users ON users.id = sessions.user_id WHERE sessions.hash = ? AND sessions.expires > ?').bind(session, now).first();
  if (!user) throw new Fail(401, 'session');
  return userCalls[what](env.DB, user, body, now, session);
}

export default {
  async fetch(req, env) {
    const origin = req.headers.get('origin');
    const cors = origin && origin === env.ORIGIN ? { 'access-control-allow-origin': origin, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST', 'access-control-max-age': '86400', vary: 'origin' } : {};
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const reply = (status, o) => new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...cors } });
    try {
      return reply(200, await handle(req, env, Date.now()));
    } catch (e) {
      if (e instanceof Fail) return reply(e.status, { error: e.message });
      console.error(e);
      return reply(500, { error: 'server' });
    }
  },
};
