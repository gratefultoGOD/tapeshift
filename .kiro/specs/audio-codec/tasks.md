# Implementation Plan

Milestone A = tasks 1-8 (clean end-to-end round trip). Milestone B = tasks 9-12 (robustness and reporting).
Verification command for every task: `npm run typecheck && npm run test:fast` unless stated otherwise.
Status reflects what has been run and verified (see docs/verification.md).

- [x] 1. Project foundation
  - Vite + React + TypeScript + Tailwind scaffold, Vitest projects `fast`/`slow`, ESLint
  - `src/codec/errors.ts`, `bytes.ts`, `crc32.ts` with unit tests (CRC check value 0xCBF43926 for "123456789")
  - _Requirements: 5.1_

- [x] 2. GF(2^8) and Reed-Solomon
- [x] 2.1 Implement `gf256.ts` and `reed-solomon.ts` (systematic encode, Berlekamp-Massey, Chien, Forney, erasures)
  - _Requirements: 4.1, 4.2_
- [x] 2.2 Generate oracle vectors with `reedsolo` 1.7.0 and assert parity + correction agree
  - Command: `python scripts/oracle/rs_vectors.py` (120 vectors, 90 decodable, 30 beyond the bound; all outcomes match)
  - _Requirements: 4.6_
- [x] 2.3 Property test: random messages, random 2e + f <= nsym corrections
  - **Property 2: Reed-Solomon correction bound**
  - **Validates: Requirements 4.1, 4.2**

- [x] 3. Whitening, filename sanitization, profiles
  - `whitening.ts` (involution test), `filename.ts`, `profiles.ts` with caps
  - _Requirements: 3.6, 5.5_
- [x] 3.1 Property test: filename safety
  - **Property 6: Filename safety**
  - **Validates: Requirement 5.5**

- [x] 4. Container v1
  - Build/parse with header CRC, deflate when smaller, bounded inflate, SHA-256 (encryption added in the password-protection spec)
  - _Requirements: 1.6, 5.4, 2.6_

- [x] 5. Frames and outer parity
  - Frame message build/parse with validation, inner RS(182,150), whitening, outer column RS, reassembly
  - _Requirements: 3.2, 3.4, 3.5, 4.3, 4.4, 4.5_
- [x] 5.1 Property test: rebuild with up to P missing frames
  - **Property 3: Outer rebuild**
  - **Validates: Requirements 4.3, 4.4**

- [x] 6. WAV writer and defensive parser
  - PCM 8/16/24/32, float32/64, EXTENSIBLE, multi-channel, odd chunk padding, truncation warning, caps
  - _Requirements: 1.1, 2.3, 5.1, 5.2, 5.3_
- [x] 6.1 Property test: parser totality on random and mutated bytes
  - **Property 4: Parser totality**
  - **Validates: Requirements 5.1, 3.5**

- [x] 7. FSK modulator and demodulator
  - Phase-continuous modulator; discriminator; Gardner PI timing recovery; sync search; soft bits
  - _Requirements: 1.2, 3.1, 3.3_

- [x] 8. Encoder/decoder orchestration and the clean round trip (Milestone A gate)
  - `encodeFile`, `decodeRecording`, stats, report; tests: empty, text, random binary, null bytes,
    Unicode filename, malformed WAV, truncated WAV, non-TapeShift audio, both profiles, determinism
  - Node CLI `npm run tapeshift -- encode|decode` and a cross-process round-trip test
  - _Requirements: 1.1-1.5, 2.1, 2.2, 2.5, 2.6_
- [x] 8.1 Round-trip edge-case matrix (`roundtrip.test.ts`) and cross-process CLI test (`cli.slow.test.ts`)
  - _Requirements: 1.1, 2.1, 2.2_

- [x] 9. Deterministic impairment simulator
  - Seeded AWGN by SNR, gain, gain drift, dropouts (stratified), speed, low-pass, hum
  - _Requirements: 7.1, 7.2_

- [x] 10. Robust decoding
- [x] 10.1 Leader-based speed estimate and scaled correlators (+-10% verified)
  - _Requirements: 2.4, 6.2_
- [x] 10.2 Erasure/GMD frame decoding and predicted-position retry
  - _Requirements: 4.2, 3.3_
- [x] 10.3 External-editor robustness: resample to 44.1 kHz, float32, 24-bit, stereo, gain, padding, unknown chunks
  - _Requirements: 2.3, 2.4_

- [x] 11. Measured reporting
  - Per-frame status, sync errors, corrected bytes, raw bit errors, SNR estimate (within 1.5 dB in tests); totals
  - _Requirements: 6.1, 6.2, 6.3_

- [x] 12. Impairment sweep (slow suite) and verification log (Milestone B gate)
  - Recoverable and beyond-limit cases with seeds; BER and frame recovery table in `docs/robustness-report.md`
  - Command: `npm test` and `npm run bench`
  - _Requirements: 7.3_

- [x]* 13. Randomized audio round-trip property test (`roundtrip.slow.test.ts`, fast-check, 30 runs, both profiles)
  - **Property 1: Round trip**
  - **Validates: Requirements 1.1, 2.1, 2.2**
