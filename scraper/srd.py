"""Monsters and the rules glossary from SRD 5.2.1. The wiki has neither, so they come from a markdown copy of the SRD.

Text from the System Reference Document 5.2.1 by Wizards of the Coast LLC, licensed under CC-BY-4.0.
"""
import logging
import re
from pathlib import Path

import markdown
import requests
from bs4 import BeautifulSoup

from .conditions import ATTRIBUTION, SRD_URL
from .parse import sanitize

log = logging.getLogger("srd")
# pinned commit so a rebuild never picks up unreviewed changes
SRD_RAW = "https://raw.githubusercontent.com/downfallx/dnd-5e-srd-markdown/1b4b99dcb786cdd1a2fb26f8acec1551191f1ca4"
SOURCE = "Free Rules (SRD 5.2.1)"
SIZES = "Tiny|Small|Medium|Large|Huge|Gargantuan"
# animals.md has these headings one level too high, which would end the stat block early
PART_RE = re.compile(r"^### (?=(?:Traits|(?:Bonus |Legendary )?Actions|Reactions)\s*$)", re.M)
TYPE_RE = re.compile(rf"^((?:{SIZES})(?:(?:, | or )(?:{SIZES}))*) (.+?), (.+)$")


def fetch_md(name, cache_dir=Path(".cache")):
    p = Path(cache_dir) / f"srd__{SRD_RAW[-8:]}__{name}"
    if p.exists():
        return p.read_text(encoding="utf-8")
    try:
        r = requests.get(f"{SRD_RAW}/{name}", timeout=30)
        r.raise_for_status()
    except requests.RequestException:
        log.exception("SRD fetch failed: %s", name)
        return None
    p.parent.mkdir(parents=True, exist_ok=True)
    p.write_text(r.text, encoding="utf-8")
    return r.text


def md_html(text):
    soup = BeautifulSoup(f"<div>{markdown.markdown(text, extensions=['tables'])}</div>", "html.parser")
    return sanitize(soup.div)


def slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def _sections(md, pattern):
    """[(heading, body)] split at headings matching pattern (a compiled multiline regex)."""
    marks = list(pattern.finditer(md))
    return [(m.group(1).strip(), md[m.end():marks[i + 1].start() if i + 1 < len(marks) else len(md)])
            for i, m in enumerate(marks)]


def glossary_entries(md):
    """One entry per glossary term. Conditions are skipped: conditions.py already has them."""
    start = md.find("## Rules Definitions")
    out = []
    for head, body in _sections(md[start:] if start >= 0 else md, re.compile(r"^#{3,4} (.+)$", re.M)):
        m = re.match(r"^(.+?)\s*\[(.+)\]$", head)
        name, tag = (m.group(1), m.group(2)) if m else (head, "Rule")
        if tag == "Condition":
            continue
        out.append({"id": "glossary/" + slug(name), "type": "rule", "group": "Glossary", "name": name, "category": tag,
                    "url": SRD_URL, "source": SOURCE, "html": md_html(body.strip()) + ATTRIBUTION})
    return out


def _cr_num(cr):
    a, _, b = cr.partition("/")
    return int(a) / int(b) if b else float(a)


def monster_entries(md):
    """Stat blocks: any ##/### section whose first line is the italic size/type line and that has a CR."""
    out = []
    for head, body in _sections(PART_RE.sub("#### ", md), re.compile(r"^#{2,3} (.+)$", re.M)):
        body = body.strip()
        first, _, rest = body.partition("\n")
        m = TYPE_RE.match(first.strip().strip("_"))
        cr = re.search(r"\*\*CR\*\* ([\d/]+) \((?:XP )?([\d,]+)", body)
        if not (m and cr):
            continue
        ac = re.search(r"\*\*AC\*\* (\d+)", body)
        init = re.search(r"\*\*Initiative\*\* ([+-−]?\d+)", body)
        hp = re.search(r"\*\*HP\*\* (\d+)", body)
        out.append({
            "id": "monster/" + slug(head), "type": "monster", "name": head, "url": SRD_URL, "source": SOURCE,
            "size": m.group(1), "creature_type": re.sub(r"\s*\(.*\)", "", m.group(2)), "alignment": m.group(3),
            "cr": cr.group(1), "cr_num": _cr_num(cr.group(1)), "xp": int(cr.group(2).replace(",", "")),
            "ac": int(ac.group(1)) if ac else None, "hp": int(hp.group(1)) if hp else None,
            "init": int(init.group(1).replace("−", "-")) if init else 0,
            "html": md_html(rest.strip()) + ATTRIBUTION,
        })
    return out


def srd_entries(load=fetch_md):
    out = []
    g = load("rules-glossary.md")
    if g:
        out += glossary_entries(g)
    seen = set()
    for name in ("monsters-A-Z.md", "animals.md"):
        for e in monster_entries(load(name) or ""):
            if e["id"] not in seen:  # a few creatures appear in both files
                seen.add(e["id"])
                out.append(e)
    return out
