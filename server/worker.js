// Accounts for the character builder: a Cloudflare Worker with a D1 database (schema.sql), made for the free plan.
// The phone derives a key from the password (PBKDF2, slow) and sends only that; hashing it again here is cheap,
// because the free plan allows 10 ms of CPU per request. Signing in and signing up also need proof of the group password.
// Every call is a POST with a JSON body. Settings: DB (D1), GROUP_PROOF (secret), ORIGIN (the site's origin).

export const LIMITS = { users: 60, rows: 1000, bodyChars: 100_000, changes: 20, requestChars: 2_200_000, fails: 10, lockMs: 15 * 60_000, sessionMs: 365 * 86_400_000,
  parties: 10, members: 16, partyDocs: 400 };

class Fail extends Error { constructor(status, code) { super(code); this.status = status; } }

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const isKey = (k) => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k);
const DOC_ID = /^(?:[cjbn]\/[\w-]{1,40}|lists|favs)$/; // characters, journal, homebrew, encounters
const PARTY_DOC = /^(?:(char|brew|page|send)\/[\w-]{1,40}|combat)$/;
const PARTY_BODY = { char: 4_000, send: 2_000, brew: 100_000, page: 110_000, combat: 20_000 };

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
    const own = 'IN (SELECT id FROM parties WHERE dm = ?)';
    await db.batch(['UPDATE parties SET rev = rev + 1 WHERE id IN (SELECT party_id FROM members WHERE user_id = ?)',
      `DELETE FROM party_docs WHERE party_id ${own}`, `DELETE FROM members WHERE party_id ${own}`, 'DELETE FROM parties WHERE dm = ?', // parties they run end
      'DELETE FROM party_docs WHERE user_id = ?', 'DELETE FROM party_docs WHERE shown = -?', 'DELETE FROM members WHERE user_id = ?',
      'DELETE FROM docs WHERE user_id = ?', 'DELETE FROM sessions WHERE user_id = ?', 'DELETE FROM users WHERE id = ?'].map((q) => db.prepare(q).bind(user.id)));
    return {};
  },

  /* ---------- parties ---------- */

  async parties(db, user) {
    const { results } = await db.prepare('SELECT parties.id, parties.name, parties.dm FROM members JOIN parties ON parties.id = members.party_id WHERE members.user_id = ? ORDER BY parties.created').bind(user.id).all();
    return { parties: results.map((p) => ({ id: p.id, name: p.name, dm: p.dm === user.id })) };
  },

  async partynew(db, user, body, now) {
    const { name } = names(body.name);
    await roomForParty(db, user);
    const id = random().slice(0, 16);
    await db.batch([
      db.prepare('INSERT INTO parties (id, name, dm, code, created) VALUES (?, ?, ?, ?, ?)').bind(id, name, user.id, newCode(), now),
      db.prepare('INSERT INTO members (user_id, party_id) VALUES (?, ?)').bind(user.id, id),
    ]);
    return { id };
  },

  async partyjoin(db, user, body) {
    const code = String(body.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
    const p = await db.prepare('SELECT id FROM parties WHERE code = ?').bind(code).first();
    if (!p) throw new Fail(404, 'code');
    if (await db.prepare('SELECT 1 AS x FROM members WHERE user_id = ? AND party_id = ?').bind(user.id, p.id).first()) return { id: p.id };
    await roomForParty(db, user);
    if ((await db.prepare('SELECT COUNT(*) AS n FROM members WHERE party_id = ?').bind(p.id).first()).n >= LIMITS.members) throw new Fail(403, 'full');
    await db.batch([
      db.prepare('INSERT INTO members (user_id, party_id) VALUES (?, ?) ON CONFLICT DO NOTHING').bind(user.id, p.id),
      db.prepare('UPDATE parties SET rev = rev + 1 WHERE id = ?').bind(p.id),
    ]);
    return { id: p.id };
  },

  // Leaves the party; the DM leaving ends it. {user: name}: the DM removes that player, and the code changes so they can't rejoin.
  async partyleave(db, user, body) {
    const p = await partyOf(db, user, body.party);
    const dm = p.dm === user.id;
    if (dm && body.user == null) {
      await db.batch(['DELETE FROM party_docs WHERE party_id = ?', 'DELETE FROM members WHERE party_id = ?', 'DELETE FROM parties WHERE id = ?'].map((q) => db.prepare(q).bind(p.id)));
      return {};
    }
    let who = user.id;
    if (body.user != null) {
      if (!dm) throw new Fail(403, 'dm');
      who = (await db.prepare('SELECT id FROM users WHERE name_key = ?').bind(names(body.user).key).first())?.id;
      if (!who || who === user.id) throw new Fail(400, 'name');
    }
    await db.batch([
      db.prepare('DELETE FROM party_docs WHERE party_id = ? AND (user_id = ? OR shown = ?)').bind(p.id, who, -who),
      db.prepare('DELETE FROM members WHERE party_id = ? AND user_id = ?').bind(p.id, who),
      db.prepare('UPDATE parties SET rev = rev + 1, code = ? WHERE id = ?').bind(who === user.id ? p.code : newCode(), p.id),
    ]);
    return {};
  },

  // 'send/<id>' goes from the DM to one player ({to: character id}). Only those two see it, and the player deletes it after answering.
  // {party, since, docs: [{id, body, shown, to}]}: writes what this user may write (body null: delete), then answers with what changed.
  // `ids` lists everything they may see, so whatever is missing from it is gone. Players never hear of pages that aren't shown.
  async party(db, user, body) {
    const p = await partyOf(db, user, body.party);
    const dm = p.dm === user.id;
    const docs = Array.isArray(body.docs) ? body.docs : [];
    if (docs.length > LIMITS.changes) throw new Fail(400, 'changes');
    for (const x of docs) {
      const kind = PARTY_DOC.exec(x?.id) && (/^\w+/.exec(x.id)[0]);
      if (!kind || !(x.body === null || typeof x.body === 'string')) throw new Fail(400, 'doc');
      if (x.body && x.body.length > PARTY_BODY[kind]) throw new Fail(413, 'big');
    }
    let { rev } = p;
    const refused = [];
    if (docs.length) {
      const { results } = await db.prepare('SELECT id, user_id, shown FROM party_docs WHERE party_id = ?').bind(p.id).all();
      const have = new Map(results.map((x) => [x.id, x.user_id]));
      const mine = new Set(results.filter((x) => x.shown === -user.id).map((x) => x.id)); // sent to this user
      const write = [];
      for (const x of docs) {
        const dmOnly = /^(?:page|combat)\b/.test(x.id);
        const owner = have.get(x.id);
        // everyone writes their own characters and homebrew; the DM may also take those out of the party
        const to = x.id.startsWith('send/') ? have.get(`char/${x.to}`) : null; // who gets it
        const may = to !== null ? (x.body === null ? dm || mine.has(x.id) : dm && to !== undefined) : dmOnly ? dm : owner === undefined || owner === user.id || (dm && x.body === null);
        if (!may || (x.body !== null && owner === undefined && have.size >= LIMITS.partyDocs)) { refused.push(x.id); continue; }
        if (x.body === null) { write.push(db.prepare('DELETE FROM party_docs WHERE party_id = ? AND id = ?').bind(p.id, x.id)); have.delete(x.id); continue; }
        have.set(x.id, user.id);
        write.push(db.prepare(`INSERT INTO party_docs (party_id, id, user_id, shown, rev, body) VALUES (?, ?, ?, ?, (SELECT rev FROM parties WHERE id = ?), ?)
          ON CONFLICT (party_id, id) DO UPDATE SET shown = excluded.shown, rev = excluded.rev, body = excluded.body WHERE party_docs.user_id = excluded.user_id`)
          .bind(p.id, x.id, user.id, to ? -to : dmOnly && x.id !== 'combat' && !x.shown ? 0 : 1, p.id, x.body));
      }
      if (write.length) await db.batch([db.prepare('UPDATE parties SET rev = rev + 1 WHERE id = ?').bind(p.id), ...write]);
      rev = 0; // read it below, in one go with the documents
    }
    const since = Number(body.since) || 0;
    if (rev && rev === since) return { rev, same: true };
    const see = 'party_id = ? AND (shown = 1 OR shown = ? OR ?)';
    const [head, ids, changed, members] = await db.batch([
      db.prepare('SELECT rev, name, code, dm FROM parties WHERE id = ?').bind(p.id),
      db.prepare(`SELECT id FROM party_docs WHERE ${see}`).bind(p.id, -user.id, dm ? 1 : 0),
      db.prepare(`SELECT party_docs.id, party_docs.shown <> 0 AS shown, party_docs.rev, party_docs.body, users.name AS user FROM party_docs JOIN users ON users.id = party_docs.user_id WHERE ${see} AND party_docs.rev > ?`).bind(p.id, -user.id, dm ? 1 : 0, since),
      db.prepare('SELECT users.id, users.name FROM members JOIN users ON users.id = members.user_id WHERE members.party_id = ? ORDER BY users.name_key').bind(p.id),
    ]);
    const now = head.results[0];
    if (!now) throw new Fail(404, 'party');
    return { rev: now.rev, refused, ids: ids.results.map((x) => x.id), docs: changed.results,
      party: { id: p.id, name: now.name, code: now.code, dm, members: members.results.map((m) => ({ name: m.name, dm: m.id === now.dm })) } };
  },
};

// A party this user belongs to. Not a member and no such party look the same.
async function partyOf(db, user, id) {
  const p = typeof id === 'string' && await db.prepare('SELECT parties.* FROM parties JOIN members ON members.party_id = parties.id WHERE parties.id = ? AND members.user_id = ?').bind(id, user.id).first();
  if (!p) throw new Fail(404, 'party');
  return p;
}
async function roomForParty(db, user) {
  if ((await db.prepare('SELECT COUNT(*) AS n FROM members WHERE user_id = ?').bind(user.id).first()).n >= LIMITS.parties) throw new Fail(403, 'full');
}
// 8 letters and digits that can't be mistaken for each other
const newCode = () => [...crypto.getRandomValues(new Uint8Array(8))].map((b) => 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'[b % 31]).join('');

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
