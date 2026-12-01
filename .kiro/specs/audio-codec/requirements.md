# Requirements Document

## Introduction

The TapeShift audio codec turns a small file into a WAV recording whose audio carries the file as
binary frequency-shift keying (2-FSK), in the tradition of the 1975 Kansas City Standard and the
1200-baud CUTS format used by early home computers. The decoder recovers the exact file from the
audio samples alone, corrects channel errors with Reed-Solomon codes, and verifies the result with
SHA-256. The codec is a pure TypeScript library used by the web app (in a Web Worker), by the CLI and
by the test suite.

## Glossary

- **Codec**: the TypeScript library in `src/codec/`.
- **Encoder**: `encodeFile()`, file bytes + metadata -> WAV bytes + statistics.
- **Decoder**: `decodeRecording()`, WAV bytes (+ optional password) -> decode report (+ verified file).
- **Container**: versioned byte structure holding metadata, the (optionally compressed/encrypted) file and its SHA-256.
- **Frame**: one on-air packet: preamble, sync word, and one Reed-Solomon codeword carrying a container chunk.
- **Data frame / parity frame**: frames carrying container chunks / cross-frame Reed-Solomon parity.
- **Profile**: modulation parameter set (baud rate and tone pair). `reliable` = 1200 Bd, 1200/2400 Hz; `fast` = 2400 Bd, 2400/4800 Hz.
- **Verified**: the recovered bytes hash to the SHA-256 stored in the container (and the GCM tag verified when encrypted).

## Requirements

### Requirement 1: Encode a file into an FSK WAV

**User Story:** As a retro-computing enthusiast, I want to turn a small file into a playable WAV of data tones, so that I can store it as sound.

#### Acceptance Criteria

1. WHEN the Encoder receives a file of 0 to 16,384 bytes, THE Encoder SHALL produce a RIFF/WAVE file with exactly one `fmt ` chunk (PCM, 1 channel, 16 bits, 48,000 Hz) and one `data` chunk.
2. THE Encoder SHALL represent every container bit as a phase-continuous tone at the profile's mark frequency (bit 1) or space frequency (bit 0) for exactly one symbol period.
3. IF the input file is larger than 16,384 bytes, THEN THE Encoder SHALL reject it with error code `FILE_TOO_LARGE` before allocating audio buffers.
4. THE Encoder SHALL return the audio duration, sample rate, gross bit rate, net payload rate, overhead ratio, frame counts, WAV byte size and encode time.
5. WHEN the same file bytes, name, MIME type and profile are encoded twice without a password, THE Encoder SHALL produce byte-identical WAV output.
6. WHERE the deflate-compressed file is smaller than the original, THE Encoder SHALL store the compressed form and record the compression method in the container.

### Requirement 2: Decode a WAV back into the original file

**User Story:** As a user, I want to load a TapeShift WAV in a fresh session and get my exact file back, so that the audio alone is enough to restore it.

#### Acceptance Criteria

1. WHEN the Decoder receives a WAV produced by the Encoder, THE Decoder SHALL return bytes whose SHA-256 equals the SHA-256 of the original file, together with the sanitized original filename and MIME type.
2. THE Decoder SHALL derive the result only from the PCM samples of the `data` chunk and the `fmt ` chunk parameters.
3. THE Decoder SHALL accept PCM 8/16/24/32-bit integer and 32/64-bit float WAV, including WAVE_FORMAT_EXTENSIBLE, mono or multi-channel, at sample rates from 8,000 Hz to 192,000 Hz where the tones are below 0.45 x the sample rate.
4. WHEN the recording has extra silence, unknown chunks, a constant gain change between -20 dB and +6 dB (without clipping), or a different sample rate after resampling, THE Decoder SHALL still recover the verified file.
5. THE Decoder SHALL detect the profile automatically.
6. IF the recovered bytes do not match the stored SHA-256, THEN THE Decoder SHALL report status `failed` with code `INTEGRITY_MISMATCH` and SHALL NOT return the file as recovered.

### Requirement 3: Framing, synchronization and integrity

**User Story:** As a student, I want each packet to be self-describing and checked, so that I can see exactly what was received.

