# Architecture decisions

Each entry lists the decision, the alternatives considered, and the evidence. Format details live in
`.kiro/specs/audio-codec/design.md`.

## AD-1 Modulation: phase-continuous binary FSK

- **Chosen:** 2-FSK, one bit per symbol, tone spacing = baud rate (orthogonal for a non-coherent detector).
  Reliable = 1200 Bd at 1200/2400 Hz (the tones and rate of 1200-baud CUTS). Fast = 2400 Bd at 2400/4800 Hz.
- **Alternatives:** 4-FSK (2 bits/symbol, needs a wider band and more SNR per symbol); DPSK/QPSK (more efficient,
  but tape phase jitter and wow make phase hard to track); OFDM (high throughput, but complex, fragile to speed error,
  and loses the visible, audible "this is a cassette tape" story).
- **Why:** it is the technology being resurrected, it is easy to see in a spectrogram, and it tolerates gain change,
  phase jitter and speed error with a simple detector.
- **Evidence:** `docs/robustness-report.md`. Measured raw bit error rate tracks the textbook non-coherent FSK curve
  (e.g. Reliable at −2 dB SNR: measured 1.0e-3, theory 9.1e-4).

## AD-2 Sample rate and output format: 48 kHz, 16-bit, mono PCM

- **Alternatives:** 44.1 kHz (1200 Bd would give 36.75 samples per symbol; fine for the decoder, but integer
  samples per symbol simplify the modulator and the bit view), 8-bit (smaller, noisier), stereo (no benefit).
- **Why:** integer samples per symbol (40 and 20), universal playback support. The decoder accepts 8–192 kHz,
  8/16/24/32-bit integer and 32/64-bit float, any channel count, and is tested after resampling to 44.1 and 22.05 kHz.

## AD-3 Error correction: two-level Reed-Solomon

- **Inner:** RS(182,150) over GF(2^8) per frame: 16 byte errors or 32 erasures. Byte reliabilities from the
  discriminator drive erasure decoding (GMD-style retries).
- **Outer:** column-wise RS across frames, P = max(2, ⌈D/8⌉) parity frames: any P missing frames are rebuilt.
- **Alternatives:** convolutional/Viterbi (better at random bit errors, no help with long dropouts on its own);
  LDPC (best performance, much harder to verify); repetition (wasteful).
- **Verification:** 120 vectors from the independent Python `reedsolo` 1.7.0 (including 30 beyond the
  correction bound), plus fast-check property tests.

## AD-4 Framing and synchronization

- 1 s leader tone (speed reference), per-frame 48-bit alternating preamble and the CCSDS 32-bit sync word
  `0x1ACFFC1D`, matched with up to 4 bit errors over 48 bits.
- Every frame is self-describing (index, counts, container length, stream id) and protected by CRC-32 *after* RS,
  so a frame is trusted only when both checks pass.
- Whitening with a 16-bit LFSR keeps transitions frequent for the timing loop.
- A missing sync word is handled by trying the position predicted from the nearest good frames.

## AD-5 Demodulator

- Sliding one-symbol complex correlators at both tones; the discriminator `(a1² − a0²)/(a1² + a0²)` is independent
  of level, which is how −20 dB gain and level drift pass without an AGC.
- Speed: the phase slope of the mark correlator over the leader measures playback speed (±10% verified).
- Timing: Gardner detector with a PI loop, zero-crossing acquisition, and a freeze while the level is low.
- Per-sample arrays are stored at a stride (1/20 of a symbol) so memory stays bounded for long recordings.

## AD-6 Container, compression and integrity

- Versioned container (`TAPE` v1) with header CRC-32, deflate only when it shrinks the data (fflate), SHA-256 of
  the original bytes. A file is only shown as recovered when SHA-256 matches.
- Decompression writes into a buffer of exactly the declared size + 1 byte, so a decompression bomb cannot allocate.

## AD-7 Encryption

- Argon2id (hash-wasm) → AES-256-GCM (Web Crypto), header as additional data, metadata inside the ciphertext.
  See `.kiro/specs/password-protection/design.md` for the alternatives table.
- Cross-checked against `argon2-cffi` (libargon2) vectors.

## AD-8 Runtime architecture

- Pure TypeScript codec usable in browser, worker and Node; React UI calls it through one module Web Worker.
- **Alternatives:** WebAssembly codec (not needed: decoding runs about 180–550× faster than real time in Node, see the
  report); AudioWorklet (useful later for live microphone input, not for file decoding).
- No backend, no accounts, no storage of user data. Static hosting with a strict CSP.

## AD-9 Tooling

- Vite 8, React 19, Tailwind 4, Vitest 5, Playwright with the locally installed Chrome.
- TypeScript pinned to 6.0.x because typescript-eslint 8.73 supports `<6.1` (npm's latest TypeScript is 7.0.2).
- Development ran on Node 26.8.0-alpha; `engines` allows Node ≥ 22.12. The CI workflow runs on Node 22 and passed on
  its first run (2026-12-01).

## AD-10 Interface: a costume in which every spooky part is an instrument

- **Chosen:** the app is dressed as the machine it resurrects, a 1970s data cassette recorder found at midnight. Deck plastic,
  piano-key section keys, a backlit VU meter, green phosphor screens, the cassette's paper J-card, embossed labels and
  rubber stamps, all drawn in SVG and CSS for this project. Each spooky element shows a measurement or a check: the VU
  needle is the real output level, stage lamps come from the report's stop point, ghosts mark frames rebuilt from
  parity, and the "VERIFIED" stamp appears only after SHA-256 matches.
- **Alternatives:** the first design, a generic dark dashboard (clear but forgettable); horror decoration such as
  blood or jump scares (it would hide the data and hurt accessibility); a retro terminal or pixel style (it fits
  computers, not cassettes); photographic textures and web fonts (they need outside assets and network requests,
  which the CSP `connect-src 'self'` rules out).
- **Why:** Kiroween asks for something wicked, and the product rules ask for honest, measured metrics. An instrument
  panel satisfies both, and for a Resurrection entry the resurrected machine is the most fitting look. The design was
  first aimed at Costume Contest; the entry stays in Resurrection (one category per submission).
- **Evidence:** 15 Playwright checks pass on the redesign, including the 390 px layout, zero console errors and one
  glyph per frame status; motion stops under `prefers-reduced-motion`; screenshots in `docs/screenshots/`.

## Known risks

| Risk | Impact | Mitigation / status |
| --- | --- | --- |
| No real cassette test | Claims could exceed reality | Copy says "designed to be recordable"; listed under limitations |
| Wow and flutter (fast speed variation) | Timing loop may slip on real tape | Steady speed error tested to ±10%; flutter not modelled |
| Dropout ending exactly at a codeword start | Frame lost without preamble re-lock | Outer parity rebuilds it. A scratch sweep of 640 dropout placements (3–400 ms, clean and 12 dB SNR, both profiles) lost no frame beyond the ones each dropout touched; the sweep is not in the committed suite |
| Audio cut right after the last frame | Last frame lost (found as Bug 10) | Half-window rule for the final symbol; tested for cuts E+0 to E+3 in `decoder.test.ts` |
| Frame-status lane above the decode waveform | Colour only | The frame map under it carries one glyph per status; the lane itself was left out of the bugfix scope |
| Lossy re-encoding (MP3/AAC) | Not accepted directly | User must convert to WAV; limitation stated in the UI |
| Node 26 alpha used locally | Tooling differences on LTS | CI on Node 22 (Ubuntu) passed on the first push; the golden baseline test compares floats within a tolerance so engine differences cannot break it |
