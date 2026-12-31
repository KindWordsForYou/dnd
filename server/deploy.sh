#!/usr/bin/env bash
# Puts the accounts server on Cloudflare and its address into the site. Runs in the deploy workflow, from the repo root.
# Needs CLOUDFLARE_API_TOKEN, CLOUDFLARE_ACCOUNT_ID, DATA_PASSWORD and SITE_ORIGIN. Without a token the site has no accounts.
set -euo pipefail
if [ -z "${CLOUDFLARE_API_TOKEN:-}" ]; then echo "No CLOUDFLARE_API_TOKEN: the site is built without accounts."; exit 0; fi
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
cp server/worker.js server/schema.sql server/wrangler.toml "$work/"
wrangler() { (cd "$work" && npx --yes wrangler@4.177.0 "$@"); }

# the id of our database, or nothing; a failed listing stops here, so a second database is never made by mistake
database() {
  wrangler d1 list --json > "$work/list.json"
  python - "$work/list.json" <<'PY'
import json, sys
text = open(sys.argv[1], encoding="utf-8").read()
print(next((d.get("uuid") or d["id"] for d in json.loads(text[text.index("["):]) if d["name"] == "dnd-accounts"), ""))
PY
}
id=$(database)
if [ -z "$id" ]; then wrangler d1 create dnd-accounts; id=$(database); fi
[ -n "$id" ] || { echo "The database was not found after creating it."; exit 1; }
sed -i "s/DATABASE_ID/$id/" "$work/wrangler.toml"

wrangler d1 execute dnd-accounts --remote --yes --file schema.sql
python -c 'import json, os; from scraper.crypto import account_proof; print(json.dumps({"GROUP_PROOF": account_proof(os.environ["DATA_PASSWORD"])}))' > "$work/secrets.json"
wrangler deploy --var "ORIGIN:$SITE_ORIGIN" --secrets-file secrets.json | tee "$work/out.txt"

wrangler d1 execute dnd-accounts --remote --yes --file schema.sql # again: moves what the old worker still wrote

url=$(grep -oE 'https://[A-Za-z0-9.-]+\.workers\.dev' "$work/out.txt" | head -1 || true)
[ -n "$url" ] || { echo "Cloudflare gave no workers.dev address. Open Workers & Pages in the dashboard once, then run this again."; exit 1; }
sed -i "s#ACCOUNTS_URL = '.*'#ACCOUNTS_URL = '$url'#" site/js/config.js
grep -q "$url" site/js/config.js
echo "Accounts server: $url"
