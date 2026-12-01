import base64
import hashlib
import os

from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from cryptography.hazmat.primitives.kdf.pbkdf2 import PBKDF2HMAC


def _key(password, salt, iter):
    return PBKDF2HMAC(algorithm=hashes.SHA256(), length=32, salt=salt, iterations=iter).derive(password.encode("utf-8"))


def _b64(b):
    return base64.b64encode(b).decode()


def encrypt(data: bytes, password: str, iter: int = 600000) -> dict:
    # shortcut: salt derived from the password so phones keep their stored key across weekly rebuilds;
    # fine for one shared group password, switch to a random salt if per-user passwords ever exist.
    salt = hashlib.sha256(b"dnd2024-reference-salt:" + password.encode("utf-8")).digest()[:16]
    iv = os.urandom(12)
    ct = AESGCM(_key(password, salt, iter)).encrypt(iv, data, None)
    return {"v": 1, "iter": iter, "salt": _b64(salt), "iv": _b64(iv), "ct": _b64(ct)}


def decrypt(blob: dict, password: str) -> bytes:
    key = _key(password, base64.b64decode(blob["salt"]), blob["iter"])
    return AESGCM(key).decrypt(base64.b64decode(blob["iv"]), base64.b64decode(blob["ct"]), None)
