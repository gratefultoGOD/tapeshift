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
- [x] 10. Playwright journeys (5) on the production build
  - _Requirements: 5.4_
- [ ] 11. Mobile layout pass on a real phone and a screen-reader pass (NVDA or VoiceOver)
  - _Requirements: 5.2_
- [ ]* 12. Offline PWA (service worker + manifest)
