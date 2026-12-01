# Bugfix Requirements Document

## Introduction

TapeShift encodes small files (up to 16 KiB) as 2-FSK audio WAVs and decodes them back byte-exactly, verified by SHA-256.
This document covers ten confirmed defects and three agreed improvements in the codec, the worker, the web app, the CLI
and the audio-codec design document. The project owner chose this scope explicitly. No item may be dropped or added.

Every defect was confirmed before this document was written: Bugs 1-5, 7 and 10 by reproduction in Node or Chrome, and
Bugs 6, 8 and 9 by reading the code. None of them is caught by the existing tests.
The baseline at that time (measured): typecheck and lint pass, 238 fast and 28 slow Vitest tests pass, a 200-run decoder
fuzz (random audio and randomly corrupted recordings) produced no exceptions and no false "recovered", input sample rates
from 8 kHz to 192 kHz decode, and 640 single-dropout placements caused no collateral frame loss.

| Item | Severity | Area | Summary |
| --- | --- | --- | --- |
| Bug 1 | Critical | Web app, decoder | A WAV with zero sample frames freezes the page, and the decoder calls it "silent" |
| Bug 2 | Medium (honesty) | Recover from Tape, decoder | The stage tracker marks stages as done that were never reached or that failed |
| Bug 3 | Medium (robustness, honesty) | WAV input | Stereo with opposite-polarity channels cancels to silence |
| Bug 4 | Low-Medium | WAV input | Unfinalized RIFF or data size fields make a valid recording unreadable |
| Bug 5 | Low-Medium (honesty) | Web app, CLI, decoder | Speed is shown as a measured 0.00 % when it was not measured |
| Bug 6 | Low-Medium (reproducibility) | Signal Lab | The result shows the live seed, not the seed that produced it |
| Bug 7 | Low | Encoder, decoder, CLI | An unknown profile id is not validated |
| Bug 8 | Low | Web app | Asynchronous errors are left unhandled |
| Bug 9 | Low (accessibility) | Frame map | Frame status relies on colour alone |
| Bug 10 | Low | Demodulator | The last frame is lost when the audio ends right after the last codeword |
| I1 | Improvement | Tests | Six codec modules have no colocated unit tests |
| I2 | Improvement | Docs | `.kiro/specs/audio-codec/design.md` disagrees with the implementation |
| I3 | Improvement | Worker | A decode request parses the WAV twice |

Terms used in this document:

- **Sample frame**: one sample per channel in a WAV `data` chunk. **Frame** on its own means a TapeShift on-air frame (data or parity).
- **Decode report**: the report returned by `decodeRecording()`.
- **Stage tracker**: the four stages shown on Recover from Tape: "Read WAV", "Demodulate tones", "Frames + Reed-Solomon" and "Verify SHA-256".
- **Leader**: the steady mark tone before the first frame, used to measure playback speed.
- **View**: the waveform and spectrogram data that the worker returns with a decode result.

All fixes keep format v1 (no on-air, frame or container layout change, so no version bump) and the codec invariants.
The Unchanged Behavior section lists what must not regress. Each defect is first demonstrated by an exploration test that
fails on the current code, then covered by fix-checking and preservation tests. The test plan belongs in design.md.

## Bug Analysis

### Current Behavior (Defect)

#### Bug 1 (Critical): UI freezes on zero-duration audio

1.1 WHEN a user loads a WAV with zero sample frames (for example the 44-byte output of `writeWav16(new Float32Array(0), 48000)`, or a WAV whose data chunk is shorter than one sample frame) in Recover from Tape, or loads it in Signal Lab with Load WAV and runs Damage and decode, THEN the system freezes the page's main thread indefinitely (verified in Chrome against the production build: after dropping a zero-sample WAV, `page.evaluate` did not answer within 8 s, while a 1 s tone WAV stayed responsive)

