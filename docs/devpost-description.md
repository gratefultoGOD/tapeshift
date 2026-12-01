# TapeShift — Devpost submission draft

**Category:** Resurrection · **Bonus:** Best Student Project (Resurrection)
**Tagline:** A haunted 1970s data recorder that turns files into sound and raises them back, byte for byte.

**Links:**
- Live app: https://gratefultogod.github.io/tapeshift/
- GitHub: https://github.com/gratefultoGOD/tapeshift
- Video: `<YOUTUBE URL>` (owner adds it after uploading)

The headings below follow Devpost's project-story template, so each section can be pasted as it is.

## Inspiration

In 1975 a BYTE magazine symposium in Kansas City agreed on a way to store microcomputer data on cheap audio
cassettes: a low tone for 0, a high tone for 1. For years, home computers loaded their games and programs by
"playing" them. The technique died with the floppy disk, but the idea is still remarkable: data that you can hear,
copy with any audio recorder, and inspect with nothing more than a spectrogram.

TapeShift brings that technique back with the parts the 1970s formats lacked: error correction, integrity checks,
encryption and a decoder that tells you exactly what it heard. For Kiroween it comes back looking like the machine it
resurrects: the data recorder you find in a dark room at midnight, still humming, with every needle and lamp alive.

## What it does

- **Store to Tape (REC):** turns any file of up to 16 KiB into a 48 kHz mono WAV of frequency-shift-keyed tones. You
  can play it, watch its frames on a waveform and spectrogram, and download it.
- **Recover from Tape (PLAY):** reads the WAV in any browser session, with no other data, and returns the exact
  original file with its name. SHA-256 proves it. Damaged recordings are repaired with Reed-Solomon codes and parity
  frames. When repair is impossible, it says so and offers no file.
- **Signal Lab (TEST):** damages a recording reproducibly (noise, dropouts, speed error, tape high-frequency loss,
  hum, fading) and compares clean and damaged decodes frame by frame, including cases built to fail.
- **Password protection:** Argon2id and AES-256-GCM. The filename is encrypted too.
- **See the bits:** the real samples around a sync word, with the bit decided for each symbol.
- **60-second guided demo:** includes a real page reload, so you can see the audio is the only carrier.

## Why it is a Resurrection

- **The dead technology:** cassette data storage, from the 1975 Kansas City Standard and 1200-baud CUTS. Home
  computers used it before floppy disks.
- **Brought back with today's tools:** Reed-Solomon error correction, CRC and SHA-256 integrity checks, AES-GCM
  encryption, speed correction from the leader tone, and a decoder that shows exactly what it heard.
- **Useful now:** an offline, inspectable way to carry small files through any channel that carries sound, and a
  hands-on lab for modulation, timing recovery and error correction.
- **It looks the part:** the interface is the resurrected machine itself, and each spooky element shows something
  real. The next section lists them.

## Design: every spooky part is an instrument

The interface is an original, hand-built skeuomorphic deck: black moulded plastic with rivets, piano-key transport
buttons, a backlit needle meter, green phosphor screens with scanlines, the cassette's paper J-card, embossed label
tape and rubber-stamp ink. Nothing in it is decoration only:

| Spooky element | What it tells you |
| --- | --- |
| Backlit VU needle | The real output level while the recording plays, read from a Web Audio analyser (0 VU = a full TapeShift recording) |
| Green phosphor screens | The waveform, spectrogram and live oscilloscope, all drawn from the real samples |
| Transport lamps on the decode stages | Where the decoder is and where it stopped: green when a stage finished, red where it failed, a blinking amber lamp while working, a lock while it waits for the password |
| Ghosts and graves in the frame map | Healthy frames get a tick, frames repaired by Reed-Solomon get stitches, frames rebuilt from parity rise as ghosts, lost frames are graves. Each status has its own shape, so colour is never the only cue |
| Rubber stamp on the J-card | "VERIFIED" is stamped only after the recovered bytes match their SHA-256; "UNVERIFIED" when no file can be offered |
| SNR needle with a LIMIT mark | The decoder's SNR estimate (labelled as an estimate) next to the lowest SNR at which every simulated white-noise trial still recovered (measured) |
| Cassette reels | They turn while audio plays or a decode runs, and the tape pack moves from the left hub to the right as playback advances |

The design keeps the app usable: keyboard navigation (arrow keys across the piano keys), visible focus, text
alternatives for every meter and lamp, `prefers-reduced-motion` support, and a layout checked at 390 px. All artwork is
SVG and CSS drawn for this project; there are no web fonts, images from elsewhere or third-party requests.

## Who it is for

- Retro-computing fans and makers who want to understand, or eventually use, cassette data storage.
- Students learning modulation, timing recovery, error-correcting codes and data integrity. Every stage is visible
  and every metric is measured.
- Developers exploring data over audio: offline transfer through any channel that carries sound.

## How we built it

- **Codec: about 2,800 lines of TypeScript with about 1,800 lines of tests, runtime-agnostic.**
  - Container with SHA-256, optional deflate and AES-GCM.
  - 128-byte frames with CRC-32, RS(182,150) inner code and column-wise Reed-Solomon parity frames.
  - LFSR whitening and the CCSDS sync word.
  - Phase-continuous 2-FSK: Reliable is 1200 baud at 1200/2400 Hz, Fast is 2400 baud at 2400/4800 Hz.
