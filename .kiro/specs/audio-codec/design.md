# Design Document: audio-codec

## Overview

The codec is layered so that each layer can be tested on its own and replaced later
(for example a microphone front end in place of the WAV parser).

```mermaid
flowchart LR
  F[File bytes + name + MIME] --> C[Container v1<br/>meta, deflate?, AES-GCM?, SHA-256]
  C --> S[Split into 128-byte chunks]
  S --> O[Outer RS parity frames<br/>column-wise, P = max 2, ceil D/8]
  O --> M[Frame message 150 B<br/>header + chunk + CRC-32]
  M --> R[Inner RS 182,150<br/>32 parity bytes]
  R --> W[Whitening LFSR]
  W --> B[Bits + preamble + sync]
  B --> K[Phase-continuous 2-FSK]
  K --> V[WAV 48 kHz 16-bit mono]
```

Decoding runs the same chain in reverse, starting from PCM samples only:
WAV parse -> mono float -> high-pass -> tone discriminator -> leader/speed estimate -> Gardner timing recovery
-> soft bits -> sync search -> de-whiten -> inner RS (errors + erasures) -> CRC-32 -> header checks
-> outer RS erasure rebuild -> container -> decrypt? -> inflate? -> SHA-256 compare.

## Architecture

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `errors.ts` | `TapeShiftError(code, message)` and the error-code union | - |
| `bytes.ts` | Bounded big-endian `ByteReader`/`ByteWriter` | errors |
| `crc32.ts` | CRC-32/IEEE (reflected 0xEDB88320) | - |
| `gf256.ts` | log/antilog tables for GF(2^8), poly 0x11d | - |
| `reed-solomon.ts` | `rsEncode(msg, nsym)`, `rsDecode(cw, nsym, erasures)` (Berlekamp-Massey, Chien, Forney) | gf256 |
| `whitening.ts` | XOR with 16-bit Galois LFSR (taps 0xB400, seed 0xACE1), reset per frame | - |
| `filename.ts` | Filename/MIME sanitization | - |
| `profiles.ts` | Profiles, layout constants, resource caps | - |
| `container.ts` | Build/parse container, compression, SHA-256 | bytes, crc32, crypto, fflate |
| `frames.ts` | Frame message build/parse, inner RS, outer parity, reassembly | reed-solomon, crc32, bytes |
| `modulator.ts` | Bits -> Float32 samples | profiles |
| `demodulator.ts` | Samples -> soft symbols with sample positions | profiles |
| `wav.ts` | `writeWav16`, `parseWav` | errors, profiles |
| `encoder.ts`, `decoder.ts` | Orchestration + statistics/report | all above |
| `impairments.ts` | Seeded damage simulator | prng |
| `crypto.ts` | Argon2id key derivation (hash-wasm), AES-256-GCM (Web Crypto), KDF bounds | errors |
| `analysis.ts` | Waveform peaks, FFT, spectrogram for the views | - |
| `presets.ts` | Signal Lab presets with their tested outcomes | impairments, profiles |
| `prng.ts` | `mulberry32`, Gaussian samples, seeded bytes (tests and simulator only) | - |

The codec has no React or DOM dependency besides `globalThis.crypto` (Web Crypto, also in Node).
The web app calls it through a module Web Worker so the UI stays responsive.

## On-air format (v1)

### Profiles

| Profile | Baud | Space (bit 0) | Mark (bit 1) | Samples/symbol @48 kHz | Notes |
| --- | --- | --- | --- | --- | --- |
| `reliable` (id 1) | 1200 | 1200 Hz | 2400 Hz | 40 | Same tones and rate as 1200-baud CUTS |
| `fast` (id 2) | 2400 | 2400 Hz | 4800 Hz | 20 | 3 dB less energy per bit |

Tone spacing equals the baud rate, so both tones are orthogonal over one symbol for a non-coherent detector.
Output amplitude is 0.7 full scale (-3.1 dBFS) to leave headroom for gain changes. Phase is continuous across
symbols (no clicks, narrow spectrum).