1.2 WHEN the waveform or spectrogram view is drawn with a duration of 0 s, an infinite duration or an extremely small positive duration THEN the system never finishes drawing the time axis, because the number of ticks it generates is unbounded

1.3 WHEN `decodeRecording()` receives a WAV with zero sample frames THEN the system reports status `failed`, code `NO_SIGNAL` and the detail "The recording is silent.", which is untrue because the file contains no audio samples at all, and reports a peak level of -Infinity dBFS although no sample was measured

#### Bug 2 (Medium, honesty): stage tracker marks unreached or failed stages as done

1.4 WHEN a decode finishes with status `failed` (for example for a non-TapeShift WAV such as a 2 s 1800 Hz tone) THEN the system shows a check mark on all four stages next to the "Not recovered" banner (verified in Chrome)

1.5 WHEN a decode finishes with status `needs-password` (a protected recording decoded without a password) or `auth-failed` THEN the system shows "Verify SHA-256" as done, although nothing was decrypted or hashed

1.6 WHEN any decode finishes THEN the system returns a decode report that does not say which stage was reached or where decoding stopped, so the web app has no truthful source for the stage states; the progress events cannot serve as that source either, because a silent or zero-sample recording fails with `NO_SIGNAL` after announcing only the parse stage (measured for a zero-sample WAV during the design phase)

#### Bug 3 (Medium, robustness and honesty): opposite-polarity stereo is reported as silent

1.7 WHEN a multi-channel WAV's channels cancel when averaged to mono (for example a 16-bit stereo WAV whose right channel is the negated left channel of a valid TapeShift recording, as produced by a miswired deck or cable) THEN the system reports status `failed`, code `NO_SIGNAL`, the detail "The recording is silent." and a peak level of -Infinity dBFS, although each channel alone decodes perfectly (reproduced in Node)

#### Bug 4 (Low-Medium): unfinalized WAV header sizes

1.8 WHEN a valid recording's data chunk size field is 0 while the sample bytes follow the data chunk header (typical of a recorder that crashed or was stopped before patching the header) THEN the system decodes zero sample frames and reports `NO_SIGNAL` with "The recording is silent." and no warning

1.9 WHEN a valid recording's RIFF size field is 0, or so small that the `fmt ` or `data` chunk header lies beyond the declared RIFF end, THEN the system stops scanning chunks at the declared RIFF end and reports `WAV_INVALID` ("Missing fmt chunk." or "Missing data chunk.")

#### Bug 5 (Low-Medium, honesty): unmeasured speed is shown as a measurement

1.10 WHEN a recording decodes without an accepted leader (the leader and trailer tones were trimmed, heavy noise broke up the leader tone so that no leader was found, or the leader estimate was rejected as a misdetection beyond ±12 %) THEN the system shows "Speed 0.00 %" in the signal report with the hint "no leader found", the CLI prints "speed x1.0000  leader - Hz", and the decode report sets the speed ratio to 1 in a field documented as measured from the leader. This already happens in Signal Lab: with the Fast profile, the preset "Heavy hiss (3 dB SNR)" recovers without an accepted leader for seeds 1 to 3, and the result card shows "0.00 %" (measured during the design phase). These runs are inside this condition, so their changed speed display does not violate 3.3 or 3.11

#### Bug 6 (Low-Medium, reproducibility): Signal Lab shows the live seed

1.11 WHEN a user runs Damage and decode in Signal Lab (for example with seed 7) and then changes the seed input (for example to 8) without running again THEN the system shows the new seed in the result's "Seed" stat and names the "Damaged WAV" download `damaged-seed8.wav`, although the shown audio came from seed 7

#### Bug 7 (Low): unknown profile id is not validated

1.12 WHEN `encodeFile()` receives an unknown profile id (for example `{ profile: 'turbo' }`) THEN the system throws a raw `TypeError` ("Cannot read properties of undefined (reading 'code')") instead of a `TapeShiftError`; for prototype keys such as `toString`, `__proto__`, `constructor` and `hasOwnProperty` it throws nothing and returns a 44-byte WAV with zero samples (measured during the design phase)

