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
  id TEXT NOT NULL,                -- 'char/<id>', 'brew/<id>', 'page/<id>' (DM only until shown), 'send/<id>' (to one player) or 'combat'
  user_id INTEGER NOT NULL,        -- who wrote it
  shown INTEGER NOT NULL,          -- 1: everyone, 0: DM only, -<user id>: the DM and that player
  rev INTEGER NOT NULL,
  body TEXT NOT NULL,              -- JSON
  PRIMARY KEY (party_id, id)
) WITHOUT ROWID;
