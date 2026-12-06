"""Pure parsers over wikidot HTML strings."""
import copy
import logging
import re

from bs4 import BeautifulSoup, Tag

log = logging.getLogger("parse")

ALLOWED = set("p br strong b em i u ul ol li table thead tbody tr th td h1 h2 h3 h4 h5 h6 a span div blockquote hr sup sub".split())
SPELL_RE = re.compile(r"^(?:Level (\d) (\w+)|(\w+) Cantrip)(?: \(Ritual\))? \((.+)\)$")


def _soup(html):
    return BeautifulSoup(html, "html.parser")


def page_content(html: str) -> Tag:
    c = _soup(html).select_one("#page-content")
    return c if c is not None else _soup("<div></div>").div


def _txt(t):
    return re.sub(r"\s+", " ", t.get_text(" ")).strip()


def _page(href):
    return href.lstrip("/")


def sanitize(content: Tag) -> str:
    c = copy.copy(content)
    for t in c.find_all(["script", "style"]):
        t.decompose()
    for t in c.find_all(True):
        if t.name not in ALLOWED:
            t.unwrap()
            continue
        keep = {}
        if t.name == "a" and t.get("href") and not t["href"].strip().lower().startswith(("javascript:", "data:")):
            keep["href"] = t["href"]
        if t.name in ("td", "th"):
            keep.update({k: v for k, v in t.attrs.items() if k in ("colspan", "rowspan")})
        t.attrs = keep
    return c.decode_contents().strip()


def parse_source(content: Tag) -> str:
    for p in content.find_all("p", limit=3):
        if not _txt(p).startswith("Source:"):
            continue
        # some pages continue the same <p> after a <br> (italic line, fields): keep that part
        head = []
        for n in list(p.children):
            if isinstance(n, Tag) and n.name == "br":
                n.decompose()
                break
            head.append(n.extract())
        t = " ".join((n.get_text(" ") if isinstance(n, Tag) else str(n)) for n in head)
        t = re.sub(r"^(\s*Source:\s*)+", "", " ".join(t.split()))
        if not _txt(p):
            p.decompose()
        return t or "Unknown"
    return "Unknown"


def _em_line(content):
    """First <p> that is only an <em>; removes it and returns its text, else None."""
    for p in content.find_all("p", limit=4):
        em = p.find("em")
        if em is not None and _txt(p) == _txt(em):
            t = _txt(p)
            p.decompose()
            return t
        # some pages put the italic line first in the same <p> as the Casting Time fields
        first = next((x for x in p.children if not (isinstance(x, str) and not x.strip())), None)
        if em is not None and first is em:
            t = _txt(em)
            br = em.find_next_sibling()
            if br is not None and br.name == "br":
                br.decompose()
            em.decompose()
            return t
    return None


def _fields(content):
    out = {}
    for s in content.find_all("strong"):
        label = _txt(s)
        if not label.endswith(":"):
            continue
        parts = []
        for sib in s.next_siblings:
            if isinstance(sib, Tag) and sib.name == "br":
                break
            parts.append(sib.get_text() if isinstance(sib, Tag) else str(sib))
        out[label[:-1].strip()] = re.sub(r"\s+", " ", "".join(parts)).strip()
    return out


def _split(s):
    return [x.strip() for x in s.split(",") if x.strip()]


def parse_spell(html, index_row):
    c = page_content(html)
    source = parse_source(c)
    line = _em_line(c)
    row = index_row or {}
    m = SPELL_RE.match(line) if line else None
    if m:
        level = int(m.group(1)) if m.group(1) else 0
        school = m.group(2) or m.group(3)
        classes = _split(m.group(4))
        ritual = "(Ritual)" in line
    else:
        log.warning("spell italic line did not match (%r); using index row", line)
        level, school = row.get("level", 0), row.get("school", "Unknown")
        classes, ritual = list(row.get("classes", [])), False
    f = _fields(c)
    ct, dur = f.get("Casting Time", row.get("casting_time", "")), f.get("Duration", row.get("duration", ""))
    return {
        "name": row.get("name", ""), "source": source, "level": level, "school": school, "classes": classes,
        "casting_time": ct, "range": f.get("Range", row.get("range", "")),
        "components": f.get("Components", row.get("components", "")), "duration": dur,
        "concentration": "concentration" in dur.lower(), "ritual": ritual or "ritual" in ct.lower(),
        "html": sanitize(c),
    }


def parse_item(html, index_row):
    c = page_content(html)
    source = parse_source(c)
    line = _em_line(c)
    row = index_row or {}
    typ, rar, att = row.get("item_type", "Unknown"), row.get("rarity", "Unknown"), row.get("attunement", False)
    if line:
        att = bool(re.search(r"\(Requires Attunement.*\)$", line, re.I))
        base = re.sub(r"\s*\(Requires Attunement.*\)$", "", line, flags=re.I)
        if ", " in base:
            typ, rar = base.rsplit(", ", 1)
        else:
            typ = base
    cursed = any(s.get_text().strip().lower().startswith("curse") for s in c.find_all("strong")) or "cursed" in c.get_text().lower()
    return {"name": row.get("name", ""), "source": source, "item_type": typ, "rarity": rar,
            "attunement": att, "cursed": cursed, "html": sanitize(c)}