1.13 WHEN `decodeRecording()` receives an unknown profile id THEN the system does not validate it: with a readable, non-silent WAV it returns status `failed` with code `WAV_UNSUPPORTED` and the detail "Sample rate is too low for the TapeShift tones.", blaming the sample rate, except for the empty string `''`, for which it silently auto-detects the profile as if none were given; with a WAV that cannot be read, has no samples or is silent it reports only that problem (the last two cases found by reading the code)

1.14 WHEN the CLI encode command receives an unknown `--profile` value (for example `npm run tapeshift -- encode f.bin out.wav --profile turbo`), or `--profile` as its last argument with no value, THEN the system passes an unknown value to the encoder unchecked and fails with the raw `TypeError` message, except that a prototype key such as `--profile toString` writes the 44-byte zero-sample WAV of 1.12, prints "profile undefined (undefined Bd)" and exits with code 0 (measured during the design phase), and a missing value silently encodes with the default profile `reliable` (found by reading the code)

#### Bug 8 (Low): unhandled asynchronous errors in the web app

1.15 WHEN fetching a sample file fails after a user presses a sample-file button on Store to Tape THEN the system leaves an unhandled promise rejection and shows no message (Recover from Tape already handles the same case)

1.16 WHEN Web Crypto (`crypto.subtle`) is unavailable, for example in an insecure context such as the dev server opened over http through a LAN IP, THEN the system silently fails to load a file on Store to Tape, and the independent SHA-256 in the recovered-file card silently never appears

1.17 WHEN the Signal Lab clean-decode request is rejected THEN the system shows the "Clean decode" spinner forever, and damaged results never appear because results render only when both a clean and a damaged result exist

1.18 WHEN a user loads a WAV with Load WAV in Signal Lab THEN the system reads a file of any size (Recover from Tape rejects files over 200 MiB before reading them) and leaves a failed file read unhandled

1.19 WHEN audio playback fails to start in the recording player (the `play()` promise rejects) THEN the system leaves the rejection unhandled

1.20 WHEN any of the asynchronous failures in 1.15 to 1.19 occurs THEN the system produces an unhandled promise rejection (a console error) and gives the user no readable explanation

#### Bug 9 (Low, accessibility): frame map status relies on colour alone

1.21 WHEN the frame map shows clean, corrected and rebuilt frames THEN the system tells these statuses apart by fill colour only, both in the cells and in the legend (which uses colour dots only), contrary to web-app requirement 5.2; only lost frames have a non-colour cue (a dashed border)

#### Bug 10 (Low): last frame lost when the audio ends right after the last codeword

1.22 WHEN the audio of a recording ends less than about one symbol after the last frame's end sample E (one past the last sample of its codeword), including cuts inside the codeword's final symbol, THEN the system never samples a symbol whose sampling instant falls at or after the last sample of the audio, even when at least half of that symbol's correlation window lies within the audio:

- For cuts at E + 0 to E + 3 samples (Reliable) and E + 0 to E + 2 samples (Fast), the final symbol's correlation window lies within the audio, but the timing loop settles about 3.7 samples (Reliable) and 2.1 samples (Fast) after the end of each symbol, so the final symbol's sampling instant falls after the last sample. The system reports the last (parity) frame as lost, which wastes one parity frame of margin, although an otherwise clean recording still recovers (reproduced in Node for both profiles; the failing range and the first cut without loss, E + 4 for Reliable and E + 3 for Fast, were measured during the design phase).
- For cuts inside the final symbol, the last frame is lost in the same way.
- For later cuts up to about one symbol after E, the last frame decodes, but the symbol that follows its codeword is not sampled.

#### I1 (Improvement): codec modules without unit tests

