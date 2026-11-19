# Implementation Plan

Milestone A = tasks 1-8 (clean end-to-end round trip). Milestone B = tasks 9-12 (robustness and reporting).
Verification command for every task: `npm run typecheck && npm run test:fast` unless stated otherwise.

- [ ] 1. Project foundation
  - Vite + React + TypeScript + Tailwind scaffold, Vitest projects `fast`/`slow`, ESLint
  - `src/codec/errors.ts`, `bytes.ts`, `crc32.ts` with unit tests (CRC check value 0xCBF43926 for "123456789")
  - _Requirements: 5.1_

- [ ] 2. GF(2^8) and Reed-Solomon
- [ ] 2.1 Implement `gf256.ts` and `reed-solomon.ts` (systematic encode, Berlekamp-Massey, Chien, Forney, erasures)
  - _Requirements: 4.1, 4.2_
- [ ] 2.2 Generate oracle vectors with `reedsolo` 1.7.0 and assert parity + correction agree
  - Command: `python scripts/oracle/rs_vectors.py`
  - _Requirements: 4.6_
- [ ]* 2.3 Property test: random messages, random 2e + f <= nsym corrections
  - **Property 2: Reed-Solomon correction bound**
  - **Validates: Requirements 4.1, 4.2**

- [ ] 3. Whitening, filename sanitization, profiles
  - `whitening.ts` (involution test), `filename.ts`, `profiles.ts` with caps
  - _Requirements: 3.6, 5.5_
- [ ]* 3.1 Property test: filename safety
  - **Property 6: Filename safety**
  - **Validates: Requirement 5.5**

- [ ] 4. Container v1 (no encryption yet)
  - Build/parse with header CRC, deflate when smaller, bounded inflate, SHA-256
  - _Requirements: 1.6, 5.4, 2.6_

- [ ] 5. Frames and outer parity
  - Frame message build/parse with validation, inner RS(182,150), whitening, outer column RS, reassembly
  - _Requirements: 3.2, 3.4, 3.5, 4.3, 4.4, 4.5_
- [ ]* 5.1 Property test: rebuild with up to P missing frames
  - **Property 3: Outer rebuild**
  - **Validates: Requirements 4.3, 4.4**

- [ ] 6. WAV writer and defensive parser
  - PCM 8/16/24/32, float32, EXTENSIBLE, multi-channel, odd chunk padding, truncation warning, caps
  - _Requirements: 1.1, 2.3, 5.1, 5.2, 5.3_
- [ ]* 6.1 Property test: parser totality on random and mutated bytes
  - **Property 4: Parser totality**
  - **Validates: Requirements 5.1, 3.5**

- [ ] 7. FSK modulator and demodulator
  - Phase-continuous modulator; discriminator; Gardner PI timing recovery; sync search; soft bits
  - _Requirements: 1.2, 3.1, 3.3_

- [ ] 8. Encoder/decoder orchestration and the clean round trip (Milestone A gate)
  - `encodeFile`, `decodeRecording`, stats, report; tests: empty, text, random binary, null bytes,
    Unicode filename, malformed WAV, truncated WAV, non-TapeShift audio, both profiles, determinism
  - Node CLI `npm run tapeshift -- encode|decode` and a cross-process round-trip test
  - _Requirements: 1.1-1.5, 2.1, 2.2, 2.5, 2.6_
- [ ]* 8.1 Property test: round trip on random bytes and names
  - **Property 1: Round trip**
  - **Validates: Requirements 1.1, 2.1, 2.2**

- [ ] 9. Deterministic impairment simulator
  - Seeded AWGN by SNR, gain, dropouts, speed, low-pass, hum
  - _Requirements: 7.1, 7.2_

- [ ] 10. Robust decoding
- [ ] 10.1 Leader-based speed estimate and scaled correlators
  - _Requirements: 2.4, 6.2_
- [ ] 10.2 Erasure/GMD frame decoding and predicted-position retry
  - _Requirements: 4.2, 3.3_
- [ ] 10.3 External-editor robustness: resample to 44.1 kHz, float32, 24-bit, stereo, gain, padding, unknown chunks
  - _Requirements: 2.3, 2.4_

- [ ] 11. Measured reporting
  - Per-frame status, sync errors, corrected bytes, raw bit errors, SNR estimate; totals
  - _Requirements: 6.1, 6.2, 6.3_

- [ ] 12. Impairment sweep (slow suite) and verification log (Milestone B gate)
  - Recoverable and beyond-limit cases with seeds; BER and frame recovery table into `docs/verification.md`
  - Command: `npm test`
  - _Requirements: 7.3_