- **Decoder.**
  - Level-independent tone discriminator and leader-tone speed measurement.
  - Gardner timing recovery and sync search.
  - Reed-Solomon errors-and-erasures decoding using soft reliability, plus parity rebuild.
  - Nothing is accepted without CRC and SHA-256.
- **Web app: about 3,300 lines.** React 19, Vite 8 and Tailwind 4. The codec runs in a Web Worker. Canvas waveform and
  STFT spectrogram, SVG meters and cassette, a Web Audio analyser for the needle and scope. Strict
  Content-Security-Policy; no backend.
- **Verification.**
  - 324 fast and 34 slow Vitest tests, with 16 fast-check property checks.
  - 16 Playwright checks in Chrome (6 journeys, 9 checks for fixed bugs, 1 for the slide switch).
  - Reed-Solomon checked against Python `reedsolo` vectors and Argon2id against `argon2-cffi` vectors.
  - A seeded benchmark whose measured bit error rate follows non-coherent FSK theory.
  - A golden baseline of 67 decodes that proves bug fixes changed nothing else.
- **Kiro.** Requirements-first specs with correctness properties mapped to tests, a bugfix spec for ten defects,
  steering that turns honesty rules into tests, command hooks, and two clean-context reviewer agents whose findings
  became seven fixes. Details: `docs/kiro-development-story.md`.

## Measured results

- In simulated white noise, the Reliable profile recovered every trial down to −3 dB SNR and Fast down to 0 dB SNR.
- ±10% steady speed error is measured and corrected.
- Up to three (Reliable) or two (Fast) 400 ms dropouts were rebuilt from parity in every trial.
- A 16 KiB recording decoded 548× (Reliable) and 467× (Fast) faster than real time in Node (one run, 2026-12-01).

Full tables: `docs/robustness-report.md`.

## Challenges we ran into

- Making the decoder work on files that went through other software (resampled to 44.1 or 22.05 kHz, float, stereo,
  extra chunks, padding, clipping). Sample alignment can't be assumed.
- Keeping metrics honest: SNR is labelled an estimate and checked against the simulator within 1.5 dB; every Signal
  Lab preset outcome is asserted by tests; speed is shown only when the leader tone was actually measured.
- Security of untrusted input: a review found that a crafted header could force an expensive key derivation before
  authentication. It is now bounded.
- A bug hunt found ten defects that the passing test suite had missed. For example, a WAV with no samples froze the
  page, because an axis loop stepped by zero; the stage tracker ticked stages that had failed; and stereo with one
  inverted channel was decoded as silence. Each was reproduced first, then fixed with a test.

## Accomplishments that we're proud of

- A complete round trip from bytes to sound and back that survives a reload, a different browser or a separate process.
- Real FEC, cross-checked against independent implementations, rather than a demo that only looks like it works.
- A haunting interface in which nothing spooky is fake: every needle, lamp, ghost and stamp is driven by a measurement
  or a check.

## What we learned

- Timing recovery is the hard part of a modem. Most real defects were in what happens across silence and dropouts.
- A clean-context reviewer finds things the author's context hides.
- Spooky design works best as an instrument panel. Real readings make a darker room feel alive; decoration would only
  hide the data.

## Limitations (stated in the app)

- **Not yet tested with a real cassette deck.** It is designed to be recordable, but all results come from WAV files
  and a simulated channel.
- 16 KiB per file; about 500–1,400 bit/s of file data.
- Wow and flutter are not modelled. No microphone input yet. Lossy audio formats must be converted to WAV.
- The format is new, so vintage machines cannot load it. Tested in Chrome only.

## What's next for TapeShift

- Validate with real cassette decks and publish the measured results.
- Microphone and line-in decoding with an AudioWorklet.
- A wow and flutter model and a tracking timing loop.
- An offline PWA.
- Optional compatibility modes that read genuine Kansas City Standard tapes.

## Original contribution and pre-existing work

All code, the sample text, the pixel-art PNG, the cassette illustration and the interface artwork were created during
the submission period for this project. Third-party open-source libraries used:

- React (MIT).
- fflate (MIT), for deflate.
- hash-wasm (MIT), for Argon2id.
- Build and test tools: Vite, Tailwind, TypeScript, Vitest, fast-check, Playwright, ESLint, tsx.
- Python `reedsolo` and `argon2-cffi`, used only to generate test vectors.

The 2-FSK tones and the 1200-baud rate follow the historical Kansas City Standard / CUTS; the framing, coding and
container are new.

## Built with

TypeScript · React · Vite · Tailwind CSS · Canvas 2D · SVG · Web Workers · Web Audio API · Web Crypto (AES-GCM) ·
WebAssembly (Argon2id via hash-wasm) · fflate · Vitest · fast-check · Playwright · Kiro

## Gallery images to upload

3:2 images made for the Devpost gallery are in `docs/screenshots/devpost/`. The full-page screenshots in
`docs/screenshots/` are for the README and the docs.

## Best Student Project: what the owner enters on Devpost

The rules ask for each student's LinkedIn profile, student email, year and degree, and school name. These are entered
**only in the Devpost form**, never in this repository. The organizers may ask for proof of enrollment.
