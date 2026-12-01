from pathlib import Path
from scraper.fetch import Fetcher


class Resp:
    def __init__(self, status=200, text="<p>ok</p>"):
        self.status_code, self.text = status, text


class Sess:
    def __init__(self, fn):
        self.fn, self.calls, self.headers = fn, 0, {}

    def get(self, url, timeout=None):
        self.calls += 1
        return self.fn()


def mk(tmp_path, fn, monkeypatch):
    monkeypatch.setattr("scraper.fetch.time.sleep", lambda s: None)
    s = Sess(fn)
    return Fetcher(tmp_path, delay=1.0, session=s), s


def test_get_uses_cache(tmp_path, monkeypatch):
    (tmp_path / "spell__fireball.html").write_text("cached", encoding="utf-8")
    f, s = mk(tmp_path, lambda: Resp(), monkeypatch)
    assert f.get("spell:fireball") == "cached"
    assert s.calls == 0


def test_get_retries_then_gives_up(tmp_path, monkeypatch):
    f, s = mk(tmp_path, lambda: Resp(503), monkeypatch)
    assert f.get("x:y") is None
    assert f.failed == ["x:y"]
    assert s.calls == 4 or s.calls == 3


def test_get_raising_session(tmp_path, monkeypatch):
    def boom():
        raise OSError("net")
    f, s = mk(tmp_path, boom, monkeypatch)
    assert f.get("x:y") is None and f.failed == ["x:y"]


def test_get_writes_cache(tmp_path, monkeypatch):
    f, s = mk(tmp_path, lambda: Resp(200, "<b>hi</b>"), monkeypatch)
    assert f.get("") == "<b>hi</b>"
    assert (tmp_path / "_home.html").read_text(encoding="utf-8") == "<b>hi</b>"