### Timeline

```
| 0.25 s silence | 1.0 s leader (mark tone, 5 ms fade-in) |
| frame 0 | frame 1 | ... | frame D-1 | parity 0 | ... | parity P-1 |
| 16 alternating bits | 0.2 s mark tone, 5 ms fade-out | 0.25 s silence |

frame = 48-bit preamble 0101...01 | 32-bit sync 0x1ACFFC1D | 182 whitened bytes (1456 bits)  = 1536 bits
```

Bits are sent MSB first. The sync word is the CCSDS attached sync marker, chosen for its low autocorrelation sidelobes.
The decoder searches for the last 16 preamble bits + sync (48 bits) and accepts up to 4 bit errors; the false-alarm
probability per bit position on random data is about 7.6e-10.

### Frame message (150 bytes, big-endian)

| Offset | Size | Field | Validation |
| --- | --- | --- | --- |
| 0 | 2 | magic `0x54 0x53` ("TS") | exact |
| 2 | 1 | frame format version = 1 | exact |
| 3 | 1 | profile id (low nibble) | 1 or 2 |
| 4 | 4 | stream id = first 4 bytes of SHA-256(container) | majority vote |
| 8 | 2 | frame index (>= D means parity frame) | < D + P |
| 10 | 2 | data frame count D | 1..200 |
| 12 | 2 | parity frame count P | 1..(255 - D) |
| 14 | 4 | container length L | (D-1)*128 < L <= D*128 |
| 18 | 128 | chunk (zero padded) | - |
| 146 | 4 | CRC-32 of bytes 0..145 | exact |

Each message is extended with 32 Reed-Solomon parity bytes -> 182-byte codeword (shortened RS(255,223)).
The codeword is XORed with the whitening sequence before modulation.

### Outer parity

Data chunks form a D x 128 byte matrix. For each column, a systematic RS code with P parity symbols
(codeword length D + P <= 255) produces P parity chunks, sent in parity frames with indices D..D+P-1.
Frames that pass inner RS + CRC are trusted. Missing frames are erasures, so any P missing frames can be rebuilt.

### Container v1

```
Header (clear, also used as AES-GCM additional data)
  0  4  magic "TAPE"
  4  1  version = 1
  5  1  flags: bit0 = encrypted (other bits must be 0)
  6  4  body length (<= 16,384 + 512)
  [encrypted only]
  10 1  KDF id = 1 (Argon2id v1.3)
  11 4  memory KiB (8,192..65,536; encoder default 65,536)
  15 1  iterations (1..4; default 3)
  16 1  parallelism (1..4; default 1)
  17 16 salt
  33 12 AES-GCM nonce
  .. 4  CRC-32 of header bytes before it
Body (plaintext, or AES-256-GCM ciphertext || 16-byte tag)
  0  1  compression: 0 = none, 1 = deflate-raw
  1  4  original size (<= 16,384)
  5  32 SHA-256 of original bytes
  37 1  name length n (<= 128)
  38 n  name (UTF-8, sanitized)
  .. 1  MIME length m (<= 100)
  .. m  MIME (ASCII)
  .. *  stored data
```

Filename and MIME sit inside the body so they are encrypted when a password is used.

Parsing order (hardened after the security review): verify the header CRC first, then interpret fields, require the
body to be exactly `body length` bytes, bound KDF cost (the KDF runs before GCM can authenticate), and reject a body
shorter than the GCM tag before deriving a key.

## DSP design

