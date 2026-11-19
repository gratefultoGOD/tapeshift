# TapeShift — Devpost submission draft

**Category:** Resurrection · **Bonus category:** Best Student Project (Resurrection)
**Tagline:** Store a file as sound. Get every byte back.

**Links (owner fills in):**
- Live app: `<DEPLOYMENT URL>`
- GitHub: `<PUBLIC REPO URL>`
- Video: `<YOUTUBE URL>`

## Inspiration

In 1975 a BYTE magazine symposium in Kansas City agreed on a way to store microcomputer data on cheap audio
cassettes: a low tone for 0, a high tone for 1. For years, home computers loaded their games and programs by
"playing" them. The technique died with the floppy disk, but the idea is still remarkable: data that you can hear,
copy with any audio recorder, and inspect with nothing more than a spectrogram.

TapeShift brings that technique back with the parts the 1970s formats lacked: error correction, integrity checks,
encryption and a decoder that tells you exactly what it heard.

## What it does

- **Store to Tape:** turns any file of up to 16 KiB into a 48 kHz mono WAV of frequency-shift-keyed tones. You can
  play it, see its frames on a waveform and spectrogram, and download it.
- **Recover from Tape:** reads the WAV in any browser session, with no other data, and returns the exact original
  file with its name. SHA-256 proves it. Damaged recordings are repaired with Reed-Solomon codes and parity frames.
  When repair is impossible, it says so and offers no file.
- **Signal Lab:** damages a recording reproducibly (noise, dropouts, speed error, tape high-frequency loss, hum,
  fading) and compares clean and damaged decodes frame by frame, including cases built to fail.
- **Password protection:** Argon2id and AES-256-GCM. The filename is encrypted too.
- **See the bits:** the real samples around a sync word, with the bit decided for each symbol.
- **60-second guided demo:** includes a real page reload, so you can see the audio is the only carrier.

## Who it is for

- Retro-computing fans and makers who want to understand, or eventually use, cassette data storage.
- Students learning modulation, timing recovery, error-correcting codes and data integrity. Every stage is visible
  and every metric is measured.
- Developers exploring data over audio: offline transfer through any channel that carries sound.

## How we built it

- **Codec in TypeScript, about 2,700 lines plus 1,100 lines of tests, runtime-agnostic.**
  - Container with SHA-256, optional deflate and AES-GCM.
  - 128-byte frames with CRC-32, RS(182,150) inner code and column-wise Reed-Solomon parity frames.
  - LFSR whitening and the CCSDS sync word.
  - Phase-continuous 2-FSK: Reliable is 1200 baud at 1200/2400 Hz, Fast is 2400 baud at 2400/4800 Hz.
- **Decoder.**
  - Level-independent tone discriminator and leader-tone speed measurement.
  - Gardner timing recovery and sync search.
  - Reed-Solomon errors-and-erasures decoding using soft reliability, plus parity rebuild.
  - Nothing is accepted without CRC and SHA-256.
- **Web app.** React 19, Vite 8 and Tailwind 4. The codec runs in a Web Worker. Canvas waveform and STFT spectrogram,
  and a Web Audio oscilloscope while playing. Strict Content-Security-Policy; no backend.
- **Verification.**
  - 238 fast and 28 slow Vitest tests, including fast-check properties.
  - 6 Playwright journeys in Chrome.
  - Reed-Solomon checked against Python `reedsolo` vectors and Argon2id against `argon2-cffi` vectors.
  - A seeded benchmark whose measured bit error rate follows non-coherent FSK theory.
- **Kiro.** Requirements-first specs with correctness properties mapped to tests. Steering that turns honesty rules
  into tests. Command hooks for typecheck and tests. Two clean-context reviewer agents whose findings became seven
  fixes. Details: `docs/kiro-development-story.md`.

## Measured results

- In simulated white noise, the Reliable profile recovered every trial down to −3 dB SNR and Fast down to 0 dB SNR.
- ±10% steady speed error is measured and corrected.
- Two to three 400 ms dropouts are rebuilt from parity.
- Decoding runs hundreds of times faster than real time.

Full tables: `docs/robustness-report.md`.

## Challenges

- Making the decoder work on files that went through other software (resampled to 44.1 or 22.05 kHz, float, stereo,
  extra chunks, padding, clipping). Sample alignment can't be assumed.
- Keeping metrics honest: SNR is labelled an estimate and checked against the simulator within 1.5 dB; every Signal
  Lab preset outcome is asserted by tests.
- Security of untrusted input: the review found that a crafted header could force an expensive key derivation before
  authentication. It is now bounded.

## Accomplishments

- A complete round trip from bytes to sound and back that survives a reload, a different browser or a separate process.
- Real FEC, cross-checked against independent implementations, rather than a demo that only looks like it works.

## What we learned

- Timing recovery is the hard part of a modem. Most real defects were in what happens across silence and dropouts.
- A clean-context reviewer finds things the author's context hides.

## Limitations (stated in the app)

- **Not yet tested with a real cassette deck.** It is designed to be recordable, but all results come from WAV files
  and a simulated channel.
- 16 KiB per file; about 500–1,400 bit/s of file data.
- Wow and flutter are not modelled. No microphone input yet. Lossy audio formats must be converted to WAV.
- The format is new, so vintage machines cannot load it. Tested in Chrome only.

## What's next

- Validate with real cassette decks and publish the measured results.
- Microphone and line-in decoding with an AudioWorklet.
- A wow and flutter model and a tracking timing loop.
- An offline PWA.
- Optional compatibility modes that read genuine Kansas City Standard tapes.

## Original contribution and pre-existing work

All code, the sample text, the pixel-art PNG and the cassette illustration were created during the submission period
for this project. Third-party open-source libraries used:

- React (MIT).
- fflate (MIT), for deflate.
- hash-wasm (MIT), for Argon2id.
- Build and test tools: Vite, Tailwind, TypeScript, Vitest, fast-check, Playwright, ESLint, tsx.
- Python `reedsolo` and `argon2-cffi`, used only to generate test vectors.

The 2-FSK tones and the 1200-baud rate follow the historical Kansas City Standard / CUTS; the framing, coding and
container are new.

## Built with

TypeScript · React · Vite · Tailwind CSS · Web Workers · Web Audio API · Web Crypto (AES-GCM) · WebAssembly
(Argon2id via hash-wasm) · fflate · Vitest · fast-check · Playwright · Kiro

## Screenshots to upload

1. `docs/screenshots/01-home.png` (home)
2. `docs/screenshots/02-store-result.png` (recording with frame lanes and spectrogram)
3. `docs/screenshots/03-recover-result.png` (verified recovery with SHA-256 comparison and bit view)
4. `docs/screenshots/04-lab-dropouts.png` (dropouts rebuilt from parity)
5. `docs/screenshots/05-lab-failure.png` (honest failure beyond the limit)
6. `docs/screenshots/06-password-unlocked.png` (encrypted image unlocked)
7. `docs/screenshots/07-mobile-store.png` (mobile layout)

## Best Student Project: what the owner enters on Devpost

The rules ask for each student's LinkedIn profile, student email, year and degree, and school name. These are entered
**only in the Devpost form**, never in this repository. The organizers may ask for proof of enrollment.
