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


def test_account_proof_matches_what_an_unlocked_phone_sends():
    import base64, hashlib
    from scraper.crypto import _key, account_proof, encrypt
    blob = encrypt(b"x", "pw", iter=1000)
    stored = base64.b64encode(_key("pw", base64.b64decode(blob["salt"]), 1000)).decode()  # 'dnd.key' on the phone
    assert account_proof("pw", iter=1000) == hashlib.sha256(f"dnd-accounts:{stored}".encode()).hexdigest()
