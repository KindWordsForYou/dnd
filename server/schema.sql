-- Accounts database (Cloudflare D1). Safe to run on every deploy.
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY,
  name TEXT NOT NULL,              -- as typed
  name_key TEXT NOT NULL UNIQUE,   -- lower case, for signing in
  salt TEXT NOT NULL,
  hash TEXT NOT NULL,              -- SHA-256(salt + key the phone derived from the password); '' = the next sign-in sets it
  seq INTEGER NOT NULL DEFAULT 0,  -- counts this user's changes; a document's rev is the seq that wrote it
  fails INTEGER NOT NULL DEFAULT 0,
  locked_until INTEGER NOT NULL DEFAULT 0,
  created INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
  hash TEXT PRIMARY KEY,           -- SHA-256 of the token
  user_id INTEGER NOT NULL,
  expires INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS docs (
  user_id INTEGER NOT NULL,
  id TEXT NOT NULL,                -- 'c/<character id>', 'lists' or 'favs'
  rev INTEGER NOT NULL,
  body TEXT,                       -- JSON; NULL = deleted
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;
-- Parties: a DM and the players who joined with the code.
CREATE TABLE IF NOT EXISTS parties (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  dm INTEGER NOT NULL,             -- user id
  code TEXT NOT NULL UNIQUE,
  rev INTEGER NOT NULL DEFAULT 1,  -- counts changes; a document's rev is the one that wrote it
  created INTEGER NOT NULL
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS members (
  user_id INTEGER NOT NULL,
  party_id TEXT NOT NULL,
  PRIMARY KEY (user_id, party_id)
) WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS members_party ON members (party_id);
CREATE TABLE IF NOT EXISTS party_docs (
  party_id TEXT NOT NULL,
  id TEXT NOT NULL,                -- 'char/<id>', 'brew/<id>', 'send/<id>' (to one player) or 'combat'
  user_id INTEGER NOT NULL,        -- who wrote it
  shown INTEGER NOT NULL,          -- 1: everyone, 0: DM only, -<user id>: the DM and that player
  rev INTEGER NOT NULL,
  body TEXT NOT NULL,              -- JSON
  PRIMARY KEY (party_id, id)
) WITHOUT ROWID;
-- A party's world: the DM's pages and everything else that can grow large. Apart from party_docs, which every phone reads
-- again at each change of a fight.
CREATE TABLE IF NOT EXISTS world (
  party_id TEXT PRIMARY KEY,
  rev INTEGER NOT NULL             -- counts changes, like parties.rev; no row: nothing written yet
) WITHOUT ROWID;
CREATE TABLE IF NOT EXISTS world_docs (
  party_id TEXT NOT NULL,
  id TEXT NOT NULL,                -- see WORLD in worker.js
  user_id INTEGER NOT NULL,        -- who wrote it
  shown INTEGER NOT NULL,          -- 1: everyone, 0: DM only
  rev INTEGER NOT NULL,
  body TEXT NOT NULL,              -- JSON
  PRIMARY KEY (party_id, id)
);
CREATE INDEX IF NOT EXISTS world_docs_rev ON world_docs (party_id, rev, id);
-- Pictures, each on one document. Whoever may see that document may see the picture.
CREATE TABLE IF NOT EXISTS images (
  party_id TEXT NOT NULL,
  id TEXT NOT NULL,
  user_id INTEGER NOT NULL,
  doc TEXT NOT NULL,               -- id in world_docs or party_docs
  created INTEGER NOT NULL,
  body TEXT NOT NULL,              -- WebP or JPEG in base64; never changes, a new picture gets a new id
  PRIMARY KEY (party_id, id)
);
-- Pages used to be in party_docs. deploy.sh runs this before and after the new worker goes online, so a page saved in
-- between moves too, as the newer version. With nothing left to move, this does nothing.
INSERT INTO world (party_id, rev) SELECT DISTINCT party_id, 1 FROM party_docs WHERE id LIKE 'page/%' ON CONFLICT (party_id) DO UPDATE SET rev = rev + 1;
INSERT INTO world_docs (party_id, id, user_id, shown, rev, body)
  SELECT p.party_id, p.id, p.user_id, p.shown, world.rev, p.body FROM party_docs AS p JOIN world ON world.party_id = p.party_id WHERE p.id LIKE 'page/%'
  ON CONFLICT (party_id, id) DO UPDATE SET shown = excluded.shown, rev = excluded.rev, body = excluded.body;
DELETE FROM party_docs WHERE id LIKE 'page/%';
