# D&D 2024 Reference

Private phone web app for D&D 2024 content from dnd2024.wikidot.com. A Python scraper builds one
encrypted file (`site/data.enc`); the static site in `site/` decrypts it in the browser after the
group password is entered. No scraped text is stored in git.

## Setup

```
python -m venv .venv
.venv/Scripts/pip install -r requirements.txt     # Windows; use .venv/bin/pip on Linux/macOS
```

## Scrape and build

`DATA_PASSWORD` is the group password and is required.

```
DATA_PASSWORD=dev python -m scraper.build --limit 5     # quick run, also writes build/data.json
DATA_PASSWORD=secret python -m scraper.build            # full run (~1,700 pages at 1 request/s)
```

Pages are cached in `.cache/`, at most 1 request per second, with 3 retries (2/4/8 s backoff).
Failed pages are listed at the end.

Monsters and the rules glossary are not on the wiki. They come from a markdown copy of SRD 5.2.1
(github.com/downfallx/dnd-5e-srd-markdown, pinned to one commit in `scraper/srd.py`), licensed CC-BY-4.0.

## Serve locally

```
python -m http.server -d site 8000
```

Open http://localhost:8000.

With accounts and parties (Node 22.13 or newer, needs a built `site/data.enc`):

```
node server/dev.mjs
```

Open http://localhost:8001 as the DM and http://127.0.0.1:8001 as a player: a browser keeps the two apart. The group password is
`DATA_PASSWORD`, or `dev` if that is not set. The accounts are in `.cache/accounts-dev.sqlite`; delete that file to start over.

## Tests

```
pytest
node --test "tests/js/*.test.mjs"
```

## Deploy (GitHub Pages)

1. Create a GitHub repo and push this code.
2. Settings > Secrets and variables > Actions: add the secret `DATA_PASSWORD`.
3. Settings > Pages: set Source to "GitHub Actions".
4. The map workshop (`workshop/`, a tool of its own) is published along with the site at `workshop/`. "World building" on the home page and in the menu opens it.
5. Run the "Build and deploy" workflow (Actions tab). It also runs weekly (Monday 04:00 UTC).

A push that changes only `workshop/`, `docs/` or the texts here publishes the app as it was last built, without scraping, tests or
the accounts server. Everything else builds the app, and so do weekly runs and runs by hand. After changing a secret, run the workflow by hand.

### Accounts (optional, free)

With accounts, characters and their portraits, the journal, homebrew, saved encounters, lists and favorites follow their owner to every device. They need a Cloudflare account on the
Workers Free plan (no payment card). Over the free limits Cloudflare refuses requests until midnight UTC and never bills;
the app keeps working from the device until then.

1. Sign up at dash.cloudflare.com and open Workers & Pages once, so the account gets its workers.dev address.
2. Create an API token from the "Edit Cloudflare Workers" template and add the account permission D1: Edit.
3. Add the repository secrets `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID`, then run the workflow.

`server/deploy.sh` creates the database, puts `server/worker.js` online and writes its address into the site. Without the
token the site is built without accounts. Creating an account and signing in need the group password as well.

Forgotten password: in the dashboard, open Storage & databases > D1 > dnd-accounts > Console and run
`UPDATE users SET hash = '', locked_until = 0 WHERE name_key = 'their name in lower case'`. The next sign-in with that name
sets the new password, so let them do it right away.

#### Parties

A party is a DM and the players who join with its code (Party in the menu). Players choose which characters to share; the
DM can show the turn order, hand out pages and send a character damage, healing, conditions, items or coins, which the
player accepts or declines. The server never sends a page to players until the DM shows it. Pages from
`campaign/aphios.md` are different: they are part of `data.enc`, so everyone with the group password can read them. Write
anything secret as a party page instead.

The campaign page (`#/campaign`) is the party's front page: a picture, where the story stands, the next session, the characters
with their portraits, and the latest pages. The DM edits it there and picks one of four colors for the campaign's own pages.

The planner (`#/campaign/planner`) is the DM's screen for a session: notes, the fight, the stat block of whoever acts next, the
party, dice and a search, side by side from 1000 px and behind tabs below that. Notes take `> ` for text to read aloud, `- [ ]` for
a checklist and `[[Fight: name]]` for a button that starts a saved encounter. They are never sent to players. The DM also sees
the last three rolls players make on the sheet of each shared character; a player can turn that off on the Party page.

The journal (`#/campaign/journal`) is one book for the whole party: Sessions, People, Places and Quests. Everyone writes entries of
their own and remarks on any; the DM can also delete what others wrote. An entry stays on the device until it is saved. Someone who
leaves the party takes their entries along. `#/journal` stays private, and "Share with the party" there makes a copy.

"Invite a player" makes a link (`#/join/<code>`) that opens as a letter: sign in or create an account, then choose a character. It
also takes the group password on a device that has never opened the app. Removing a player changes the code, so old links stop working.

World (`#/campaign/world`) holds the campaign's pages, maps, timeline and connections. A page has a text, facts, pictures and relations
("lives in", "parent of" or any other words), and a part only the DM sees. "Belongs here", "Mentioned in" and the family tree are
filled from those. Maps are uploaded pictures with pins that open pages or other maps. The picture on the page "Map" in
`campaign/aphios.md` is there as a map from the start, in every party; everyone sees it, only its pins can be hidden. Players place pins with notes as well (right-click, or hold a finger on the
map); everyone sees those at once. A map fills the window; the campaign's own one is also on the home page, with or without a party. A pin can be dragged by whoever placed it, and by all if it is set so. The rest of the DM's pages, maps, pins and events reach players once
the DM shows them. What is hidden, the DM's part of a page and secret relations never leave the server for them.

The DM's pages and pictures are kept apart from what a fight changes, and a phone only asks for them when they changed. Pictures
are scaled down and re-encoded on the phone, which also removes the place they were taken: up to 300 KB each (maps 520 KB), 200 per party, 1,000 in total.

Phones ask the server for changes every 4 to 6 seconds while Combat or the planner is open, every 10 on the Party and campaign pages, every
20 on a character sheet (6 in a fight) and every minute otherwise. Six phones in a four-hour fight make about 20,000
requests; the free plan allows 100,000 a day.

The salt is derived from the password, so phones keep their stored key across rebuilds.
Changing `DATA_PASSWORD` makes every phone ask for the new password once.
