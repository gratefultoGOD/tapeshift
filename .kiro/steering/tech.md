---
inclusion: always
---

# TapeShift technical steering

## Stack
- React 19 + TypeScript 6.0 + Vite 8, Tailwind CSS 4 (via `@tailwindcss/vite`).
- Vitest 5 (+ fast-check for property tests), Playwright (installed Chrome channel) for end-to-end tests.
- Codec runs in a module Web Worker in the browser and directly in Node for tests and the CLI.
- Runtime dependencies are deliberately few: `fflate` (deflate, MIT) and `hash-wasm` (Argon2id, MIT).
- No backend, accounts, telemetry, external APIs or paid services. Static hosting only.
- TypeScript is pinned to 6.0.x because typescript-eslint 8.x supports `<6.1`.

## Codec priorities (in order)
1. Correctness: byte-exact round trip, verified by SHA-256.
2. Honesty: no hidden side channels, no fabricated recovery, measured metrics only.
3. Robustness: noise, gain, silence padding, dropouts, resampling, mild speed error.
4. Throughput and duration.

## Security rules
- Parse every untrusted input (WAV header, frame header, container header) with explicit bounds before allocating.
- Hard caps: original file <= 16 KiB, WAV <= 200 MiB, audio <= 600 s, decompressed output == declared size.
- Encryption: AES-256-GCM via Web Crypto, key from Argon2id (hash-wasm). Fresh random salt and nonce per encode.
  Header bytes are GCM additional data. Never log passwords, keys or plaintext. No custom crypto.
- Never persist user files, passwords or decrypted data to localStorage/IndexedDB.
- Sanitize filenames on encode and again on decode.

## Testing rules
- Every codec module has unit tests. Round-trip and parser robustness also have property tests.
- Impairment tests use fixed seeds (`mulberry32`) so results are reproducible.
- Reed-Solomon and Argon2id are cross-checked against independent reference implementations
  (Python `reedsolo` 1.7.0, `argon2-cffi`) via committed fixture vectors.
- Fast suite (`npm run test:fast`) must stay quick enough for hooks. Slow sweeps live in `*.slow.test.ts`.

## Performance boundaries
- Encode a 16 KiB file in < 2 s on a laptop. Decode should run faster than real time.
- The decoder stores per-sample DSP arrays at a stride so memory stays bounded for long recordings.
