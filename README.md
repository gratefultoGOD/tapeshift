# TapeShift

**Store a file as sound. Get every byte back.**

TapeShift brings back the way 1970s and 1980s home computers saved programs: as audio tones on ordinary cassette
tapes. It turns a small modern file into a WAV recording of frequency-shift-keyed tones, protects it with
Reed-Solomon error correction, and later recovers the exact file from the audio samples alone. A SHA-256 check proves
that every byte survived.

Everything runs in the browser. Nothing is uploaded, and there are no accounts or analytics.

> Built for **Kiroween 2026**, category **Resurrection**, with Kiro. The `.kiro/` folder holds the specs, steering,
> hooks and agent definitions used to build it; see [docs/kiro-development-story.md](docs/kiro-development-story.md).

**Live demo:** https://gratefultogod.github.io/tapeshift/ · **Source:** https://github.com/gratefultoGOD/tapeshift

![Store to Tape](docs/screenshots/02-store-result.png)

## What you can do

- **Store to Tape:** drop a file of up to 16 KiB and get a playable 48 kHz mono WAV. You see the real waveform with
  leader, data and parity frames marked, a spectrogram with both tones labelled, and measured statistics: duration,
  symbol rate, file data rate, overhead and size. Optional password protection uses Argon2id and AES-256-GCM.
- **Recover from Tape:** drop the WAV (also after editing, resampling or re-exporting it) in a fresh tab or another
  browser. The decoder finds the frames, corrects errors, rebuilds missing frames from parity, verifies SHA-256 and
  gives the file back with its original name. If it cannot verify the result, it says so and offers no file.
- **Signal Lab:** damage a recording with seeded noise, gain drift, dropouts, speed error, high-frequency loss and hum,
  then compare clean and damaged decodes frame by frame, including cases that are meant to fail.
- **See the bits:** the real samples around a sync word, with the bit the decoder chose for every symbol.
- **60-second demo:** a guided path that includes a real page reload to prove the audio is the only carrier.
- **The look:** the app is dressed as a 1970s data cassette recorder found at midnight, and every spooky part is an
  instrument. The VU needle is the real output level, the green phosphor screens draw the real samples, transport
  lamps show where the decoder stopped, frames rebuilt from parity rise as ghosts and lost frames become graves, and
  "Verified" is stamped on the J-card only after the SHA-256 matches. All fonts are local; nothing is fetched.

## Quick start

Requirements: Node.js 22.12 or newer.

```bash
npm install
npm run dev          # http://localhost:5173 (generates the sample WAVs first)
```

Other commands:

| Command | What it does |
| --- | --- |
| `npm run verify` | Typecheck, lint, all unit/property/signal tests, production build |
| `npm run test:fast` | Fast suite (~3 s), used by the Kiro hooks |
| `npm run test:e2e` | Production build + Playwright checks in the installed Chrome |
| `npm run build` / `npm run preview` | Static build in `dist/` / serve it locally |
| `npm run bench` | Robustness sweep and timings → `docs/robustness-report.md` |
| `npm run tapeshift -- encode <file> <out.wav> [--profile fast]` | Encode from the command line |
| `npm run tapeshift -- decode <in.wav> <out-dir>` | Decode in a separate process |

For password-protected CLI use, put the password in an environment variable and pass `--password-env NAME`.

## How it works

```
file ─▶ container (name, type, SHA-256, deflate?, AES-GCM?) ─▶ 128-byte chunks + parity chunks
     ─▶ frames (header, CRC-32) ─▶ Reed-Solomon (182,150) ─▶ whitening ─▶ preamble + sync word
     ─▶ phase-continuous 2-FSK ─▶ 48 kHz 16-bit mono WAV
```

| | Reliable | Fast |
| --- | --- | --- |
| Symbol rate | 1200 baud | 2400 baud |
| Tones (0 / 1) | 1200 / 2400 Hz | 2400 / 4800 Hz |
| 16 KiB random file | 188.6 s of audio | 95.1 s of audio |

Decoding uses only the PCM samples: high-pass filter, sliding tone correlators, playback speed from the leader tone,
Gardner symbol timing, sync-word search, Reed-Solomon errors-and-erasures decoding, CRC-32, outer parity rebuild,
optional decryption, bounded decompression and the SHA-256 check. The WAV contains only `fmt ` and `data` chunks.

Details: [format and DSP design](.kiro/specs/audio-codec/design.md) ·
[architecture decisions](docs/architecture-decisions.md).

## Measured results

From [docs/robustness-report.md](docs/robustness-report.md) and [docs/verification.md](docs/verification.md):

- 324 fast + 34 slow Vitest tests and 16 Playwright checks pass (6 journeys, 9 checks for the fixed bugs, 1 for the
  slide switch).
- Reed-Solomon outcomes match the Python `reedsolo` 1.7.0 reference on 120 vectors; Argon2id matches `argon2-cffi`.
- In white noise, the Reliable profile recovered every trial down to −3 dB SNR and the Fast profile down to 0 dB SNR.
  The measured bit error rate follows non-coherent FSK theory.
- Steady speed errors of ±10% are measured from the leader and corrected. Up to 3 (Reliable) or 2 (Fast) 400 ms
  dropouts were recovered in every trial.
- A 16 KiB recording decoded 548× (Reliable) and 467× (Fast) faster than real time in Node (one run).
- A golden baseline of 67 decodes, captured before the latest bug fixes, still matches after them.

## Limitations

- **Not yet tested with a real cassette deck.** TapeShift is designed to be recordable to cassette, but all results
  come from WAV files and a simulated channel.
- Small files only (16 KiB). Audio is slow: roughly 500–1,400 bit/s of file data.
- Wow and flutter (fast speed wobble) are not modelled; steady speed error is.
- No microphone or line-in decoding yet. Lossy formats such as MP3 must be converted to WAV first.
- The recording format is new; vintage computers cannot load TapeShift recordings.
- Tested in Chrome. Firefox and Safari have not been tested.

## Privacy and security

- Files, recordings and passwords stay on your device; the production build sets `connect-src 'self'`.
- Nothing is written to browser storage except the name of the current demo step during the demo's reload.
- Untrusted WAV and container data is parsed with explicit bounds. Decompression is limited to the declared size.
- Encryption: Argon2id (64 MiB, 3 passes) → AES-256-GCM with a fresh salt and nonce per recording; the header is
  authenticated and the filename is encrypted. A lost password cannot be recovered.

## Project layout

```
src/codec/     pure TypeScript codec (no DOM besides Web Crypto) + tests
src/worker/    Web Worker wrapper
src/app/       React UI
scripts/       CLI, sample/asset generators, benchmark, Python oracle vector generators, hook runner
e2e/           Playwright journeys and checks for fixed bugs
docs/          decisions, verification, robustness report, submission material
.kiro/         specs, steering, hooks, custom agents
```

## Third-party software

Runtime: [React](https://react.dev) (MIT), [fflate](https://github.com/101arrowz/fflate) (MIT, deflate),
[hash-wasm](https://github.com/Daninet/hash-wasm) (MIT, Argon2id). Build and test: Vite, Tailwind CSS, TypeScript,
Vitest, fast-check, Playwright, ESLint, tsx (MIT or Apache-2.0). Test oracles (not shipped): Python `reedsolo`
(public domain) and `argon2-cffi` (MIT). All demo assets were created for this project.

## License

[MIT](LICENSE)
