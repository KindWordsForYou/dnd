from scraper import parse as P
from scraper.build import glossary_terms, link_terms, rewrite_links, _term_re
from scraper.srd import glossary_entries, monster_entries

GLOSSARY = """# Rules Glossary

## Glossary Conventions

Intro.

## Rules Definitions

#### Advantage

If you have Advantage on a D20 Test, roll two d20s.

#### Blinded [Condition]

Skipped: conditions.py has it.

#### Dash [Action]

You gain extra movement.

### Swim Speed

Odd heading level in the source.
"""

MONSTERS = """# Monsters A–Z

## Dragons

Group intro, no stat block.

### White Dragon Wyrmling

_Medium Dragon (Chromatic), Chaotic Evil_

**AC** 16 **Initiative** +2 (12) <br>
**HP** 32 (5d8 + 10) <br>
**CR** 2 (450 XP; PB +2)

#### Actions

**_Rend._** _Melee Attack Roll:_ +4.

## Goblin Warrior

_Small or Medium Fey (Goblinoid), Chaotic Neutral_

**AC** 15 **Initiative** −2 (12) <br>
**HP** 10 (3d6) <br>
**CR** 1/4 (XP 50; PB +2)
"""


def test_glossary_entries():
    by = {e["name"]: e for e in glossary_entries(GLOSSARY)}
    assert set(by) == {"Advantage", "Dash", "Swim Speed"}
    assert by["Dash"]["category"] == "Action" and by["Advantage"]["category"] == "Rule"
    assert by["Advantage"]["id"] == "glossary/advantage" and "roll two d20s" in by["Advantage"]["html"]
    assert "System Reference Document" in by["Advantage"]["html"]


def test_monster_entries():
    ms = monster_entries(MONSTERS)
    assert [m["name"] for m in ms] == ["White Dragon Wyrmling", "Goblin Warrior"]
    w, g = ms
    assert (w["size"], w["creature_type"], w["cr"], w["xp"], w["ac"], w["hp"], w["init"]) == ("Medium", "Dragon", "2", 450, 16, 32, 2)
    assert (g["size"], g["creature_type"], g["cr_num"], g["xp"], g["init"]) == ("Small or Medium", "Fey", 0.25, 50, -2)
    assert "Chromatic" not in w["html"] and "<h4>Actions</h4>" in w["html"]


def test_animals_keep_their_actions():
    w, b = monster_entries("""## Wolf

_Medium Beast, Unaligned_

**AC** 12
**CR** 1/4 (XP 50; PB +2)

### Traits

**_Pack Tactics._** Advantage.

### Actions

**_Bite._** _Melee Attack Roll:_ +4.

## Bat

_Tiny Beast, Unaligned_

**CR** 0 (XP 10; PB +2)
""")
    assert "<h4>Traits</h4>" in w["html"] and "<h4>Actions</h4>" in w["html"] and "Bite" in w["html"]
    assert "Bite" not in b["html"]


def test_link_glossary_terms_plural_and_actions():
    terms = glossary_terms(glossary_entries(GLOSSARY))
    assert terms == {"Advantage": "glossary/advantage", "Dash action": "glossary/dash"}
    out = link_terms("<p>Two Advantages; take the Dash action.</p>", "", terms, _term_re(terms))
    assert '<a href="#/e/glossary/advantage">Advantage</a>s' in out
    assert '<a href="#/e/glossary/dash">Dash action</a>' in out


def test_rewrite_keeps_app_links():
    assert rewrite_links('<a href="#/e/x/y">x</a>', set()) == '<a href="#/e/x/y">x</a>'


WEAPONS = """<div id="page-content"><p>Source: Player's Handbook</p><h2>Simple Weapons</h2>
<table><tr><td colspan="6">Simple Melee Weapons</td></tr>
<tr><th>Name</th><th>Damage</th><th>Properties</th><th>Mastery</th><th>Weight</th><th>Cost</th></tr>
<tr><td>Dagger</td><td>1d4 Piercing</td><td>Finesse, Thrown (Range 20/60)</td><td>Nick</td><td>1 lb.</td><td>2 GP</td></tr></table>
<h2>Weapon Properties</h2><table><tr><th>Property</th><th>Description</th></tr><tr><td>Finesse</td><td>Use Dex.</td></tr>
<tr><td>Thrown</td><td>Throw it.</td></tr></table>
<h2>Mastery Properties</h2><table><tr><th>Property</th><th>Description</th></tr><tr><td>Nick</td><td>Extra attack.</td></tr></table>
</div>"""


def test_weapon_props_and_items():
    props = {p["name"]: p["kind"] for p in P.parse_weapon_props(WEAPONS)}
    assert props == {"Finesse": "Weapon Property", "Thrown": "Weapon Property", "Nick": "Weapon Mastery"}
    ids = {"Finesse": "weapon-property/finesse", "Thrown": "weapon-property/thrown", "Nick": "weapon-mastery/nick"}
    [d] = P.parse_equipment(WEAPONS, "equipment:weapon", ids)
    assert d["name"] == "Dagger" and d["item_type"] == "Weapon (Simple Melee)"
    assert '<a href="#/e/weapon-property/thrown">Thrown</a> (Range 20/60)' in d["html"]
    assert '<a href="#/e/weapon-mastery/nick">Nick</a>' in d["html"]


def test_gear_long_text_becomes_paragraph():
    html = """<div id="page-content"><table><tr><th>Item</th><th>Weight</th><th>Cost</th><th>Function</th></tr>
    <tr><td>Acid</td><td>1 lb.</td><td>25 GP</td><td>When you take the Attack action, you can replace one of your attacks with throwing it.</td></tr>
    </table></div>"""
    [a] = P.parse_equipment(html, "equipment:adventuring-gear")
    assert a["item_type"] == "Adventuring Gear" and "<p><strong>Function.</strong> When you take" in a["html"]
    assert "<th>Cost</th><td>25 GP</td>" in a["html"]


def test_ua_index_skips_chronological():
    html = """<div id="page-content"><h1>Subclasses</h1><p><a href="/ua:subclass-x">X UA</a></p>
    <h1>Chronological:</h1><p><a href="/ua:subclass-x">X UA</a><a href="/ua:feat-y">Y</a></p></div>"""
    assert P.parse_ua_index(html) == [{"page": "ua:subclass-x", "name": "X UA", "category": "Subclasses"}]
