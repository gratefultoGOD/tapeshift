"""Generate Argon2id (v1.3) vectors with the independent argon2-cffi reference (libargon2 bindings).

Usage:  python scripts/oracle/argon2_vectors.py
Output: src/codec/__fixtures__/argon2id-vectors.json
"""
import json
import os

from argon2.low_level import Type, hash_secret_raw
import importlib.metadata as md

CASES = [
    # (password, salt hex, memory KiB, iterations, parallelism)
    ("password", "736f6d6573616c74736f6d6573616c74", 8192, 1, 1),
    ("correct horse battery staple", "000102030405060708090a0b0c0d0e0f", 8192, 2, 1),
    ("p\u00e4ssw\u00f6rd \U0001F4FC", "ffeeddccbbaa99887766554433221100", 16384, 1, 2),
    ("TapeShift default cost", "a1b2c3d4e5f60718293a4b5c6d7e8f90", 65536, 3, 1),
]

vectors = []
for pw, salt_hex, m, t, p in CASES:
    out = hash_secret_raw(
        secret=pw.encode("utf-8"),
        salt=bytes.fromhex(salt_hex),
        time_cost=t,
        memory_cost=m,
        parallelism=p,
        hash_len=32,
        type=Type.ID,
        version=19,
    )
    vectors.append({"password": pw, "salt": salt_hex, "memoryKiB": m, "iterations": t, "parallelism": p, "hash": out.hex()})

out_dir = os.path.join(os.path.dirname(__file__), "..", "..", "src", "codec", "__fixtures__")
path = os.path.normpath(os.path.join(out_dir, "argon2id-vectors.json"))
with open(path, "w", encoding="utf-8", newline="\n") as fh:
    json.dump({"generator": f"argon2-cffi {md.version('argon2-cffi')}", "vectors": vectors}, fh, indent=1, ensure_ascii=False)
    fh.write("\n")
print(f"wrote {len(vectors)} vectors to {path}")
