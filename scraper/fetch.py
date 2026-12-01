import logging
import time
from pathlib import Path

import requests

BASE = "https://dnd2024.wikidot.com"
UA = "dnd2024-reference-scraper/0.1 (private use)"
log = logging.getLogger("fetch")


class Fetcher:
    def __init__(self, cache_dir=Path(".cache"), delay=1.0, session=None):
        self.cache_dir, self.delay = Path(cache_dir), delay
        self.session = session or requests.Session()
        self.session.headers["User-Agent"] = UA
        self.failed: list[str] = []
        self._last = 0.0

    def _path(self, page):
        name = "_home" if page == "" else page.replace(":", "__")
        return self.cache_dir / (name + ".html")

    def get(self, page):
        p = self._path(page)
        if p.exists():
            return p.read_text(encoding="utf-8")
        url = f"{BASE}/{page}"
        for attempt in range(4):
            if attempt:
                time.sleep(2 ** attempt)  # 2, 4, 8 s
            wait = self.delay - (time.monotonic() - self._last)
            if wait > 0:
                time.sleep(wait)
            self._last = time.monotonic()
            try:
                r = self.session.get(url, timeout=30)
            except Exception as e:
                log.warning("%s: %s", page, e)
                continue
            if r.status_code == 200:
                self.cache_dir.mkdir(parents=True, exist_ok=True)
                p.write_text(r.text, encoding="utf-8")
                return r.text
            if r.status_code == 404:
                break
            log.warning("%s: HTTP %s", page, r.status_code)
        self.failed.append(page)
        return None
