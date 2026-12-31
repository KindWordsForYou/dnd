// The app with accounts and parties on this computer, for trying things out: node server/dev.mjs [port]
// Needs a built site/data.enc and its password (DATA_PASSWORD, "dev" if not set). Accounts are kept in .cache/accounts-dev.sqlite.
// http://localhost:8001 and http://127.0.0.1:8001 have separate storage in a browser: sign in as the DM on one and a player on the other.
import { createServer } from 'node:http';
import { createHash, pbkdf2Sync } from 'node:crypto';
import { mkdirSync, readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { extname, join, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import worker from './worker.js';
import { d1 } from '../tests/js/d1.mjs';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const SITE = join(ROOT, 'site');
const WORKSHOP = join(ROOT, 'workshop'); // the deployment copies it to site/workshop
const PORT = Number(process.argv[2] || 8001);
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.webmanifest': 'application/manifest+json' };

// The same proof as account_proof in scraper/crypto.py
const blob = JSON.parse(readFileSync(join(SITE, 'data.enc'), 'utf8'));
const key = pbkdf2Sync(process.env.DATA_PASSWORD || 'dev', Buffer.from(blob.salt, 'base64'), blob.iter, 32, 'sha256').toString('base64');
const GROUP_PROOF = createHash('sha256').update(`dnd-accounts:${key}`).digest('hex');
mkdirSync(join(ROOT, '.cache'), { recursive: true });
const env = { DB: d1(join(ROOT, '.cache', 'accounts-dev.sqlite')), GROUP_PROOF, ORIGIN: '' }; // same origin as the site: no CORS

async function api(req) {
  const parts = [];
  for await (const part of req) parts.push(part);
  const { authorization } = req.headers;
  return worker.fetch(new Request(`http://localhost${req.url.slice(4)}`, { method: req.method, headers: authorization ? { authorization } : {}, ...(parts.length ? { body: Buffer.concat(parts) } : {}) }), env);
}

async function answer(req, res) {
  const send = (status, body, type = 'text/plain') => res.writeHead(status, { 'content-type': type, 'cache-control': 'no-cache' }).end(body);
  try {
    if (req.url.startsWith('/api/')) { const r = await api(req); send(r.status, Buffer.from(await r.arrayBuffer()), 'application/json'); return; }
    const path = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
    if (path === '/js/config.js') { send(200, 'export const ACCOUNTS_URL = `${location.origin}/api`;\n', TYPES['.js']); return; }
    const [dir, rest] = path.startsWith('/workshop/') ? [WORKSHOP, path.slice(9)] : [SITE, path], file = join(dir, rest.endsWith('/') ? `${rest}index.html` : rest);
    if (!file.startsWith(dir + sep)) { send(404, 'Not found'); return; }
    send(200, await readFile(file), TYPES[extname(file)] || 'application/octet-stream');
  } catch (e) {
    if (e.code !== 'ENOENT' && e.code !== 'EISDIR') console.error(e);
    send(e.code ? 404 : 500, 'Not found');
  }
}
// Both addresses of this computer: browsers try ::1 first for localhost, and wait long when nothing is there
createServer(answer).listen(PORT, '127.0.0.1', () => console.log(`http://localhost:${PORT}`));
createServer(answer).on('error', () => {}).listen(PORT, '::1'); // no IPv6 here: fine without
