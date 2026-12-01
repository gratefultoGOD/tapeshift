# Implementation Plan

This list was written **after** the implementation. The tasks phase of this spec was interrupted twice (an IDE update,
then a network error) before it produced a file, and the owner asked for the work to be finished quickly, so the fixes
were implemented straight from `design.md`. The list records what was done and how each part was verified. Clause
numbers refer to `bugfix.md`; Property numbers refer to `design.md`.

Gate after each step: `node scripts/hooks/run-check.mjs verify` (typecheck, lint, fast and slow tests, build);
UI steps also ran `npx playwright test`.

- [x] 1. Capture the golden baseline from the unfixed code before any source change
  - `src/codec/__fixtures__/decode-corpus.ts` (67 deterministic recordings), `scripts/capture-decode-baseline.ts`
  - `decode-baseline.json` captured from commit `b7ce9b3`; `preservation.slow.test.ts` compares every later decode
  - _Requirements: 3.1, 3.3, 3.11, 3.12_
- [x] 2. Measure the I3 memory baseline on the unfixed two-parse worker path
  - `scripts/measure-decode-memory.ts` on a 599 s, 48 kHz WAV: peak RSS 716–717 MiB in 3 runs
  - _Requirements: 2.25_
- [x] 3. Profile validation (Bug 7): `isProfileId`, `profileById`, `unknownProfileMessage`; encoder, decoder and CLI
  reject unknown ids, prototype keys, `''` and a missing `--profile` value before any work
  - _Requirements: 2.12, 2.13, 2.14, 3.14; Property 12, 13_
- [x] 4. WAV parser (Bugs 3, 4): cancelling-channel rule and unfinalized RIFF / data sizes, with warnings, within caps
  - Property tests over channel gain and over header size fields in `wav.test.ts`
  - _Requirements: 2.7, 2.8, 2.9, 3.5-3.9_
- [x] 5. Demodulator (Bug 10): half-window rule for the final symbol
  - `demodulator.test.ts`, cut sweep E+0..E+3 (Reliable) and E+0..E+2 (Fast) in `decoder.test.ts`
  - _Requirements: 2.22, 3.12; Property 17, 18_
- [x] 6. Decoder (Bugs 1, 2, 5, I3): `stoppedAt`, "The WAV contains no audio samples.", speed only when measured,
  `decodeRecordingWithAudio`
  - _Requirements: 2.3, 2.6, 2.10, 2.25, 3.10, 3.13, 3.21_
- [x] 7. Worker parses once (I3): `src/worker/view.ts`, decode op uses `decodeRecordingWithAudio`
  - Measured after: 714–732 MiB in 3 runs; no measurable change in peak memory, recorded as such in `docs/verification.md`
  - _Requirements: 2.25, 3.22_
- [x] 8. CLI (Bugs 5, 7): "speed not measured" line, profile checks before reading the input
  - `cli.slow.test.ts`
  - _Requirements: 2.10, 2.14_
- [x] 9. Golden preservation check passes: 67 of 67 decodes match the baseline; the only difference is Bug 5
  - _Requirements: 3.1-3.4, 3.11, 3.12_
- [x] 10. UI logic as pure, tested modules: `axis.ts` (Bug 1), `stages.ts` (Bug 2), `speed.ts` (Bug 5),
  `failures.ts` (Bug 8), `frameStatus.ts` (Bug 9)
  - Property tests: bounded ticks for any duration, identical ticks for real durations, stage states for any status
  - _Requirements: 2.2, 2.4, 2.5, 2.10, 2.18, 2.21, 3.15-3.17; Property 1, 2, 4, 5_
- [x] 11. Pages and components use them: Recover tracker, Store and Lab error paths, Lab run record (Bug 6), player
  errors, hash failure note, frame glyphs
  - _Requirements: 2.1, 2.4-2.5, 2.11, 2.15-2.21, 3.18-3.20_
- [x] 12. Playwright checks for Bugs 1, 2, 5, 6, 8 and 9 (`e2e/fixes.spec.ts`, 9 checks); the 6 existing journeys pass
  - _Requirements: 2.1, 2.4, 2.10, 2.11, 2.15-2.17, 2.21, 3.3_
- [x] 13. Unit tests for the six codec modules without them (I1): `decoder`, `demodulator`, `modulator`, `analysis`,
  `gf256` (field axioms as properties), `bytes`
  - _Requirements: 2.23, 3.24_
- [x] 14. Bring `.kiro/specs/audio-codec/design.md` in line with the code (I2)
  - _Requirements: 2.24, 3.26_
- [x] 15. Update `docs/verification.md`, README and the robustness report with newly measured numbers only
  - _Requirements: 3.25_
