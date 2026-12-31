// Accounts for the character builder: a Cloudflare Worker with a D1 database (schema.sql), made for the free plan.
// The phone derives a key from the password (PBKDF2, slow) and sends only that; hashing it again here is cheap,
// because the free plan allows 10 ms of CPU per request. Signing in and signing up also need proof of the group password.
// Every call is a POST with a JSON body. Settings: DB (D1), GROUP_PROOF (secret), ORIGIN (the site's origin).

export const LIMITS = { users: 60, rows: 1000, bodyChars: 100_000, changes: 20, requestChars: 2_200_000, fails: 10, lockMs: 15 * 60_000, sessionMs: 365 * 86_400_000,
  parties: 10, members: 16, partyDocs: 400, worldDocs: 1500, worldPage: 100, imageChars: 400_000, mapChars: 700_000, images: 200, allImages: 1000, orphanMs: 86_400_000 };

class Fail extends Error { constructor(status, code) { super(code); this.status = status; } }

const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha = async (s) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)));
const isKey = (k) => typeof k === 'string' && /^[0-9a-f]{64}$/.test(k);
const DOC_ID = /^(?:[cjbnp]\/[\w-]{1,40}|lists|favs)$/; // characters, journal, homebrew, encounters, portraits
const PARTY_DOC = /^(?:(char|brew|page|send)\/[\w-]{1,40}|combat)$/;
const PARTY_BODY = { char: 6_000, send: 2_000, brew: 100_000, page: 110_000, combat: 20_000 };
// The world's documents. by: who writes them. see: 'all', 'dm' (never sent to players) or 'shown' (once the DM shows it). max: characters.
const WORLD = {
  front: { by: 'dm', see: 'all', max: 8_000 }, // the campaign's front page
  calendar: { by: 'dm', see: 'shown', max: 8_000 },
  page: { by: 'dm', see: 'shown', max: 110_000 },
  note: { by: 'dm', see: 'dm', max: 110_000 }, // the DM's own part of the page with the same id: text, and all its relations
  session: { by: 'dm', see: 'dm', max: 110_000 },
  map: { by: 'dm', see: 'shown', max: 20_000 },
  pin: { by: 'all', see: 'shown', max: 6_000 }, // players' own pins are always shown. One with "free" may be moved by everyone
  event: { by: 'dm', see: 'shown', max: 8_000 },
  log: { by: 'all', see: 'all', max: 110_000 }, // journal entries, and remarks on them: remark/<entry>-<id>
  remark: { by: 'all', see: 'all', max: 8_000 },
};
const WORLD_DOC = /^(?:(page|note|session|map|pin|event|log|remark)\/[\w-]{1,40}|front|calendar)$/;
const IMAGE_DOC = /^(?:(?:page|note|session|map|event|log|char)\/[\w-]{1,40}|front)$/;
const IMAGE = /^(?:UklGR|\/9j\/)[A-Za-z0-9+/]+={0,2}$/; // base64 of a WebP or JPEG file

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

  // What an invitation shows before signing in. Only for people with the group password, so nobody else can try codes
  async invite(db, env, body) {
    await requireGroup(env, body);
    const p = await db.prepare('SELECT parties.name, users.name AS dm FROM parties JOIN users ON users.id = parties.dm WHERE parties.code = ?').bind(codeOf(body)).first();
    if (!p) throw new Fail(404, 'code');
    return p;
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
      'UPDATE world SET rev = rev + 1 WHERE party_id IN (SELECT party_id FROM world_docs WHERE user_id = ?)',
      ...['party_docs', 'world_docs', 'images', 'world', 'members'].map((t) => `DELETE FROM ${t} WHERE party_id ${own}`), 'DELETE FROM parties WHERE dm = ?', // parties they run end
      'DELETE FROM world_docs WHERE user_id = ?', `${LOST_REMARKS} IN (SELECT party_id FROM members WHERE user_id = ?)`, 'DELETE FROM images WHERE user_id = ?', 'DELETE FROM party_docs WHERE user_id = ?', 'DELETE FROM party_docs WHERE shown = -?', 'DELETE FROM members WHERE user_id = ?',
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
    const p = await db.prepare('SELECT id FROM parties WHERE code = ?').bind(codeOf(body)).first();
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
      await db.batch([...['party_docs', 'world_docs', 'images', 'world', 'members'].map((t) => `DELETE FROM ${t} WHERE party_id = ?`), 'DELETE FROM parties WHERE id = ?'].map((q) => db.prepare(q).bind(p.id)));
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
      db.prepare('UPDATE world SET rev = rev + 1 WHERE party_id = ? AND EXISTS (SELECT 1 FROM world_docs WHERE party_id = ? AND user_id = ?)').bind(p.id, p.id, who),
      db.prepare('DELETE FROM world_docs WHERE party_id = ? AND user_id = ?').bind(p.id, who),
      db.prepare(`${LOST_REMARKS} = ?`).bind(p.id),
      db.prepare('DELETE FROM images WHERE party_id = ? AND user_id = ?').bind(p.id, who),
      db.prepare('DELETE FROM members WHERE party_id = ? AND user_id = ?').bind(p.id, who),
      db.prepare('UPDATE parties SET rev = rev + 1, code = ? WHERE id = ?').bind(who === user.id ? p.code : newCode(), p.id),
    ]);
    return {};
  },

  // 'send/<id>' goes from the DM to one player ({to: character id}). Only those two see it, and the player deletes it after answering.
  // {party, since, docs: [{id, body, shown, to}]}: writes what this user may write (body null: delete), then answers with what changed.
  // `ids` lists everything they may see, so whatever is missing from it is gone. `world`: ask for the world (below) when this changed.
  async party(db, user, body) {
    const p = await partyOf(db, user, body.party);
    const dm = p.dm === user.id;
    let docs = docsOf(body, PARTY_DOC, (kind) => PARTY_BODY[kind]);
    let { rev, world } = p;
    const refused = [];
    const pages = docs.filter((x) => x.id.startsWith('page/')); // from an app opened before pages moved to the world
    if (pages.length) {
      const r = await userCalls.world(db, user, { party: p.id, since: Number.MAX_SAFE_INTEGER, docs: pages });
      refused.push(...r.refused);
      world = r.rev;
      docs = docs.filter((x) => !pages.includes(x));
    }
    if (docs.length) {
      const { results } = await db.prepare('SELECT id, user_id, shown FROM party_docs WHERE party_id = ?').bind(p.id).all();
      const have = new Map(results.map((x) => [x.id, x.user_id]));
      const mine = new Set(results.filter((x) => x.shown === -user.id).map((x) => x.id)); // sent to this user
      const write = [];
      for (const x of docs) {
        const dmOnly = x.id === 'combat';
        const owner = have.get(x.id);
        // everyone writes their own characters and homebrew; the DM may also take those out of the party
        const to = x.id.startsWith('send/') ? have.get(`char/${x.to}`) : null; // who gets it
        const may = to !== null ? (x.body === null ? dm || mine.has(x.id) : dm && to !== undefined) : dmOnly ? dm : owner === undefined || owner === user.id || (dm && x.body === null);
        if (!may || (x.body !== null && owner === undefined && have.size >= LIMITS.partyDocs)) { refused.push(x.id); continue; }
        if (x.body === null) { write.push(...dropDoc(db, 'party_docs', p.id, x.id)); have.delete(x.id); continue; }
        have.set(x.id, user.id);
        write.push(db.prepare(`INSERT INTO party_docs (party_id, id, user_id, shown, rev, body) VALUES (?, ?, ?, ?, (SELECT rev FROM parties WHERE id = ?), ?)
          ON CONFLICT (party_id, id) DO UPDATE SET shown = excluded.shown, rev = excluded.rev, body = excluded.body WHERE party_docs.user_id = excluded.user_id`)
          .bind(p.id, x.id, user.id, to ? -to : 1, p.id, x.body));
      }
      if (write.length) await db.batch([db.prepare('UPDATE parties SET rev = rev + 1 WHERE id = ?').bind(p.id), ...write]);
      rev = 0; // read it below, in one go with the documents
    }
    const since = Number(body.since) || 0;
    if (rev && rev === since) return { rev, world, same: true };
    const see = 'party_id = ? AND (shown = 1 OR shown = ? OR ?)';
    const [head, ids, changed, members] = await db.batch([
      db.prepare('SELECT rev, name, code, dm FROM parties WHERE id = ?').bind(p.id),
      db.prepare(`SELECT id FROM party_docs WHERE ${see}`).bind(p.id, -user.id, dm ? 1 : 0),
      db.prepare(`SELECT party_docs.id, party_docs.shown <> 0 AS shown, party_docs.rev, party_docs.body, users.name AS user FROM party_docs JOIN users ON users.id = party_docs.user_id WHERE ${see} AND party_docs.rev > ?`).bind(p.id, -user.id, dm ? 1 : 0, since),
      db.prepare('SELECT users.id, users.name FROM members JOIN users ON users.id = members.user_id WHERE members.party_id = ? ORDER BY users.name_key').bind(p.id),
    ]);
    const now = head.results[0];
    if (!now) throw new Fail(404, 'party');
    return { rev: now.rev, world, refused, ids: ids.results.map((x) => x.id), docs: changed.results,
      party: { id: p.id, name: now.name, code: now.code, dm, members: members.results.map((m) => ({ name: m.name, dm: m.id === now.dm })) } };
  },

  // {party, since, after, docs: [{id, body, shown}]}: like `party`, for the world (WORLD says who writes and sees what).
  // Answers in parts of LIMITS.worldPage documents: `next` is [since, after] for the part that follows, the last part has `ids`.
  async world(db, user, body) {
    const p = await partyOf(db, user, body.party);
    const dm = p.dm === user.id;
    const docs = docsOf(body, WORLD_DOC, (kind) => WORLD[kind].max);
    const refused = [];
    if (docs.length) {
      const { results } = await db.prepare('SELECT id, user_id FROM world_docs WHERE party_id = ?').bind(p.id).all();
      const have = new Map(results.map((x) => [x.id, x.user_id]));
      const write = [];
      for (const x of docs) {
        const { by, see } = WORLD[kindOf(x.id)];
        const owner = have.get(x.id);
        const mine = owner === undefined || owner === user.id;
        if (!mine && x.body !== null && kindOf(x.id) === 'pin') {
          const was = await db.prepare('SELECT body, shown FROM world_docs WHERE party_id = ? AND id = ?').bind(p.id, x.id).first();
          if (!was || !(was.shown || dm) || !onlyMoved(was.body, x.body)) refused.push(x.id);
          else write.push(db.prepare('UPDATE world_docs SET body = ?, rev = (SELECT rev FROM world WHERE party_id = ?) WHERE party_id = ? AND id = ? AND body = ?').bind(x.body, p.id, p.id, x.id, was.body));
          continue;
        }
        // the DM may also take out what players wrote, but not change it
        if (by === 'dm' ? !dm : !mine && !(dm && x.body === null)) { refused.push(x.id); continue; }
        if (x.body === null) { write.push(...dropDoc(db, 'world_docs', p.id, x.id)); have.delete(x.id); continue; }
        if (owner === undefined && have.size >= LIMITS.worldDocs) throw new Fail(403, 'worldfull');
        have.set(x.id, user.id);
        write.push(db.prepare(`INSERT INTO world_docs (party_id, id, user_id, shown, rev, body) VALUES (?, ?, ?, ?, (SELECT rev FROM world WHERE party_id = ?), ?)
          ON CONFLICT (party_id, id) DO UPDATE SET shown = excluded.shown, rev = excluded.rev, body = excluded.body WHERE world_docs.user_id = excluded.user_id`)
          .bind(p.id, x.id, user.id, see === 'all' || (see === 'shown' && (x.shown || !dm)) ? 1 : 0, p.id, x.body));
      }
      if (docs.some((x) => x.body === null && x.id.startsWith('log/'))) write.push(db.prepare(`${LOST_REMARKS} = ?`).bind(p.id));
      if (write.length) await db.batch([db.prepare('INSERT INTO world (party_id, rev) VALUES (?, 1) ON CONFLICT (party_id) DO UPDATE SET rev = rev + 1').bind(p.id), ...write]);
    }
    const since = Number(body.since) || 0;
    const after = typeof body.after === 'string' ? body.after : '~'; // '~' sorts after every id: nothing more of that rev
    const [head, ids, changed] = await db.batch([
      db.prepare('SELECT rev FROM world WHERE party_id = ?').bind(p.id),
      db.prepare('SELECT id FROM world_docs WHERE party_id = ? AND (shown = 1 OR ?)').bind(p.id, dm ? 1 : 0),
      db.prepare(`SELECT world_docs.id, world_docs.shown, world_docs.rev, world_docs.body, users.name AS user FROM world_docs JOIN users ON users.id = world_docs.user_id
        WHERE party_id = ? AND rev >= ? AND (rev > ? OR world_docs.id > ?) AND (shown = 1 OR ?) ORDER BY rev, world_docs.id LIMIT ?`).bind(p.id, since, since, after, dm ? 1 : 0, LIMITS.worldPage),
    ]);
    const last = changed.results.at(-1);
    return { rev: head.results[0]?.rev || 0, refused, docs: changed.results,
      ...(changed.results.length === LIMITS.worldPage ? { next: [last.rev, last.id] } : { ids: ids.results.map((x) => x.id) }) };
  },

  // {party, id}: a picture, for whoever may see the document it is on
  async image(db, user, body) {
    const p = await partyOf(db, user, body.party);
    const on = (table) => `EXISTS (SELECT 1 FROM ${table} WHERE ${table}.party_id = images.party_id AND ${table}.id = images.doc AND ${table}.shown = 1)`;
    const x = await db.prepare(`SELECT doc, body FROM images WHERE party_id = ? AND id = ? AND (user_id = ? OR ? OR ${on('world_docs')} OR ${on('party_docs')})`)
      .bind(p.id, String(body.id), user.id, p.dm === user.id ? 1 : 0).first();
    if (!x) throw new Fail(404, 'image');
    return x;
  },

  // {party, id, doc, body}: adds a picture to a document this user writes, which may also be saved afterwards. body null: deletes it.
  async imageput(db, user, body, now) {
    const p = await partyOf(db, user, body.party);
    const dm = p.dm === user.id;
    if (typeof body.id !== 'string' || !/^[\w-]{1,40}$/.test(body.id)) throw new Fail(400, 'doc');
    if (body.body === null) {
      await db.prepare('DELETE FROM images WHERE party_id = ? AND id = ? AND (user_id = ? OR ?)').bind(p.id, body.id, user.id, dm ? 1 : 0).run();
      return {};
    }
    if (typeof body.doc !== 'string' || !IMAGE_DOC.test(body.doc)) throw new Fail(400, 'doc');
    const kind = kindOf(body.doc);
    if (typeof body.body !== 'string' || body.body.length > (kind === 'map' ? LIMITS.mapChars : LIMITS.imageChars)) throw new Fail(413, 'big');
    if (!IMAGE.test(body.body)) throw new Fail(400, 'image');
    const table = kind === 'char' ? 'party_docs' : 'world_docs';
    const owner = (await db.prepare(`SELECT user_id FROM ${table} WHERE party_id = ? AND id = ?`).bind(p.id, body.doc).first())?.user_id;
    if (WORLD[kind]?.by === 'dm' ? !dm : owner !== undefined && owner !== user.id) throw new Fail(403, 'dm');
    // pictures whose document was never saved
    await db.prepare(`DELETE FROM images WHERE party_id = ? AND created < ? AND doc NOT IN (SELECT id FROM world_docs WHERE party_id = ?) AND doc NOT IN (SELECT id FROM party_docs WHERE party_id = ?)`)
      .bind(p.id, now - LIMITS.orphanMs, p.id, p.id).run();
    const n = await db.prepare('SELECT COUNT(*) AS total, COALESCE(SUM(party_id = ?), 0) AS own FROM images').bind(p.id).first();
    if (n.own >= LIMITS.images || n.total >= LIMITS.allImages) throw new Fail(403, 'imagesfull');
    const r = await db.prepare('INSERT INTO images (party_id, id, user_id, doc, created, body) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (party_id, id) DO NOTHING').bind(p.id, body.id, user.id, body.doc, now, body.body).run();
    // the same one again: its answer got lost on the way
    if (!r.meta.changes && !await db.prepare('SELECT 1 AS x FROM images WHERE party_id = ? AND id = ? AND user_id = ? AND body = ?').bind(p.id, body.id, user.id, body.body).first()) throw new Fail(409, 'taken');
    return {};
  },
};

