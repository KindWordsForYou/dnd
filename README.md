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

## Tests

```
pytest
node --test "tests/js/*.test.mjs"
```

## Deploy (GitHub Pages)

1. Create a GitHub repo and push this code.
2. Settings > Secrets and variables > Actions: add the secret `DATA_PASSWORD`.
3. Settings > Pages: set Source to "GitHub Actions".
4. Run the "Build and deploy" workflow (Actions tab). It also runs weekly (Monday 04:00 UTC).

### Accounts (optional, free)

With accounts, characters, the journal, homebrew, saved encounters, lists and favorites follow their owner to every device. They need a Cloudflare account on the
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

Phones ask the server for changes every 4 to 6 seconds while Combat is open, every 10 on the Party page, every
20 on a character sheet (6 in a fight) and every minute otherwise. Six phones in a four-hour fight make about 20,000
requests; the free plan allows 100,000 a day.

The salt is derived from the password, so phones keep their stored key across rebuilds.
Changing `DATA_PASSWORD` makes every phone ask for the new password once.