def parse_generic(html):
    c = page_content(html)
    return {"source": parse_source(c), "html": sanitize(c)}


def _is_level_table(t):
    tr = t.find("tr")
    return tr is not None and any(_txt(x) == "Level" for x in tr.find_all(["th", "td"]))


def parse_class_main(html):
    c = page_content(html)
    source = parse_source(c)
    info = []
    for n in list(c.children):
        if isinstance(n, Tag) and n.name == "table":
            break
        info.append(n.extract())
    # features table plus any spellcasting/resource tables (also keyed by Level)
    tables = [t for t in c.find_all("table") if _is_level_table(t)]
    table_html = ""
    if tables:
        holder = _soup("<div></div>").div
        for t in tables:
            holder.append(t.extract())
        table_html = sanitize(holder)
    holder = _soup("<div></div>").div
    for n in info:
        holder.append(n)
    return {"source": source, "info_html": sanitize(holder), "base_html": sanitize(c), "table_html": table_html}


def _rows(table):
    for tr in table.find_all("tr"):
        tds = tr.find_all("td")
        if tds:
            yield tds


def _tabs(c):
    """Yield (tab_index, label, table) for every table inside a yui navset."""
    for ns in c.select(".yui-navset"):
        labels = [_txt(li) for li in ns.select("ul.yui-nav li")]
        body = ns.select_one(".yui-content")
        for i, d in enumerate(body.find_all("div", recursive=False) if body else []):
            for t in d.find_all("table"):
                yield i, labels[i] if i < len(labels) else "", t


def _link(td):
    a = td.find("a", href=True)
    return (_page(a["href"]), _txt(a)) if a else (None, _txt(td))


def parse_spell_index(html):
    out = []
    for i, _, t in _tabs(page_content(html)):
        for tds in _rows(t):
            page, name = _link(tds[0])
            if not page or len(tds) < 7:
                continue
            em = copy.copy(tds[1].find("em") or tds[1])
            for s in em.find_all("sup"):
                s.decompose()
            out.append({"page": page, "name": name, "level": i, "school": _txt(em), "classes": _split(_txt(tds[2])),
                        "casting_time": _txt(tds[3]), "range": _txt(tds[4]), "components": _txt(tds[5]),
                        "duration": _txt(tds[6])})
    return out


def parse_item_index(html):
    out = []
    for _, label, t in _tabs(page_content(html)):
        rarity = "Unknown" if label == "???" else label
        for tds in _rows(t):
            page, name = _link(tds[0])
            if not page or len(tds) < 3:
                continue
            out.append({"page": page, "name": name, "item_type": _txt(tds[1]), "rarity": rarity,
                        "attunement": _txt(tds[2]) not in ("-", "")})
    return out


def parse_feat_index(html):
    out = []
    for t in page_content(html).find_all("table"):
        h = t.find_previous(["h1", "h2"])
        cat = re.sub(r"\s*Feats?$", "", _txt(h)) if h else "Other"
        for tds in _rows(t):
            page, name = _link(tds[0])
            if page:
                out.append({"page": page, "name": name, "category": cat})
    return out


def parse_link_index(html):
    out = []
    for t in page_content(html).find_all("table"):
        for a in t.find_all("a", href=True):
            if a["href"].startswith("/") and ":" in a["href"]:
                out.append({"page": _page(a["href"]), "name": _txt(a)})
    return out


def parse_home_nav(html):
    out = []
    for h1 in page_content(html).find_all("h1"):
        a = h1.find("a", href=True)
        if not a or not a["href"].endswith(":main"):
            continue
        slug = a["href"].lstrip("/").split(":")[0]
        kids, seen = [], set()
        for k in h1.parent.find_all("a", href=True):
            href = k["href"]
            if not href.startswith(f"/{slug}:") or href.endswith(":main") or href in seen:
                continue
            seen.add(href)
            kids.append({"page": _page(href), "name": _txt(k)})
        out.append({"class_page": _page(a["href"]), "name": _txt(a), "children": kids})
    return out


def parse_rule_pages(html):
    c = page_content(html)
    out, seen = [], set()

    def add(a, group):
        p = _page(a["href"])
        if p not in seen:
            seen.add(p)
            out.append({"page": p, "name": _txt(a), "group": group})

    for a in c.find_all("a", href=True):
        h = a["href"]
        if (h.startswith("/equipment:") and h != "/equipment:all") or h in ("/magic-item:crafting", "/magic-item:artifact-traits"):
            add(a, "Equipment")
    # owner's call: no general Rules section (Misc pages, multiclassing)
    return out


def _slug(s):
    return re.sub(r"[^a-z0-9]+", "-", s.lower()).strip("-")


