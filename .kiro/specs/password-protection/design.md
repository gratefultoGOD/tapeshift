# Design Document: password-protection

## Choices

| Decision | Choice | Alternatives considered |
| --- | --- | --- |
| KDF | Argon2id v1.3, m = 64 MiB, t = 3, p = 1 | PBKDF2-SHA256 600k (native, but not memory-hard); scrypt (no Web Crypto support either) |
| KDF implementation | `hash-wasm` 4.13.0 (MIT, WASM) | `argon2-browser` (unmaintained); own implementation (rejected: custom crypto) |
| Cipher | AES-256-GCM, 128-bit tag, Web Crypto | ChaCha20-Poly1305 (not in Web Crypto); AES-CTR + HMAC (more moving parts) |
| Associated data | Entire container header including KDF params, salt, nonce and its CRC | Only salt/nonce (would let an attacker alter flags/lengths) |
| Metadata | Filename and MIME inside the ciphertext | Clear metadata (leaks the filename) |

## Data flow

```
password --NFC--> Argon2id(salt, m, t, p) --> 32-byte key (raw bytes zeroed after import)
header = "TAPE" | v1 | flags=1 | bodyLen | kdf=1 | m | t | p | salt | nonce | CRC-32
body   = AES-256-GCM(key, nonce, aad = header, plaintext = compression|size|sha256|name|mime|data)
```

Decoding: verify header CRC -> check KDF bounds -> body length == declared -> body >= 16 bytes -> derive key ->
GCM decrypt (any failure -> AUTH_FAILED) -> parse body -> bounded inflate -> SHA-256 compare.

The UI decodes the audio once; the recovered ciphertext container is kept in memory so password retries only re-run
the KDF and GCM.

## Threat notes

- The KDF runs before authentication, so a crafted header can make a victim's browser spend at most about 1.3x the
  default work (64 MiB, 4 passes). Found by the clean-context security review; previous bound was 256 MiB x 10 passes.
- JavaScript strings cannot be wiped; the password lives in component state until the page is closed.
- AES-GCM nonce reuse is avoided by a random nonce per encode under a key that is itself unique per random salt.
