from pathlib import Path

from scraper.build import collect, link_conditions, rewrite_links
from scraper.sources import is_official

FX = Path(__file__).parent / "fixtures"


def fx(n):
    return (FX / n).read_text(encoding="utf-8")


def test_rewrite_known_link():
    out = rewrite_links('<a href="/spell:fireball">x</a>', {"spell/fireball"})
    assert 'href="#/e/spell/fireball"' in out and "target" not in out


def test_rewrite_unknown_link_becomes_text():
    out = rewrite_links('<p><a href="/spell:nope">x</a></p>', set())
    assert out == "<p>x</p>"


def test_rewrite_index_link_to_app_list():
    out = rewrite_links('<a href="/spell:all">x</a><a href="/magic-item:all#toc1">y</a>', set())
    assert 'href="#/list/spell"' in out and 'href="#/list/item"' in out


def test_is_official():
    assert is_official("Player's Handbook")
    assert is_official("Heroes of Faerûn")
    assert not is_official("World of Warcraft")


def _tab_index(tabs, head, rows):
    t = "".join(f'<div><table><tr>{head}</tr>{r}</table></div>' for r in rows)
    lis = "".join(f"<li><a><em>{x}</em></a></li>" for x in tabs)
    return f'<div id="page-content"><div class="yui-navset"><ul class="yui-nav">{lis}</ul><div class="yui-content">{t}</div></div></div>'


class FakeFetcher:
    failed = []

    def __init__(self):
        spell_row = '<tr><td><a href="/spell:fireball">Fireball</a></td><td><em>Evocation</em></td><td>Wizard</td><td>Action</td><td>150 feet</td><td>V</td><td>Instantaneous</td></tr>'
        item_row = '<tr><td><a href="/magic-item:amulet">Amulet</a></td><td>Wondrous Item</td><td>Attunement</td><td>1 GP</td></tr>'
        link = lambda p, n: f'<div id="page-content"><table><tr><td><a href="/{p}">{n}</a></td></tr></table></div>'
        self.pages = {
            "": fx("home_nav.html"),
            "spell:all": _tab_index(["Cantrip", "1st", "2nd", "3rd"], "<th>Name</th>", ["", "", "", spell_row]),
            "spell:fireball": fx("spell.html"),
            "magic-item:all": _tab_index(["Common"], "<th>Item Name</th>", [item_row]),
            "magic-item:amulet": fx("item.html"),
            "feat:all": fx("feat_index.html"),
            "feat:alertish": fx("no_source.html"),
            "feat:stabby": fx("no_source.html"),
            "background:all": link("background:acolyte", "Acolyte"),
            "background:acolyte": fx("no_source.html"),
            "species:all": link("species:elf", "Elf"),
            "species:elf": fx("no_source.html"),
            "fighter:main": fx("class_main.html"),
            "fighter:champion": fx("spell_odd.html"),
            "fighter:banneret": fx("no_source.html"),
            "fighter:spell-list": fx("no_source.html"),
            "equipment:armor": fx("no_source.html"),
            "bastions": fx("no_source.html"),
        }

    def get(self, page):
        return self.pages.get(page)


def test_collect_with_fake_fetcher():
    doc = collect(FakeFetcher(), None)
    by = {e["id"]: e for e in doc["entries"]}
    assert by["spell/fireball"]["type"] == "spell" and by["spell/fireball"]["name"] == "Fireball"
    assert {"name": "Player's Handbook", "official": True} in doc["sources"]
    assert by["fighter/main"]["type"] == "class"
    assert by["fighter/main"]["subclasses"] == ["fighter/champion", "fighter/banneret"]
    assert by["fighter/main"]["extras"] == ["fighter/spell-list"]
    assert by["fighter/spell-list"]["type"] == "rule" and by["fighter/spell-list"]["group"] == "Fighter"
    assert by["fighter/champion"]["type"] == "subclass" and by["fighter/champion"]["class"] == "fighter/main"
    assert by["feat/stabby"]["category"] == "Fighting Style"
    assert by["feat/alertish"]["source"] == "Unknown"
    assert "bastions" not in by
    assert '#/e/spell/fireball' in by["spell/fireball"]["html"]
    assert "spell:nope" not in by["spell/fireball"]["html"]
    assert all(e["url"].startswith("https://dnd2024.wikidot.com/") for e in doc["entries"] if e.get("group") != "Conditions")
    assert by["condition/prone"]["type"] == "rule" and by["condition/prone"]["group"] == "Conditions"
    assert '<a href="#/e/condition/incapacitated">Incapacitated</a>' in by["condition/stunned"]["html"]
    assert '#/e/condition/stunned' not in by["condition/stunned"]["html"]
    assert any(s["name"] == "Free Rules (SRD 5.2.1)" and s["official"] for s in doc["sources"])
    assert {"spell", "item", "feat", "background", "species", "class", "subclass", "rule"} <= {e["type"] for e in doc["entries"]}


def test_collect_limit_caps_per_type():
    doc = collect(FakeFetcher(), 1)
    assert sum(e["type"] == "feat" for e in doc["entries"]) == 1


def test_rewrite_wiki_anchor_becomes_text():
    assert rewrite_links('<td><a href="#toc3">Flash of Genius</a></td>', set()) == "<td>Flash of Genius</td>"


def test_is_official_variants():
    assert is_official("DND Beyond Drops - July 2026")
    assert is_official("Forgotten Realms - Adventures in Faerun")
    assert not is_official("Arcana Unleashed - Deadfall")


def test_link_conditions():
    out = link_conditions("<p>it has the Blinded or Deafened condition</p>")
    assert out == ('<p>it has the <a href="#/e/condition/blinded">Blinded</a> or '
                   '<a href="#/e/condition/deafened">Deafened</a> condition</p>')


def test_link_conditions_skips_links_headings_and_lowercase():
    html = '<h3>Prone</h3><p><a href="#/e/spell/x">Invisible</a> ends; you feel poisoned. Invisibility</p>'
    assert link_conditions(html) == html
