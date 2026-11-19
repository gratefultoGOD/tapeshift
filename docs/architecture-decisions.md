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
- **Alternatives:** WebAssembly codec (not needed: decoding runs 180–990× faster than real time in Node, see the
  report); AudioWorklet (useful later for live microphone input, not for file decoding).
- No backend, no accounts, no storage of user data. Static hosting with a strict CSP.

## AD-9 Tooling

- Vite 8, React 19, Tailwind 4, Vitest 5, Playwright with the locally installed Chrome.
- TypeScript pinned to 6.0.x because typescript-eslint 8.73 supports `<6.1` (npm's latest TypeScript is 7.0.2).
- Development ran on Node 26.8.0-alpha; `engines` allows Node ≥ 22.12 (the CI workflow uses Node 22, not yet run).

## Known risks

| Risk | Impact | Mitigation / status |
| --- | --- | --- |
| No real cassette test | Claims could exceed reality | Copy says "designed to be recordable"; listed under limitations |
| Wow and flutter (fast speed variation) | Timing loop may slip on real tape | Steady speed error tested to ±10%; flutter not modelled |
| Dropout ending exactly at a codeword start | Frame lost without preamble re-lock | Outer parity rebuilds it; not specifically tested |
| Lossy re-encoding (MP3/AAC) | Not accepted directly | User must convert to WAV; limitation stated in the UI |
| Node 26 alpha used locally | Tooling differences on LTS | CI workflow on Node 22 prepared, not run yet |