1.23 WHEN the fast suite runs THEN the system has no colocated unit test file for `decoder.ts`, `demodulator.ts`, `modulator.ts`, `analysis.ts`, `gf256.ts` or `bytes.ts` (some are exercised only indirectly by other tests), contrary to the tech steering rule "Every codec module has unit tests"

#### I2 (Improvement): audio-codec design document drift

1.24 WHEN `.kiro/specs/audio-codec/design.md` is compared with the implementation THEN the system's documentation disagrees with the code in these places:

- High-pass cutoff: the document says 0.3 x the space frequency; the code uses 0.15 x.
- Presence threshold: the document says 10 % of the 90th-percentile amplitude with a -54 dBFS floor; the code uses 5 % of the 99th percentile with a -60 dBFS floor.
- Timing loop: the document does not mention that loop updates freeze below half the median active level.
- Predicted-position retry: the document says the previous frame at ±2 bits; the code uses the nearest decoded frames before and after the gap at ±6 bits.
- Interfaces: the document shows `EncodeResult.layout` and `onProgress(stage, fraction)`; the code has `frames: FrameSpan[]` and `onProgress(stage)`. The document does not say that 64-bit float WAV input is accepted.
- Also found while preparing this document: the module table names `writeWav` (the code has `writeWav16`) and omits `crypto.ts`, `analysis.ts`, `presets.ts` and `prng.ts`; the decode options omit `profile`; the error table's messages differ from `errors.ts`, and the table omits `INVALID_INPUT`, `RS_UNCORRECTABLE` and `CRYPTO_UNAVAILABLE`.

#### I3 (Improvement): worker decode parses the WAV twice

1.25 WHEN the worker handles a decode request THEN the system parses the same WAV bytes twice (once inside `decodeRecording()` and again for the view), so the worker holds a second full-length Float32 copy of the audio (about 110 MiB for a 599 s, 48 kHz WAV: 28.75 million samples x 4 bytes, calculated); measured in Node before this document, decoding such a WAV took 3.6 s and raised peak RSS from 228 MiB to 716 MiB for the decoder alone

### Expected Behavior (Correct)

#### Bug 1 (Critical): UI freezes on zero-duration audio

2.1 WHEN a user loads a WAV with zero sample frames in Recover from Tape, or loads it in Signal Lab with Load WAV and runs Damage and decode, THEN the system SHALL keep the page responsive and SHALL show the decoder's honest failure (status, reason and no file)

2.2 WHEN the waveform or spectrogram view is drawn with any duration value, including 0, extremely small positive values, negative values, NaN and ±Infinity, THEN the system SHALL draw a bounded number of time-axis ticks (at most one more than the target tick count for the plot width), each at a finite position, and SHALL finish drawing

2.3 WHEN `decodeRecording()` receives a WAV with zero sample frames THEN the system SHALL report status `failed` with code `NO_SIGNAL` and a detail stating that the WAV contains no audio samples, and SHALL leave the report's peak level (`peakDbfs`) unset, because nothing was measured

#### Bug 2 (Medium, honesty): stage tracker marks unreached or failed stages as done

2.4 WHEN a decode finishes with status `failed` THEN the system SHALL show the stages before the failing stage as done, the failing stage as failed and the later stages as not reached, with each state conveyed by an icon or text in addition to colour and exposed as accessible text, where the failing stage is:

- "Read WAV" for `WAV_INVALID`, `WAV_UNSUPPORTED` and `INPUT_TOO_LARGE`
- "Demodulate tones" for `NO_SIGNAL` and `NO_FRAMES`
- "Frames + Reed-Solomon" for `INSUFFICIENT_FRAMES`
- "Verify SHA-256" for `CONTAINER_INVALID`, `UNSUPPORTED_VERSION` and `INTEGRITY_MISMATCH`
- the stage in which decoding stopped, for any other code

2.5 WHEN a decode finishes with status `needs-password` or `auth-failed` THEN the system SHALL show "Read WAV", "Demodulate tones" and "Frames + Reed-Solomon" as done and SHALL NOT show "Verify SHA-256" as done; it SHALL show that stage as failed for `auth-failed` and as stopped while waiting for the password for `needs-password`, with the same non-colour cues and accessible text as in 2.4

