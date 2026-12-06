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

The salt is derived from the password, so phones keep their stored key across rebuilds.
Changing `DATA_PASSWORD` makes every phone ask for the new password once.
