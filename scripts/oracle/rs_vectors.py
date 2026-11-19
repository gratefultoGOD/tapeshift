"""Generate Reed-Solomon test vectors with the independent `reedsolo` 1.7.0 reference.

Usage:  python scripts/oracle/rs_vectors.py
Output: src/codec/__fixtures__/rs-vectors.json

The TypeScript implementation must reproduce the parity bytes exactly and reach the same
decode outcome (same corrected message, or failure) on every vector, including vectors with
more errors than the code can correct.
"""
import json
import os
import random

import reedsolo

assert reedsolo.__name__ == "reedsolo"
reedsolo.init_tables(0x11D, 2, 8)  # field 0x11d, generator 2 (TapeShift conventions)

rng = random.Random(20261119)
vectors = []

# (message length, nsym): includes TapeShift's inner code (150, 32) and outer shapes (D, P).
SHAPES = [(150, 32), (150, 32), (150, 32), (223, 32), (10, 4), (1, 2), (9, 2), (40, 6), (133, 17), (200, 55)]

for msg_len, nsym in SHAPES:
    for trial in range(12):
        msg = bytearray(rng.randrange(256) for _ in range(msg_len))
        cw = reedsolo.rs_encode_msg(msg, nsym)
        n = len(cw)
        # Pick an error/erasure budget: mostly correctable, some beyond the bound.
        if trial < 9:
            f = rng.randrange(0, nsym + 1)
            e = rng.randrange(0, (nsym - f) // 2 + 1)
        else:
            f = rng.randrange(0, nsym // 2 + 1)
            e = (nsym - f) // 2 + rng.randrange(1, 4)
        positions = rng.sample(range(n), min(n, e + f))
        erase_pos = sorted(positions[:f])
        err_pos = positions[f:]
        bad = bytearray(cw)
        for p in erase_pos:
            bad[p] = rng.randrange(256)
        for p in err_pos:
            bad[p] ^= rng.randrange(1, 256)
        try:
            dec, _ecc, _errata = reedsolo.rs_correct_msg(bad, nsym, erase_pos=list(erase_pos))
            outcome = {"ok": True, "message": bytes(dec).hex()}
        except reedsolo.ReedSolomonError:
            outcome = {"ok": False}
        vectors.append(
            {
                "nsym": nsym,
                "message": bytes(msg).hex(),
                "codeword": bytes(cw).hex(),
                "received": bytes(bad).hex(),
                "erasures": list(erase_pos),
                "errors": len(err_pos),
                "expect": outcome,
            }
        )

out_dir = os.path.join(os.path.dirname(__file__), "..", "..", "src", "codec", "__fixtures__")
os.makedirs(out_dir, exist_ok=True)
path = os.path.normpath(os.path.join(out_dir, "rs-vectors.json"))
with open(path, "w", encoding="utf-8", newline="\n") as fh:
    json.dump({"generator": "reedsolo 1.7.0", "prim": "0x11d", "fcr": 0, "vectors": vectors}, fh, indent=1)
    fh.write("\n")

ok = sum(1 for v in vectors if v["expect"]["ok"])
print(f"wrote {len(vectors)} vectors ({ok} decodable by reedsolo) to {path}")
