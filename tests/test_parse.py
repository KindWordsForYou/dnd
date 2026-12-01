from pathlib import Path

from bs4 import BeautifulSoup

from scraper import parse as P

FX = Path(__file__).parent / "fixtures"


def fx(name):
    return (FX / name).read_text(encoding="utf-8")


def test_spell_leveled():
    s = P.parse_spell(fx("spell.html"), None)
    assert s["level"] == 3 and s["school"] == "Evocation"
    assert s["classes"] == ["Sorcerer", "Wizard"]
    assert s["concentration"] is True and s["ritual"] is False
    assert s["source"] == "Player's Handbook"
    assert s["casting_time"] == "Action" and s["range"] == "150 feet"
    assert "Source:" not in s["html"]


def test_spell_cantrip():
    s = P.parse_spell(fx("spell_cantrip.html"), None)
    assert s["level"] == 0 and s["school"] == "Evocation"
    assert s["classes"] == ["Artificer", "Wizard"]


def test_spell_ritual():
    h = '<div id="page-content"><p>Source: X</p><p><em>Level 1 Divination (Ritual) (Wizard)</em></p><p><strong>Casting Time:</strong> Action</p></div>'
    s = P.parse_spell(h, None)
    assert s["ritual"] is True and s["level"] == 1 and s["classes"] == ["Wizard"]
    h2 = h.replace("(Ritual) ", "").replace("Action", "Action or Ritual")
    assert P.parse_spell(h2, None)["ritual"] is True


def test_spell_odd_line_falls_back_to_index(caplog):
    row = {"level": 2, "school": "Illusion", "classes": ["Bard"]}
    s = P.parse_spell(fx("spell_odd.html"), row)
    assert s["level"] == 2 and s["school"] == "Illusion" and s["classes"] == ["Bard"]
    assert "odd" in caplog.text.lower() or "match" in caplog.text.lower()


def test_no_source_is_unknown():
    assert P.parse_generic(fx("no_source.html"))["source"] == "Unknown"


def test_item():
    i = P.parse_item(fx("item.html"), None)
    assert i["item_type"] == "Wondrous Item" and i["rarity"] == "Rare"
    assert i["attunement"] is True and i["cursed"] is True
    assert i["source"] == "Dungeon Master's Guide"


def test_class_main_split():
    c = P.parse_class_main(fx("class_main.html"))
    assert "Intro paragraph one" in c["info_html"] and "<table" not in c["info_html"]
    assert "<th>Level</th>" in c["table_html"] and "Core Madeup Traits" not in c["table_html"]
    assert "Core Madeup Traits" in c["base_html"] and "Zap text" in c["base_html"]
    assert "<th>Level</th>" not in c["base_html"]
    assert c["source"] == "Player's Handbook"


def test_sanitize_strips_script_and_onclick():
    c = P.page_content(fx("spell.html"))
    out = P.sanitize(c)
    assert "<script" not in out and "alert(1)" not in out and "onclick" not in out
    assert 'href="/spell:fireball"' in out


def test_sanitize_drops_attrs_and_bad_tags():
    c = BeautifulSoup('<div id="page-content"><p class="x" style="a:b">hi <img src="x"><a href="javascript:evil()" onclick="z">l</a><td colspan="2">c</td></p></div>', "html.parser").div
    out = P.sanitize(c)
    assert "class=" not in out and "style=" not in out and "<img" not in out and "javascript" not in out


def test_spell_index():
    rows = P.parse_spell_index(fx("spell_index.html"))
    assert [r["level"] for r in rows] == [0, 1]
    z = rows[0]
    assert z["page"] == "spell:zap" and z["name"] == "Zap" and z["school"] == "Evocation"
    assert z["classes"] == ["Artificer", "Wizard"] and z["range"] == "60 feet"


def test_item_index():
    rows = P.parse_item_index(fx("item_index.html"))
    assert [(r["name"], r["rarity"], r["attunement"]) for r in rows] == [
        ("Made-Up Ring", "Common", False), ("Odd Boots", "Common", True), ("Mystery", "Unknown", False)]
    assert rows[0]["item_type"] == "Ring"


def test_feat_index():
    rows = P.parse_feat_index(fx("feat_index.html"))
    assert [(r["page"], r["category"]) for r in rows] == [("feat:alertish", "Origin"), ("feat:stabby", "Fighting Style")]


def test_link_index():
    h = '<div id="page-content"><table><tr><td><a href="/species:elf">Elf</a></td><td><a href="/x">no</a></td></tr></table></div>'
    assert P.parse_link_index(h) == [{"page": "species:elf", "name": "Elf"}]


def test_home_nav():
    nav = P.parse_home_nav(fx("home_nav.html"))
    assert len(nav) == 1 and nav[0]["class_page"] == "fighter:main" and nav[0]["name"] == "Fighter"
    assert [c["page"] for c in nav[0]["children"]] == ["fighter:spell-list", "fighter:champion", "fighter:banneret"]
    assert all("show block" not in c["name"] for c in nav[0]["children"])


def test_rule_pages():
    rules = {r["page"]: r for r in P.parse_rule_pages(fx("home_nav.html"))}
    assert rules["equipment:armor"]["group"] == "Equipment"
    assert rules["magic-item:crafting"]["group"] == "Equipment"
    assert rules["magic-item:artifact-traits"]["group"] == "Equipment"
    assert "class:multiclassing" not in rules and "bastions" not in rules
    assert "equipment:all" not in rules and "magic-item:armor" not in rules


def test_class_main_keeps_all_level_tables():
    html = fx("class_main.html").replace(
        "</table>",
        "</table><table><tr><th>Level</th><th>Cantrips</th></tr><tr><td>1</td><td>2</td></tr></table>",
        2,
    )
    c = P.parse_class_main(html)
    assert "<th>Cantrips</th>" in c["table_html"] and "<th>Cantrips</th>" not in c["base_html"]


def test_spell_em_line_inside_fields_paragraph():
    html = ('<div id="page-content"><p>Source: Made Up Book</p>'
            '<p><em>Level 5 Abjuration (Bard, Wizard)</em><br/> <strong>Casting Time:</strong> Action<br/>'
            '<strong>Duration:</strong> Concentration, up to 1 minute</p><p>Body.</p></div>')
    s = P.parse_spell(html, None)
    assert s["level"] == 5 and s["school"] == "Abjuration" and s["classes"] == ["Bard", "Wizard"]
    assert s["casting_time"] == "Action" and s["concentration"] is True
    assert "Level 5" not in s["html"]


def test_source_line_shares_paragraph_with_spell_line():
    html = ('<div id="page-content"><p>Source: Source: Made Up Book<br/><em>Level 8 Evocation (Cleric, Wizard)</em><br/>'
            '<strong>Casting Time:</strong> Bonus Action</p><p>Body.</p></div>')
    s = P.parse_spell(html, None)
    assert s["source"] == "Made Up Book"
    assert s["level"] == 8 and s["casting_time"] == "Bonus Action"