1. **Front end.** Accepts PCM 8/16/24/32-bit and IEEE float 32/64-bit, WAVE_FORMAT_EXTENSIBLE, 1-8 channels. Mix
   channels to mono, convert to float in [-1, 1], 2nd-order high-pass at 0.15 x space frequency (removes DC and mains
   hum).
   - *Cancelling channels:* if the mix energy is below 1/(4N^2) of the strongest channel's energy (only anti-correlated
     channels can do that; one active channel of N gives exactly 1/N^2), the strongest channel is decoded on its own
     and a warning says so (`WavInfo.decodedChannel`). Typical cause: one channel wired with inverted polarity.
   - *Unfinalized headers:* if the RIFF size hides the `fmt ` or `data` chunk, chunks are scanned to the end of the
     file; a `data` size of 0 followed by bytes that are not a plausible chunk header means "the rest of the file".
     Both add a warning, and every cap applies to the derived length.
2. **Tone discriminator.** Sliding complex correlators over one symbol window W = round(fs / baud) at both tones give
   amplitude estimates a0, a1. Discriminator d = (a1^2 - a0^2) / (a1^2 + a0^2), in [-1, 1], independent of gain.
   Where the signal amplitude is under the presence threshold (5% of the 99th-percentile amplitude, at least -60 dBFS), d = 0.
   d is stored at a stride of max(1, floor(W/20)) samples to bound memory.
3. **Speed estimate.** The leader is a steady mark tone. The phase advance of the mark correlator between blocks of
   4 mark cycles gives the leader frequency (unambiguous to +-12.5%); ratio = f_measured / f_mark, accepted within +-12%.
   Tones and symbol period are scaled by it. If no leader is accepted, demodulation assumes nominal speed and the
   report carries no `speedRatio` / `leaderHz`, because nothing was measured.
   (Revised after `npm run bench` showed recovery stopping at +-8%; the first version used 10-cycle blocks, +-5%.)
4. **Timing recovery.** Gardner timing-error detector on d with a proportional-integral loop:
   e = d(t - T/2) * (d(t) - d(t - T)); t += T - Kp * e * W / 8; T -= Ki * e * W / 8, with T clamped to +-8%.
   Positive e means sampling late. One soft symbol per step: value d(t) and position t. Loop updates freeze while the
   tone amplitude is below half the median active level, so noise inside a dropout cannot pull T. When the audio ends
   less than half a symbol before the next sampling instant, that final symbol is read at the last analysed sample
   (half-window rule), so a codeword ending at the very end of the audio keeps its last bit.
5. **Bits and reliability.** Hard bit = d > 0. Byte reliability = min |d| over its 8 bits; used to pick erasures.
6. **Frame search.** Hamming search for the 48-bit pattern over hard bits. When a sync word is damaged, retry at the
   positions predicted by the nearest decoded frames before and after the gap (1536 bits per frame), at +-6 bits.
7. **Frame decode.** Try RS errors-only; then erase bytes with reliability < 0.1; then erase the k least reliable bytes
   for k = 4, 8, ..., 32 (GMD-style). Accept only when RS succeeds and CRC-32 matches.

## Interfaces

```ts
encodeFile(input: { bytes: Uint8Array; name: string; mime?: string }, options?: { profile?: ProfileId; password?: string }):
  Promise<EncodeResult>  // { wav, samples, sampleRate, frames: FrameSpan[], name, mime, sha256, stats: EncodeStats }

decodeRecording(wav: Uint8Array, options?: { password?: string; profile?: ProfileId; onProgress?(stage: DecodeStage) }):
  Promise<DecodeReport>  // status, stoppedAt, wav info, profile, speed (only when measured), frames[], totals, file?, error

decodeRecordingWithAudio(wav, options): Promise<{ report: DecodeReport; audio: { samples, sampleRate } | null }>
  // same decode; also returns the samples it parsed, so the worker draws the view without a second parse
```

`profile` must be exactly `reliable` or `fast`; anything else (including `''` and prototype keys) is `INVALID_INPUT`
before any work. `undefined`/`null` mean Reliable for encoding and auto-detection for decoding.
`stoppedAt` is the last stage entered (`parse`, `demodulate`, `frames`, `container`) or `complete` exactly when the
status is `recovered`; the web app's stage tracker is derived from it.

