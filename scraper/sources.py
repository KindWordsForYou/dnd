import re

OFFICIAL_PATTERNS = [
    r"player'?s handbook", r"dungeon master'?s guide", r"monster manual", r"faer[uû]n",
    r"forge of the artificer", r"lorwyn", r"ravenloft", r"d(&|n)d beyond", r"free rules", r"basic rules", r"astarion's book of hungers",
]
_RE = [re.compile(p, re.I) for p in OFFICIAL_PATTERNS]


def is_official(source: str) -> bool:
    return any(r.search(source) for r in _RE)
