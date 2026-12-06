from scraper import campaign as C
from scraper.build import collect
from tests.test_build import FakeFetcher

MD = """<!-- note -->
# Gods

## The Main Pantheon

- **Torm** – the god of law and duty

## Torm

One of the Main Pantheon. See <https://example.com>.

# Lore

## Map

![Map](m.png)
"""


def test_parse_groups_and_inline_images(tmp_path):
    (tmp_path / "m.png").write_bytes(b"PNG")
    es = C.parse(MD, tmp_path)
    assert [(e["id"], e["group"]) for e in es] == [
        ("campaign/the-main-pantheon", "Gods"), ("campaign/torm", "Gods"), ("campaign/map", "Lore")]
    assert 'src="data:image/png;base64,UE5H"' in es[2]["html"]


def test_seal_load_roundtrip_and_collect_links(tmp_path):
    (tmp_path / "m.png").write_bytes(b"PNG")
    src, enc = tmp_path / "a.md", tmp_path / "c.enc"
    src.write_text(MD, encoding="utf-8")
    assert C.seal("pw", src, enc) == 3
    assert "Torm" not in enc.read_text(encoding="utf-8")
    camp = C.load("pw", enc)
    doc = collect(FakeFetcher(), None, campaign=lambda: camp)
    by = {e["id"]: e for e in doc["entries"]}
    assert '<a href="#/e/campaign/torm">Torm</a>' in by["campaign/the-main-pantheon"]["html"]
    assert '<a href="#/e/campaign/the-main-pantheon">Main Pantheon</a>' in by["campaign/torm"]["html"]
    assert 'target="_blank"' in by["campaign/torm"]["html"]
    assert C.SOURCE not in {s["name"] for s in doc["sources"]}


def test_load_missing_file_is_empty(tmp_path):
    assert C.load("pw", tmp_path / "none.enc") == []
