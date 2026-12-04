"""Scrape the wiki, build one data document, encrypt it into site/data.enc."""
import argparse
import datetime
import gzip
import json
import logging
import os
import re
import sys
from pathlib import Path

from bs4 import BeautifulSoup, NavigableString

from . import parse as P
from .conditions import CONDITIONS, condition_entries
from .crypto import encrypt
from .fetch import BASE, Fetcher
from .sources import is_official

log = logging.getLogger("build")
EXTRA_SLUGS = {"spell-list", "metamagic", "eldritch-invocation"}
HTML_KEYS = ("html", "info_html", "base_html", "table_html")


def eid(page):
    return page.replace(":", "/")


# wiki index pages map to the app's own list screens
INDEX_ROUTES = {"spell:all": "#/list/spell", "magic-item:all": "#/list/item", "feat:all": "#/list/feat",
                "background:all": "#/list/background", "species:all": "#/list/species"}


def rewrite_links(html: str, known_ids: set) -> str:
    soup = BeautifulSoup(html, "html.parser")
    for a in soup.find_all("a", href=True):
        href = a["href"]
        if href.startswith("#"):  # wiki anchors lose their targets after sanitizing
            a.unwrap()
        elif href.startswith("/"):
            page = href.lstrip("/").split("#")[0]
            if eid(page) in known_ids:
                a["href"] = "#/e/" + eid(page)
            elif page in INDEX_ROUTES:
                a["href"] = INDEX_ROUTES[page]
            else:  # owner wants no links out to the wiki: keep just the text
                a.unwrap()
        elif href.startswith(("http://", "https://")):
            a["target"], a["rel"] = "_blank", "noopener"
    return str(soup)


# 2024 text capitalizes condition names, so a case-sensitive whole-word match finds the references
COND_RE = re.compile(r"\b(" + "|".join(CONDITIONS) + r")\b")
NO_LINK = {"a", "h1", "h2", "h3", "h4", "h5", "h6"}


def link_conditions(html: str, self_id: str = "") -> str:
    soup = BeautifulSoup(html, "html.parser")
    for s in soup.find_all(string=COND_RE):
        if any(p.name in NO_LINK for p in s.parents):
            continue
        parts = COND_RE.split(str(s))  # odd indices are the matched names
        new = []
        for i, t in enumerate(parts):
            cid = "condition/" + t.lower()
            if i % 2 and cid != self_id:
                a = soup.new_tag("a", href="#/e/" + cid)
                a.string = t
                new.append(a)
            elif t:
                new.append(NavigableString(t))
        s.replace_with(*new)
    return str(soup)


def _dedupe(rows):
    seen, out = set(), []
    for r in rows:
        if r["page"] not in seen:
            seen.add(r["page"])
            out.append(r)
    return out


def collect(fetcher, limit):
    cap = (lambda rows: rows[:limit]) if limit else (lambda rows: rows)
    entries = []

    def add(page, type_, name, parsed, **extra):
        e = {"id": eid(page), "type": type_, "name": name, "url": f"{BASE}/{page}"}
        e.update(parsed)
        e.update(extra)
        entries.append(e)
        return e

    def fetch_parse(page, fn, *a):
        html = fetcher.get(page)
        if html is None:
            return None
        try:
            return fn(html, *a)
        except Exception:
            log.exception("parse failed: %s", page)
            return None

    def index(page, fn):
        html = fetcher.get(page)
        return _dedupe(fn(html)) if html else []

    for r in cap(index("spell:all", P.parse_spell_index)):
        p = fetch_parse(r["page"], P.parse_spell, r)
        if p:
            add(r["page"], "spell", r["name"], p)
    for r in cap(index("magic-item:all", P.parse_item_index)):
        p = fetch_parse(r["page"], P.parse_item, r)
        if p:
            add(r["page"], "item", r["name"], p)
    for r in cap(index("feat:all", P.parse_feat_index)):
        p = fetch_parse(r["page"], lambda h: P.parse_generic(h))
        if p:
            add(r["page"], "feat", r["name"], p, category=r["category"])
    for page, type_ in (("background:all", "background"), ("species:all", "species")):
        for r in cap(index(page, P.parse_link_index)):
            p = fetch_parse(r["page"], P.parse_generic)
            if p:
                add(r["page"], type_, r["name"], p)

    home = fetcher.get("") or ""
    for c in cap(P.parse_home_nav(home)):
        p = fetch_parse(c["class_page"], P.parse_class_main)
        if not p:
            continue
        cid = eid(c["class_page"])
        subs, extras = [], []
        kids = c["children"]
        subkids = cap([k for k in kids if k["page"].split(":")[1] not in EXTRA_SLUGS])
        for k in subkids:
            sp = fetch_parse(k["page"], P.parse_generic)
            if sp:
                add(k["page"], "subclass", k["name"], sp, **{"class": cid})
                subs.append(eid(k["page"]))
        for k in kids:
            if k["page"].split(":")[1] in EXTRA_SLUGS:
                rp = fetch_parse(k["page"], P.parse_generic)
                if rp:
                    add(k["page"], "rule", k["name"], rp, group=c["name"])
                    extras.append(eid(k["page"]))
        add(c["class_page"], "class", c["name"], p, subclasses=subs, extras=extras)

    for r in cap(P.parse_rule_pages(home)):
        p = fetch_parse(r["page"], P.parse_generic)
        if p:
            add(r["page"], "rule", r["name"], p, group=r["group"])

    ids = {e["id"] for e in entries}
    for e in entries:
        for k in HTML_KEYS:
            if e.get(k):
                e[k] = link_conditions(rewrite_links(e[k], ids))
    for e in condition_entries():
        e["html"] = link_conditions(e["html"], e["id"])
        entries.append(e)
    names = sorted({e["source"] for e in entries}, key=str.lower)
    return {"generated": datetime.datetime.now(datetime.timezone.utc).isoformat(timespec="seconds"),
            "sources": [{"name": n, "official": is_official(n) or n == "Unknown"} for n in names], "entries": entries}


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--limit", type=int)
    ap.add_argument("--out", default="site/data.enc")
    ap.add_argument("--json")
    a = ap.parse_args(argv)
    pw = os.environ.get("DATA_PASSWORD")
    if not pw:
        sys.exit("DATA_PASSWORD env var is required (the group password used to encrypt data.enc).")
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
    f = Fetcher()
    doc = collect(f, a.limit)
    raw = json.dumps(doc, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    json_path = a.json or ("build/data.json" if a.limit else None)
    if json_path:
        Path(json_path).parent.mkdir(parents=True, exist_ok=True)
        Path(json_path).write_bytes(raw)
    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    Path(a.out).write_text(json.dumps(encrypt(gzip.compress(raw), pw)), encoding="utf-8")
    print(f"{len(doc['entries'])} entries, {len(doc['sources'])} sources, {len(f.failed)} failed pages")
    for p in f.failed:
        print("  failed:", p)


if __name__ == "__main__":
    main()
