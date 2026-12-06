"""The group's own campaign (Aphios) as app entries.

The repo is public, so the editable source (campaign/aphios.md plus its images) stays local and gitignored; only the
encrypted scraper/campaign.enc is committed. Edit the source, then run `python -m scraper.campaign` (needs
DATA_PASSWORD) and commit campaign.enc. The build decrypts it with the same password.
"""
import base64
import gzip
import json
import mimetypes
import os
import re
import sys
from pathlib import Path

import markdown

from .crypto import decrypt, encrypt
from .srd import slug

ROOT = Path(__file__).resolve().parent.parent
SRC = ROOT / "campaign" / "aphios.md"
ENC = Path(__file__).with_name("campaign.enc")
SOURCE = "Aphios Campaign"
GROUPS = ("Lore", "Gods", "Nations", "Cities", "Regions")  # the home screen's Campaign section, in this order


def parse(md: str, img_dir: Path) -> list:
    """'# Group' / '## Name' markdown -> entries; local images become data URIs so they stay inside the encryption."""
    def inline(m):
        p = img_dir / m.group(2)
        mime = mimetypes.guess_type(p.name)[0] or "application/octet-stream"
        return f'<img alt="{m.group(1)}" src="data:{mime};base64,{base64.b64encode(p.read_bytes()).decode()}">'

    out, group = [], None
    for block in re.split(r"(?m)^(?=#{1,2} )", md):
        head, _, body = block.partition("\n")
        if head.startswith("# "):
            group = head[2:].strip()
        elif head.startswith("## ") and group:
            name = head[3:].strip()
            html = markdown.markdown(body.strip())
            html = re.sub(r'<img alt="([^"]*)" src="(?!https?:|data:)([^"]+)"\s*/?>', inline, html)
            out.append({"id": "campaign/" + slug(name), "type": "rule", "group": group, "name": name, "url": "",
                        "source": SOURCE, "html": html})
    return out


def link_terms_for(entries) -> dict:
    """Entry names (without a leading "The ") as cross-link phrases."""
    return {re.sub(r"^The ", "", e["name"]): e["id"] for e in entries}


def seal(password: str, src: Path = SRC, out: Path = ENC) -> int:
    entries = parse(src.read_text(encoding="utf-8"), src.parent)
    raw = json.dumps(entries, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    out.write_text(json.dumps(encrypt(gzip.compress(raw), password)), encoding="utf-8")
    return len(entries)


def load(password: str, path: Path = ENC) -> list:
    if not path.exists():
        return []
    return json.loads(gzip.decompress(decrypt(json.loads(path.read_text(encoding="utf-8")), password)))


if __name__ == "__main__":
    pw = os.environ.get("DATA_PASSWORD")
    if not pw:
        sys.exit("DATA_PASSWORD env var is required.")
    print(f"{seal(pw)} campaign entries -> {ENC}")