`DecodeReport.status`: `recovered` | `needs-password` | `auth-failed` | `failed`.
`file` is present only when `status === 'recovered'`.

## Error handling

| Code | When | User message (UI, from `errors.ts`) |
| --- | --- | --- |
| `FILE_TOO_LARGE` | input > 16 KiB | "This file is larger than the 16 KiB limit." |
| `INVALID_INPUT` | unknown profile id, bytes that are not a `Uint8Array`, empty password | "The input could not be processed." (detail names the problem) |
| `WAV_INVALID` | not RIFF/WAVE, truncated header, missing chunks | "This is not a readable WAV file." |
| `WAV_UNSUPPORTED` | codec/bit depth/rate/channels unsupported | "This WAV format is not supported." |
| `INPUT_TOO_LARGE` | > 200 MiB, > 600 s or > 600 s x 48 kHz sample frames | "The recording is too large or too long to decode." |
| `NO_SIGNAL` | no sample frames ("The WAV contains no audio samples."), peak below -60 dBFS ("The recording is silent."), or no tone above the presence threshold | "No TapeShift signal was found in this recording." |
| `NO_FRAMES` | signal present, no valid frame | "Tones were found, but no valid TapeShift frames could be decoded." |
| `INSUFFICIENT_FRAMES` | missing > P frames | "Too much of the recording is damaged to rebuild the file." |
| `CONTAINER_INVALID` | container header/CRC/fields invalid | "The recovered data is not a valid TapeShift container." |
| `UNSUPPORTED_VERSION` | unknown container/frame version (with a valid CRC) | "This recording was made by a newer TapeShift format version." |
| `PASSWORD_REQUIRED` | encrypted, no password | "This recording is password protected." |
| `AUTH_FAILED` | GCM tag mismatch | "Wrong password, or the protected data was altered." |
| `INTEGRITY_MISMATCH` | SHA-256 mismatch | "The recovered bytes failed the SHA-256 integrity check." |
| `RS_UNCORRECTABLE` | internal to Reed-Solomon decoding; a frame that fails is treated as missing | "Too many errors to correct." |
| `CRYPTO_UNAVAILABLE` | no Web Crypto (insecure context) or Argon2id memory refused | "Secure cryptography is not available in this browser." |
## Testing strategy

- Unit tests per module, colocated. Property tests (fast-check) for round trips and parser robustness.
- Oracle vectors: `scripts/oracle/rs_vectors.py` uses `reedsolo` 1.7.0 to generate encode/decode vectors committed to
  `src/codec/__fixtures__/rs-vectors.json`.
- Signal tests: clean round trip per profile, resampled 44.1 kHz, float/24-bit/stereo, gain, padding, seeded noise,
  dropouts, speed changes, plus at least one case beyond the limit that must fail honestly.
- CLI cross-process test: encode in one process, decode in a separate process, compare SHA-256.

## Correctness Properties

Property 1: Round trip
*For any* byte array of length 0..16,384 and any filename, decoding the encoded WAV returns identical bytes and the sanitized name.
**Validates: Requirements 1.1, 2.1, 2.2**

Property 2: Reed-Solomon correction bound
*For any* message and any pattern of e errors and f erasures with 2e + f <= nsym, rsDecode returns the original message.
**Validates: Requirements 4.1, 4.2**

Property 3: Outer rebuild
*For any* container and any set of at most P missing frames, reassembly returns the original container.
**Validates: Requirements 4.3, 4.4**

Property 4: Parser totality
*For any* byte array, parseWav and the frame/container parsers either return a value or throw a TapeShiftError, never another exception.
**Validates: Requirements 5.1, 3.5**

Property 5: Determinism
*For any* input without a password, encoding twice gives identical WAV bytes; impairments with the same seed give identical samples.
**Validates: Requirements 1.5, 7.2**

Property 6: Filename safety
*For any* string, the sanitized name has no path separators or control characters, is at most 128 UTF-8 bytes and is non-empty.
**Validates: Requirement 5.5**