2.6 WHEN any decode finishes THEN the system SHALL include in the decode report the stage in which decoding stopped, or that every stage completed, deterministically for the same input, through an additive field whose addition changes no other report field; a silent or zero-sample recording SHALL report reaching the demodulate stage, both as a progress event and in that field, before it fails, matching the mapping of `NO_SIGNAL` to "Demodulate tones" in 2.4 (the code, message and detail of a silent recording stay as 3.10 states), and a decode with an unknown profile id (2.13) SHALL stop at the parse stage, shown as "Read WAV", whatever the WAV contains

#### Bug 3 (Medium, robustness and honesty): opposite-polarity stereo is reported as silent

2.7 WHEN a multi-channel WAV's averaged mix is far quieter than its strongest channel, at a level that channels without anti-correlation cannot produce, THEN the system SHALL decode audio in which the cancellation is avoided (for example the strongest single channel), SHALL add a warning to the decode report that explains the cancellation and what was decoded instead, SHALL recover the verified file in the opposite-polarity case of 1.7, and SHALL NOT allocate a full-length sample buffer per channel; a silent multi-channel WAV (peak below -60 dBFS) that meets this condition because its channels are anti-correlated SHALL get the same cancellation warning and SHALL still fail with `NO_SIGNAL` and the detail "The recording is silent." (3.10)

#### Bug 4 (Low-Medium): unfinalized WAV header sizes

2.8 WHEN the data chunk size field is 0 and bytes follow the data chunk header THEN the system SHALL treat the bytes up to the end of the file as sample data within all existing caps, SHALL add a warning that the declared data size was 0 and the remaining bytes were used, and SHALL decode normally; a WAV with no bytes after the data chunk header still has zero sample frames and SHALL be reported as in 2.3

2.9 WHEN the RIFF size field is 0, or so small that the `fmt ` or `data` chunk header lies beyond the declared RIFF end, THEN the system SHALL scan chunks up to the end of the file, SHALL add a warning that the RIFF size was too small, and SHALL decode normally

#### Bug 5 (Low-Medium, honesty): unmeasured speed is shown as a measurement

2.10 WHEN a recording decodes without an accepted leader THEN the system SHALL state in the signal report and in the CLI output that the speed was not measured and nominal speed was assumed, SHALL NOT show a numeric speed percentage or ratio, and SHALL NOT present the assumed nominal speed as a measured value in the decode report; demodulation SHALL still assume nominal speed. The decode report SHALL contain the speed ratio and the leader frequency only when a leader was measured and accepted; that measured path stays as it is today (3.13), including the speed ratio of exactly 1, with the leader frequency set, when the measured speed is within ±0.1 % of nominal

#### Bug 6 (Low-Medium, reproducibility): Signal Lab shows the live seed

2.11 WHEN the seed input or any other control changes after a Signal Lab run THEN the system SHALL keep showing the seed that produced the displayed damaged result, SHALL name the download after that seed (`damaged-seed7.wav` in the example of 1.11), and SHALL take every value in the result card from the run that produced it

#### Bug 7 (Low): unknown profile id is not validated

2.12 WHEN `encodeFile()` receives an unknown profile id THEN the system SHALL throw a `TapeShiftError` with code `INVALID_INPUT` whose message names the unknown profile, before any key derivation or audio generation; an unknown profile id is every profile value other than no profile (3.14) that is not exactly one of the ids in `PROFILE_LIST` (`reliable`, `fast`), including prototype keys such as `toString`, `__proto__`, `constructor` and `hasOwnProperty` and the empty string `''`

