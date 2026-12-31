// Network first, cache as fallback: online you always get the latest build; offline you get the last one seen.
// GitHub Pages lets browsers reuse files for 10 minutes, so the app's own files are always checked with the server
// (cache: 'no-cache'; an unchanged file costs only a short "not modified" answer).
// data.enc is cached encrypted, exactly as served; nothing decrypted is ever stored here.
const CACHE = 'dnd-v17';
const SHELL = ['./', 'index.html', 'css/style.css', 'icon.svg', 'manifest.webmanifest', 'data.enc', 'js/app.js', 'js/crypto.js',
  'js/store.js', 'js/util.js', 'js/filters.js', 'js/share.js', 'js/encounter.js', 'js/views/home.js', 'js/views/list.js',
  'js/views/detail.js', 'js/views/klass.js', 'js/views/settings.js', 'js/views/compare.js', 'js/views/combat.js',
  'js/config.js', 'js/sync.js', 'js/views/account.js', 'js/rules.js', 'js/feats.js', 'js/subclass.js', 'js/items.js', 'js/features.js', 'js/character.js', 'js/views/chars.js', 'js/views/charui.js', 'js/views/build.js',
  'js/dice.js', 'js/play.js', 'js/statblock.js', 'js/fight.js', 'js/forms.js', 'js/send.js', 'js/text.js', 'js/brew.js', 'js/journal.js', 'js/party.js', 'js/db.js', 'js/world.js', 'js/images.js', 'js/portraits.js', 'js/art.js', 'js/views/campaign.js', 'js/drafts.js', 'js/atlas.js', 'js/calendar.js', 'js/relations.js', 'js/views/find.js', 'js/views/world.js', 'js/views/worldparts.js', 'js/views/stage.js', 'js/views/maps.js', 'js/views/timeline.js', 'js/views/graph.js', 'js/views/book.js', 'js/views/join.js', 'js/views/planner.js', 'js/views/session.js', 'js/views/portrait.js', 'js/views/playui.js', 'js/views/dice.js', 'js/views/journal.js', 'js/views/brew.js', 'js/views/party.js', 'js/views/inbox.js', 'js/views/shift.js'];

self.addEventListener('install', (ev) => {
  ev.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL.map((u) => new Request(u, { cache: 'no-cache' })))).catch(() => {}).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (ev) => {
  ev.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (ev) => {
  const req = ev.request;
  if (req.method !== 'GET') return; // account calls are POST and never cached
  const own = new URL(req.url).origin === self.location.origin;
  ev.respondWith(fetch(req, own ? { cache: 'no-cache' } : {}).then((res) => {
    if (res.ok || res.type === 'opaque') { // opaque: cross-origin fonts
      const copy = res.clone();
      caches.open(CACHE).then((c) => c.put(req, copy));
    }
    if (!own || !res.ok) return res;
    const headers = new Headers(res.headers);
    headers.set('Cache-Control', 'no-cache'); // or a reload reuses the copy in the tab's memory without asking here
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers });
  }).catch(() => caches.match(req, { ignoreSearch: true }).then((r) => r || Response.error())));
});