def parse_weapon_props(html):
    """Weapon property and mastery definitions from equipment:weapon: [{slug, name, kind, html}]."""
    out = []
    for t in page_content(html).find_all("table"):
        rows = list(_rows(t))
        head = [_txt(x) for x in t.find("tr").find_all(["th", "td"])]
        if head[:2] != ["Property", "Description"]:
            continue
        h = t.find_previous(["h1", "h2", "h3"])
        kind = "Weapon Mastery" if h is not None and "Mastery" in _txt(h) else "Weapon Property"
        for tds in rows:
            if len(tds) >= 2 and _txt(tds[0]) != "Property":
                out.append({"slug": _slug(_txt(tds[0])), "name": _txt(tds[0]), "kind": kind, "html": sanitize(tds[1])})
    return out


ARMOR_TABLES = ["Light", "Medium", "Heavy", "Shield"]  # the armor page's four tables, in page order, have no labels
TOOL_TYPES = {"Other Tool": "Tool", "Musical Instrument": "Instrument"}


def _equip_type(page, head0, caption, sub, heading, ti):
    if page == "equipment:weapon":
        if head0 == "Type":
            return "Ammunition"
        return f"Weapon ({(caption or 'Simple Melee Weapons').removesuffix(' Weapons')})"
    if page == "equipment:armor":
        return f"Armor ({ARMOR_TABLES[ti] if ti < len(ARMOR_TABLES) else 'Light'})"
    if page == "equipment:modern-firearms-and-explosives":
        return f"Weapon ({(sub or 'Martial Ranged Weapons').removesuffix(' Weapons')}, Firearm)" if head0.endswith(" Item") else "Explosive"
    if page == "equipment:tool":
        return TOOL_TYPES.get(head0, head0)
    if page == "equipment:mounts-and-vehicles":
        if head0 in ("Ship", "Vehicle"):
            return "Vehicle"
        return "Mount" if "Mounts" in heading else "Mount (Tack)"
    if page == "equipment:poison":
        return "Poison"
    return "Adventuring Gear"


EQUIP_PAGES = ("equipment:weapon", "equipment:armor", "equipment:adventuring-gear", "equipment:tool",
               "equipment:mounts-and-vehicles", "equipment:poison", "equipment:modern-firearms-and-explosives")


def _link_props(td, props):
    """Weapon property/mastery cell as html with each known property name linked to its definition."""
    parts = []
    for p in _txt(td).split(", "):
        name = p.split(" (")[0]
        pid = props.get(name)
        parts.append(f'<a href="#/e/{pid}">{name}</a>{p[len(name):]}' if pid else p)
    return ", ".join(parts)


def parse_equipment(html, page, props=None):
    """Mundane items from an equipment page's tables: [{slug, name, item_type, html}].
    props maps property/mastery names to entry ids, for linking weapon cells."""
    props = props or {}
    out, seen = [], set()
    for ti, t in enumerate(page_content(html).find_all("table")):
        trs = t.find_all("tr")
        cells = [tr.find_all(["td", "th"]) for tr in trs]
        hi = next((i for i, c in enumerate(cells) if len(c) >= 2), None)
        if hi is None:
            continue
        head = [_txt(x) for x in cells[hi]]
        if head[:2] in (["Property", "Description"], ["1d100", "Trinket"]) or head[0] == "Coin":
            continue
        caption = _txt(cells[0][0]) if hi == 1 else None
        h = t.find_previous(["h1", "h2", "h3"])
        heading, sub = _txt(h) if h is not None else "", None
        for c in cells[hi + 1:]:
            vals = [_txt(x) for x in c]
            if not vals or not vals[0]:
                continue
            if not any(vals[1:]):
                sub = vals[0]
                continue
            name = vals[0] + (" Saddle" if head[0] == "Saddle" else "")
            if _slug(name) in seen:
                continue
            seen.add(_slug(name))
            rows, longs = [], []
            for k, td, v in zip(head[1:], c[1:], vals[1:]):
                if k in ("Properties", "Mastery"):
                    rows.append((k, _link_props(td, props)))
                elif len(v) > 60:
                    longs.append(f"<p><strong>{k}.</strong> {sanitize(td)}</p>")
                else:
                    rows.append((k, v.replace("<", "&lt;")))
            table = "<table>" + "".join(f"<tr><th>{k}</th><td>{v}</td></tr>" for k, v in rows) + "</table>" if rows else ""
            out.append({"slug": _slug(name), "name": name,
                        "item_type": _equip_type(page, head[0], caption, sub, heading, ti), "html": table + "".join(longs)})
    return out


def parse_ua_index(html):
    """ua:all links grouped by the heading above them; the chronological listing repeats them and is skipped."""
    out, seen = [], set()
    for a in page_content(html).find_all("a", href=True):
        href = a["href"]
        if not href.startswith("/ua:") or href == "/ua:all" or href in seen:
            continue
        h = a.find_previous(["h1", "h2", "h3"])
        cat = _txt(h).rstrip(":") if h is not None else "Other"
        if cat.startswith("Chronological"):
            continue
        seen.add(href)
        out.append({"page": _page(href), "name": _txt(a), "category": cat})
    return out
