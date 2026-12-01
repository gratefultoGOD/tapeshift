# Implementation Plan

Verification: `npm run verify` and `npm run test:e2e`.

- [x] 1. Worker protocol and client (`src/worker/*`, `src/app/lib/codecClient.ts`)
  - _Requirements: 2.1, 5.1_
- [x] 2. Shared UI primitives, Dropzone, Cassette illustration, canvas helpers
  - _Requirements: 5.2, 5.3_
- [x] 3. Store to Tape page with exact pre-encode estimates (`estimateEncoding`, tested against real encodes)
  - _Requirements: 1.1-1.5_
- [x] 4. Waveform with frame lanes, spectrogram with axes, Web Audio scope during playback
  - _Requirements: 1.4_
- [x] 5. Recover from Tape page: stages, status banner, file preview, SHA-256 comparison, frame map, bits view, unlock
  - _Requirements: 2.1-2.5_
- [x] 6. Signal Lab: presets from `src/codec/presets.ts`, custom controls, seed, clean vs damaged comparison
  - _Requirements: 3.1-3.3_
- [x] 7. Guided demo with reload step
  - _Requirements: 4.1, 4.2_
- [x] 8. Sample assets: `scripts/make-assets.ts` (PNG), `scripts/make-samples.ts` (WAVs, verified on generation)
  - _Requirements: 2.2_
- [x] 9. Production CSP plugin in `vite.config.ts`
  - _Requirements: 5.1_
- [x] 10. Playwright journeys (6) on the production build, including the 390 px layout
  - _Requirements: 5.4_
- [ ] 11. Mobile layout pass on a real phone and a screen-reader pass (NVDA or VoiceOver)
  - _Requirements: 5.2_
- [ ]* 12. Offline PWA (service worker + manifest)
- [x] 13. Costume Contest redesign: deck materials, piano-key sections, VU and SNR needle meters, phosphor screens,
  stage lamps, J-card verdicts with stamps, frame glyphs, reduced-motion support
  - Done from the owner's brief before this task was written down; checked with screenshots and the e2e suite
  - _Requirements: 6.1-6.6, 5.2, 5.3_
- [x] 14. UI fixes from the robustness-and-honesty-fixes spec (Bugs 1, 2, 5, 6, 8, 9) with 9 Playwright checks in
  `e2e/fixes.spec.ts`
  - _Requirements: 2.3, 2.5, 3.2, 5.2_