// Remarks whose entry is gone. Whose party it is about follows
const LOST_REMARKS = `DELETE FROM world_docs WHERE id >= 'remark/' AND id < 'remark0' AND NOT EXISTS (SELECT 1 FROM world_docs AS l
  WHERE l.party_id = world_docs.party_id AND l.id = 'log/' || substr(world_docs.id, 8, instr(world_docs.id, '-') - 8)) AND party_id`;
const codeOf = (body) => String(body.code ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '');
// Whether a pin that everyone may move is only in another place now
function onlyMoved(was, now) {
  try {
    const { x, y, ...a } = JSON.parse(now);
    const { x: _x, y: _y, ...b } = JSON.parse(was);
    return b.free === true && [x, y].every((n) => typeof n === 'number' && n >= 0 && n <= 1) && JSON.stringify(a) === JSON.stringify(b);
  } catch { return false; }
}
const kindOf = (id) => /^\w+/.exec(id)[0];
// The documents a request wants to write: [{id, body: JSON or null}]
function docsOf(body, pattern, max) {
  const docs = Array.isArray(body.docs) ? body.docs : [];
  if (docs.length > LIMITS.changes) throw new Fail(400, 'changes');
  for (const x of docs) {
    if (typeof x?.id !== 'string' || !pattern.test(x.id) || !(x.body === null || typeof x.body === 'string')) throw new Fail(400, 'doc');
    if (x.body && x.body.length > max(kindOf(x.id))) throw new Fail(413, 'big');
  }
  return docs;
}
// A document takes its pictures along
const dropDoc = (db, table, party, id) => [db.prepare(`DELETE FROM ${table} WHERE party_id = ? AND id = ?`).bind(party, id), db.prepare('DELETE FROM images WHERE party_id = ? AND doc = ?').bind(party, id)];

// A party this user belongs to. Not a member and no such party look the same.
async function partyOf(db, user, id) {
  const p = typeof id === 'string' && await db.prepare('SELECT parties.*, COALESCE(world.rev, 0) AS world FROM parties JOIN members ON members.party_id = parties.id LEFT JOIN world ON world.party_id = parties.id WHERE parties.id = ? AND members.user_id = ?').bind(id, user.id).first();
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