#### Acceptance Criteria

1. THE Encoder SHALL precede the first frame with a leader tone and precede every frame with a 48-bit alternating preamble and the 32-bit sync word `0x1ACFFC1D`.
2. THE Encoder SHALL include in every frame: magic `TS`, format version, profile id, stream id, frame index, data frame count, parity frame count, container length, chunk bytes and a CRC-32.
3. THE Decoder SHALL locate frames by searching for the preamble tail plus sync word with a bounded Hamming distance, without assuming sample-exact alignment.
4. THE Decoder SHALL accept a frame only after Reed-Solomon decoding succeeds and its CRC-32 matches.
5. IF a frame header field is out of range (version, counts, indices, lengths), THEN THE Decoder SHALL discard that frame and continue.
6. THE Encoder SHALL whiten codeword bits with a documented 16-bit LFSR so long runs of identical bits do not occur for typical data.

### Requirement 4: Forward error correction

**User Story:** As a digital-preservation hobbyist, I want damaged recordings to be repaired within known limits, so that small defects do not destroy my file.

#### Acceptance Criteria

1. THE Codec SHALL protect each frame message with a systematic Reed-Solomon code over GF(2^8) (polynomial 0x11d, first consecutive root 0, generator 2) with 32 parity bytes.
2. THE Codec SHALL correct any combination of e byte errors and f known erasures in a frame when 2e + f <= 32, and SHALL report the number of corrected bytes.
3. THE Encoder SHALL add P = max(2, ceil(D / 8)) parity frames computed column-wise with Reed-Solomon over the D data chunks.
4. WHEN at most P frames are missing or uncorrectable, THE Decoder SHALL rebuild the missing data frames and report which frames were rebuilt.
5. IF more frames are missing than parity can rebuild, THEN THE Decoder SHALL report status `failed` with the count and percentage of data frames recovered.
6. THE Reed-Solomon encoder and decoder SHALL agree with the independent `reedsolo` 1.7.0 reference on committed test vectors.

### Requirement 5: Defensive parsing and resource limits

**User Story:** As a security reviewer, I want malformed or hostile WAV files to fail safely, so that the app cannot be crashed or made to allocate unbounded memory.

#### Acceptance Criteria

1. IF the input is not a RIFF/WAVE file, has a truncated header, lacks `fmt ` or `data`, or declares an unsupported format, THEN THE Decoder SHALL fail with a `WAV_INVALID` or `WAV_UNSUPPORTED` code and a readable message.
2. IF the `data` chunk is shorter than declared, THEN THE Decoder SHALL decode the samples present and report the truncation as a warning.
3. THE Decoder SHALL reject inputs larger than 200 MiB or longer than 600 seconds before allocating sample buffers.
4. THE Decoder SHALL limit decompressed output to the declared original size (at most 16,384 bytes).
5. THE Codec SHALL sanitize filenames: strip directory components and control characters, replace reserved characters, cap at 128 UTF-8 bytes, and fall back to `recovered.bin`.

### Requirement 6: Measured signal and recovery reporting

**User Story:** As a judge, I want to see what happened to every frame, so that I can trust the result.

#### Acceptance Criteria

1. THE Decoder SHALL report, per frame: index, kind, start and end sample, sync bit errors, corrected byte count, raw bit errors (when the frame decodes), and status (`clean`, `corrected`, `rebuilt`, `lost`).
2. THE Decoder SHALL report an estimated per-frame SNR labelled as an estimate, the detected profile and the estimated speed ratio.
3. THE Decoder SHALL report total raw channel bit errors measured on frames that decoded.

### Requirement 7: Deterministic impairment simulator

**User Story:** As a student, I want to damage a recording reproducibly, so that I can study where recovery stops working.

#### Acceptance Criteria

1. THE Codec SHALL provide impairments for additive white Gaussian noise (by SNR), gain change, dropouts (count and length), speed change (resampling ratio), low-pass filtering and mains hum.
2. WHEN the same samples, settings and seed are used, THE simulator SHALL produce identical output.
3. THE test suite SHALL include at least one impairment the decoder recovers and at least one that exceeds its recovery limit, and SHALL assert the honest outcome in both cases.
