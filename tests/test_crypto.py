import gzip
import json

import pytest

from scraper.crypto import decrypt, encrypt


def test_crypto_roundtrip():
    blob = encrypt(b"hello", "pw", iter=1000)
    assert blob["v"] == 1 and blob["iter"] == 1000
    assert decrypt(blob, "pw") == b"hello"


def test_crypto_wrong_password_raises():
    with pytest.raises(Exception):
        decrypt(encrypt(b"hello", "pw", iter=1000), "nope")


def test_vector_decrypts():
    from pathlib import Path
    blob = json.loads((Path(__file__).parent / "fixtures" / "vector.enc.json").read_text())
    assert json.loads(gzip.decompress(decrypt(blob, "test-password"))) == {"hello": "world"}


def test_salt_stable_across_builds():
    a, b = encrypt(b"x", "pw", iter=1000), encrypt(b"x", "pw", iter=1000)
    assert a["salt"] == b["salt"] and a["iv"] != b["iv"]
