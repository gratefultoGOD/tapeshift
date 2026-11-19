# Implementation Plan

Verification: `npx vitest run --project fast src/codec/crypto.test.ts` and the password journey in `e2e/journey.spec.ts`.

- [x] 1. `crypto.ts`: Argon2id via hash-wasm, AES-256-GCM via Web Crypto, KDF parameter validation
  - _Requirements: 1.1, 1.2, 2.3_
- [x] 2. Oracle vectors from argon2-cffi 25.1.0 (`scripts/oracle/argon2_vectors.py`), 4 vectors incl. the default cost
  - _Requirements: 3.1_
- [x] 3. Container integration: encrypted header layout, header as additional data, metadata inside ciphertext
  - _Requirements: 1.2_
- [x] 4. Decoder statuses `needs-password` / `auth-failed` and `unlockContainer()` for retries without re-demodulating
  - _Requirements: 2.1, 2.2_
- [x] 5. Tests: wrong password, altered ciphertext, altered header with valid CRC, fresh salt/nonce, trailing bytes, audio round trip
  - _Requirements: 3.2_
- [x] 6. UI: toggle, password + confirm (>= 8 chars), cost disclosure, unlock form; e2e locked -> wrong -> right
  - _Requirements: 1.3, 2.1, 2.2_
- [x] 7. Hardening from security review: KDF bounds 64 MiB / 4 passes, short-body rejection, WASM failure mapping
  - _Requirements: 2.3_