2.13 WHEN `decodeRecording()` receives an unknown profile id (as defined in 2.12) THEN the system SHALL return status `failed` with code `INVALID_INPUT` and a detail that names the unknown profile, whatever the WAV contains; the empty string `''` SHALL be rejected in the same way instead of being auto-detected. The system SHALL no longer return `WAV_UNSUPPORTED` with the detail "Sample rate is too low for the TapeShift tones.": the decoder branch that returned it is removed, because only an unknown profile id could reach it (without a profile, Reliable's 2400 Hz mark tone is always below 0.45 × 8000 Hz, where 8000 Hz is the lowest accepted sample rate)

2.14 WHEN the CLI encode command receives an unknown `--profile` value (as defined in 2.12, including prototype keys such as `toString`), or `--profile` as its last argument with no value, THEN the system SHALL print a clear message naming the value, or saying that the value is missing, together with the valid profiles (`reliable`, `fast`), and SHALL exit with a non-zero code before encoding, without writing an output file

#### Bug 8 (Low): unhandled asynchronous errors in the web app

2.15 WHEN fetching a sample file fails after a user presses a sample-file button on Store to Tape THEN the system SHALL show a readable inline error

2.16 WHEN Web Crypto is unavailable THEN the system SHALL show, when a file is loaded on Store to Tape, a readable inline error explaining that secure cryptography is not available, and SHALL say in the recovered-file card that the independent SHA-256 could not be computed instead of omitting it silently

2.17 WHEN the Signal Lab clean-decode request is rejected THEN the system SHALL replace the spinner with a readable inline error and SHALL still show the damaged result when a damaged run completes

2.18 WHEN a user loads a WAV with Load WAV in Signal Lab THEN the system SHALL reject a file over 200 MiB before reading it, with the same message Recover from Tape shows, and SHALL show a readable inline error when reading the file fails

2.19 WHEN audio playback fails to start in the recording player THEN the system SHALL show a readable inline message at the player; a play request interrupted by the user's own pause SHALL NOT be reported as an error

2.20 WHEN any user-triggered asynchronous action in the web app fails THEN the system SHALL show a readable inline error (except for the interrupted play request of 2.19), SHALL NOT produce an unhandled promise rejection or a console error, and SHALL NOT leave a spinner running

#### Bug 9 (Low, accessibility): frame map status relies on colour alone

2.21 WHEN the frame map is shown THEN the system SHALL give each of the four statuses (clean, corrected, rebuilt, lost) a distinct visible cue other than colour, in both the cells and the legend, so that the statuses can be told apart without colour

#### Bug 10 (Low): last frame lost when the audio ends right after the last codeword

2.22 WHEN the audio of a recording ends less than about one symbol after the last frame's end sample E, including cuts inside the codeword's final symbol (the condition of 1.22), THEN the system SHALL sample a final symbol whenever at least half of its correlation window, as placed by the timing loop, lies within the audio. For cuts at E + 0 to E + 3 samples (Reliable) and E + 0 to E + 2 samples (Fast) it SHALL therefore decode the last frame (clean, with zero raw bit errors, for an otherwise clean recording in both profiles). In addition:

- The same rule SHALL apply to cuts inside the final symbol, so the last frame can be decoded there too (a scratch experiment with this rule during the design phase decoded it for cuts E - 16 to E - 1 with Reliable, where E - 16 had one raw bit error corrected by Reed-Solomon, and E - 7 to E - 1 with Fast).
- The last frame SHALL still be accepted only after the Reed-Solomon, CRC-32 and header checks. A decode status can therefore change only when that frame decides the outcome (exactly P other frames lost, where P is the number of parity frames), and then only from `failed` to the result of the unchanged container checks: a file returned only after its SHA-256 (and, for a protected recording, the GCM tag) verifies, or `needs-password` or `auth-failed` for a protected recording decoded without the right password.
- The per-frame SNR estimate (a labelled estimate) of a frame that ends within about one symbol of the end of the audio may shift, and with it the report's median SNR estimate, because the estimator also reads the neighbouring symbols and can now see the newly sampled final symbol.

#### I1 (Improvement): codec modules without unit tests

2.23 WHEN the fast suite runs THEN the system SHALL include the colocated unit test files `decoder.test.ts`, `demodulator.test.ts`, `modulator.test.ts`, `analysis.test.ts`, `gf256.test.ts` and `bytes.test.ts` in the fast project; these tests SHALL run quickly and SHALL use fixed seeds (`mulberry32`) for any random input

#### I2 (Improvement): audio-codec design document drift

2.24 WHEN `.kiro/specs/audio-codec/design.md` is compared with the implementation after this fix THEN the system's documentation SHALL agree with the code on every item listed in 1.24 and SHALL document the behaviour added by Bugs 2, 3, 4, 5 and 10 (decode stage in the report, channel-cancellation handling, unfinalized header sizes, unmeasured speed, final-symbol sampling)

#### I3 (Improvement): worker decode parses the WAV twice

2.25 WHEN the worker handles a decode request THEN the system SHALL parse the WAV bytes once and SHALL build the view from the same samples the decoder decoded; the peak memory of a decode request on a 599 s, 48 kHz WAV SHALL be measured before and after the change and recorded in docs/verification.md, labelled as measured, together with the method used

### Unchanged Behavior (Regression Prevention)

#### Format, determinism and existing results

3.1 WHEN any accepted file is encoded and decoded THEN the system SHALL CONTINUE TO use format v1 unchanged (on-air, frame and container layouts, no version bump) and SHALL CONTINUE TO return identical bytes and the sanitized name after SHA-256 verification

3.2 WHEN the same file, name, MIME type and profile are encoded twice without a password THEN the system SHALL CONTINUE TO produce identical WAV bytes, and the same impairment settings and seed SHALL CONTINUE TO produce identical damaged audio

3.3 WHEN the existing fast and slow Vitest suites, the 6 Playwright journeys (which fail on any console error) and the Signal Lab presets run THEN they SHALL CONTINUE TO pass with their asserted outcomes, and the conclusions of docs/robustness-report.md SHALL CONTINUE TO hold

3.4 WHEN any decode completes THEN the system SHALL CONTINUE TO return a file only when its SHA-256 (and the GCM tag, when encrypted) verifies, and SHALL CONTINUE TO report partial results as partial

#### WAV input and decoder outcomes

3.5 WHEN a mono WAV is decoded, or a multi-channel WAV whose averaged mix does not meet the cancellation condition of 2.7 (including identical and uncorrelated channels, and silent channels that are not anti-correlated), THEN the system SHALL CONTINUE TO decode the plain channel average, with the same samples, the same warnings and the same decode outcome as today

3.6 WHEN a WAV's data chunk is shorter than its declared non-zero size THEN the system SHALL CONTINUE TO decode the samples present and add the existing truncation warning

3.7 WHEN a WAV's declared RIFF range contains its `fmt ` and `data` chunk headers and its data size field is non-zero THEN the system SHALL CONTINUE TO find the same chunks and the same sample data length as today, with the same header warnings (including the existing warning for a RIFF size larger than the file)

3.8 WHEN an input exceeds a resource cap (WAV over 200 MiB, audio over 600 s, or more than `MAX_AUDIO_FRAMES` sample frames) THEN the system SHALL CONTINUE TO reject it with `INPUT_TOO_LARGE` before allocating sample buffers, including when the sample data length comes from an unfinalized header

3.9 WHEN `parseWav()` or the frame and container parsers receive any byte array THEN the system SHALL CONTINUE TO either return a value or throw a `TapeShiftError`, never another exception

3.10 WHEN a WAV has at least one sample frame but its peak level is below -60 dBFS (the current silence check) THEN the system SHALL CONTINUE TO report `NO_SIGNAL` with the detail "The recording is silent."

3.11 WHEN an input is not covered by the bug conditions in this document THEN the system SHALL CONTINUE TO return the same status, error code, message and detail as today

3.12 WHEN a recording has at least about one symbol of audio after its last codeword, and so lies outside the condition of 1.22 (every encoder output does; measured: about 0.46 s of trailer and silence follow the last codeword, 0.463 s for Reliable and 0.457 s for Fast), THEN the system SHALL CONTINUE TO produce the same frame statuses, raw bit error counts and recovered file as today, including zero raw bit errors on the existing clean test recordings and the bundled clean sample recording

3.13 WHEN a leader is measured and accepted THEN the system SHALL CONTINUE TO correct for the measured speed and SHALL CONTINUE TO display the speed percentage and leader frequency in the web app, and the speed ratio and leader frequency in the CLI, exactly as today

3.14 WHEN `encodeFile()`, `decodeRecording()` or the CLI receive a valid profile id (`reliable` or `fast`) or no profile THEN the system SHALL CONTINUE TO behave as today (Reliable by default for encoding, auto-detection for decoding); only no profile means the default or auto-detection: for `encodeFile()` and `decodeRecording()` an omitted or `undefined` profile option (and `null`, which the current code treats the same way), and for the CLI an absent `--profile` flag, while the empty string `''` and a `--profile` flag without a value fall under 2.12 to 2.14

#### Web app

3.15 WHEN a decode is recovered, including after a successful unlock with the right password, THEN the system SHALL CONTINUE TO show all four stages as done and the same "Recovered and verified" banner

3.16 WHEN a decode is in progress THEN the system SHALL CONTINUE TO show the stages before the active stage as done and the active stage with a spinner

3.17 WHEN a waveform or spectrogram view is drawn for audio with at least one sample frame THEN the system SHALL CONTINUE TO draw the same time-axis ticks and labels as today

3.18 WHEN a Signal Lab run completes THEN the system SHALL CONTINUE TO show that run's seed and SHALL CONTINUE TO name its download `damaged-seed<seed>.wav`

3.19 WHEN user-triggered asynchronous actions succeed (loading sample files and user files, hashing, clean and damaged decodes, playback) THEN the system SHALL CONTINUE TO behave as today, and Recover from Tape SHALL CONTINUE TO show its existing messages for a failed sample load and for files over 200 MiB

3.20 WHEN the frame map is shown THEN the system SHALL CONTINUE TO give every cell its descriptive aria-label and title, SHALL CONTINUE TO draw data frames as squares and parity frames as circles, and SHALL CONTINUE TO show per-status counts in the legend

#### Codec boundaries, worker, tests and documentation

3.21 WHEN `decodeRecording()` is called THEN the system SHALL CONTINUE TO take only the WAV bytes and the existing options (password, profile, progress callback) as inputs and return a decode report, without reading encoder state, globals, storage or caches, and the worker SHALL CONTINUE TO keep no state between requests

3.22 WHEN the worker answers a decode request for a WAV not covered by Bugs 3 and 4 THEN the system SHALL CONTINUE TO return the same view as today (sample rate, sample count, duration, waveform peaks and spectrogram), and SHALL CONTINUE TO return no view when the WAV cannot be parsed

3.23 WHEN the codec is built or tested THEN the system SHALL CONTINUE TO depend at runtime only on `fflate` and `hash-wasm`, import nothing from `src/app` or `src/worker`, use no DOM or React API besides Web Crypto, and raise codec errors only as `TapeShiftError` with a stable code

3.24 WHEN the fast suite runs THEN the system SHALL CONTINUE TO complete quickly enough for the on-save hooks, with slow sweeps only in `*.slow.test.ts` files

3.25 WHEN test counts, timings or memory figures are stated in docs/verification.md and README.md THEN the system SHALL CONTINUE TO state measured numbers only (with estimates labelled), updated after this work to the newly measured values

3.26 WHEN parts of `.kiro/specs/audio-codec/design.md` already match the implementation (for example the format v1 tables) THEN the system SHALL CONTINUE TO describe them the same way
