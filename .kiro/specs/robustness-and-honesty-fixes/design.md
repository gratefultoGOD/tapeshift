# Robustness and Honesty Fixes Bugfix Design

## Overview

This design fixes Bugs 1 to 10 and delivers improvements I1 to I3 from `bugfix.md`, and keeps that document's clause
numbers: 1.x is current behaviour, 2.x expected behaviour, 3.x unchanged behaviour. The project owner fixed the scope;
nothing is added or dropped.

Approach:

- Fix each defect where it starts, with the smallest change that makes the expected behaviour hold: a bounded tick
  generator for the two views, explicit header and channel rules in `parseWav`, one appended symbol at the end of the
  timing loop, explicit profile validation, an additive `stoppedAt` report field, and a rejection path for every
  user-triggered promise in the web app.
- Keep format v1, deterministic encoder output, the stateless `decodeRecording()` contract and the codec's dependency
  and error rules unchanged. New report and WAV info fields are additive.
- Move the UI decisions the bugs are about (time ticks, stage states, speed text, error text, frame-status glyphs) into
  small pure modules under `src/app/lib/` so that Vitest tests them in its node environment. jsdom is not added.
- Check preservation against the unfixed code itself. Frozen copies of the three changed algorithms (the old tick
  loop, the old `parseWav`, the old `recoverSymbols`) are test oracles, and a golden baseline of decode results is
  captured from commit `b7ce9b3` before any fix.

| Item | Fix in one line | Main files |
| --- | --- | --- |
| Bug 1 | Bounded tick generator; "no audio samples" detail | `src/app/lib/axis.ts`, both views, `decoder.ts` |
| Bug 2 | `stoppedAt` in the report; tracker states from a pure function | `decoder.ts`, `src/app/lib/stages.ts`, `RecoverPage.tsx` |
| Bug 3 | Energy-based cancellation check, decode the strongest channel | `wav.ts` |
| Bug 4 | Scan to end of file when the RIFF size is too small; data size 0 means "rest of file" | `wav.ts` |
| Bug 5 | `speedRatio` and `leaderHz` only when measured; "not measured" text | `decoder.ts`, `src/app/lib/speed.ts`, `DecodeResult.tsx`, `scripts/cli.ts` |
| Bug 6 | Store the seed with the damaged result | `LabPage.tsx` |
| Bug 7 | Validate profile ids against `PROFILE_LIST` before any work; the CLI also rejects `--profile` without a value | `profiles.ts`, `encoder.ts`, `decoder.ts`, `scripts/cli.ts` |
| Bug 8 | Guard every user-triggered promise; shared size check and error text | `src/app/lib/failures.ts`, `format.ts`, Store, Recover, Lab, `AudioPlayer.tsx`, `DecodeResult.tsx` |
| Bug 9 | One glyph per frame status in cells and legend | `src/app/lib/frameStatus.ts`, `FrameMap.tsx`, `ui.tsx` |
| Bug 10 | Half-window rule: append one final symbol read at the last analysed sample | `demodulator.ts` |
| I1 | Six colocated fast test files | `src/codec/*.test.ts` |
| I2 | Make `.kiro/specs/audio-codec/design.md` match the code | that file |
| I3 | Decoder entry point that also returns its samples; worker parses once | `decoder.ts`, `codec.worker.ts`, `src/worker/view.ts` |

Noticed while designing, outside the fixed scope and not changed: the frame-status lane above the decode waveform is
still colour-only (the frame map is the accessible view of the same data); `.kiro/specs/web-app/design.md` says shapes
make frame status non-colour, but shapes encode frame kind; partial azimuth cancellation of a single tone is not
handled (owner decision).

## Glossary

- **Bug_Condition (C)**: the union of the per-item conditions C1 to C10 and C_I3 under Bug Details. An input X is in C
  when the unfixed system shows one of the defects for X.
- **Property (P)**: the expected behaviour P1 to P10 and P_I3 for inputs in C (`expectedBehavior`).
- **Preservation**: for every input outside C, the fixed system gives the same observable result as the unfixed
  system. The observables are listed per clause under Expected Behavior.
- **F, F′**: the code at commit `b7ce9b3` (unfixed) and after this spec (fixed).
- **Frozen reference**: a verbatim, test-only copy of an unfixed function, used as F in preservation properties.
  Production code never imports it.
- **Golden baseline**: decode results of a fixed corpus captured from F into
  `src/codec/__fixtures__/decode-baseline.json` and compared with F′ by the slow suite.
- **Sample frame, frame, decode report, stage tracker, leader, view**: as defined in `bugfix.md`.
- **Stop point (`stoppedAt`)**: new decode report field. The stage in which decoding stopped (`parse`, `demodulate`,
  `frames`, `container`) or `complete` when every stage finished and the file was verified.
- **Target tick count n**: `max(2, floor(plotWidth / 90))`, the value both views pass to the tick generator.
- **N, W, T, stride, M** (demodulator): number of analysed sample frames; correlation window `round(fs / baud)` (40
  Reliable, 20 Fast at 48 kHz); current symbol period estimate in samples; discriminator storage stride
  `max(1, floor(W / 20))` (2 Reliable, 1 Fast); stored discriminator length `floor((N - 1) / stride) + 1`.
- **E**: `FrameSpan.endSample` of a frame from the encoder, one past the last sample of its codeword.
- **Loop lateness τ**: how far the Gardner loop's sampling instant settles after the last sample of a symbol.
  Measured on clean 48 kHz recordings while writing this design: +3.65 to +3.70 samples (Reliable), +2.12 to +2.16
  samples (Fast).
- **Half-window rule** (Bug 10, 2.22): when the timing loop stops with its next sampling instant t at or past the
  last sample but less than half a symbol past it (`N - 1 <= t < N - 1 + T / 2`), at least half of that symbol's
  correlation window, as placed by the loop, lies within the audio. The fixed loop then samples that symbol, reading
  it at the last analysed sample.
- **Cancellation rule**: a multi-channel WAV is cancelling when the energy of its averaged mix is below 1/(4N²) of
  its strongest channel's energy, where N is the channel count.
- **Plausible chunk header**: 8 bytes whose first 4 bytes are printable ASCII (0x20 to 0x7E) and whose little-endian
  size field fits in the rest of the file.
- **No profile** (3.14): an omitted, `undefined` or `null` profile option of `encodeFile` or `decodeRecording`, or no
  `--profile` flag in the CLI. It means Reliable for encoding and auto-detection for decoding. Every other value that
  is not exactly `reliable` or `fast` is an unknown profile id (2.12 to 2.14), including `''`, prototype keys such as
  `toString`, and a `--profile` flag without a value.
- **New pure UI helpers**: `niceStep` and `timeTicks` (`src/app/lib/axis.ts`), `decodeStageStates`
  (`src/app/lib/stages.ts`), `speedSummary` (`src/app/lib/speed.ts`), `errorText`, `isPlayInterruption` and
  `wavSizeProblem` (`src/app/lib/failures.ts`), `STATUS_STYLE` (`src/app/lib/frameStatus.ts`).
- **`decodeRecordingWithAudio`**: new codec entry point for the worker. Same inputs as `decodeRecording`; returns the
  report plus the mono samples it decoded.

## Bug Details

### Bug Condition

The defects have different inputs (a duration to draw, a WAV to parse, a call, a CLI invocation, a worker request, a
user action), so the bug condition is the union of one condition per item. I1 and I2 are not triggered by an input;
their acceptance checks are Properties 21 and 22.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X, one use of TapeShift: a time axis to draw, an encodeFile or decodeRecording call,
         a CLI invocation, a worker request, or a user action in the web app
  OUTPUT: boolean

  RETURN C1(X) OR C2(X) OR C3(X) OR C4(X) OR C5(X) OR C6(X) OR C7(X)
         OR C8(X) OR C9(X) OR C10(X) OR C_I3(X)
END FUNCTION

FUNCTION expectedBehavior(X, result)
  RETURN for every condition Cn with Cn(X) = TRUE: Pn(X, result)
END FUNCTION
```

#### Bug 1: zero-duration audio (1.1 to 1.3)

The views generate ticks with a step that is 0 for a 0 s duration and infinite for an infinite one, and for tiny
positive durations the loop is bounded by its `1e-9` tolerance instead of the duration. A zero-sample WAV reaches the
views with `durationSec = 0`. The decoder reports zero samples as silence.

```
FUNCTION C1(X)
  IF X is an axis draw with duration d and target n THEN
    RETURN NOT (isFinite(d) AND d >= 1 / 192000)       // shorter than one sample frame at the highest accepted rate
  IF X is a decode call (wav, options) THEN
    RETURN profileValidOrAbsent(options.profile) AND parses(wav) AND sampleFrames(wav) = 0
  IF X is a web-app load of wav (Recover from Tape, or Signal Lab Load WAV then Damage and decode) THEN
    RETURN parses(wav) AND sampleFrames(wav) = 0
  RETURN FALSE
END FUNCTION

FUNCTION P1(X, result)
  axis:   RETURN count(result.ticks) <= n + 1 AND every tick has a finite time and a finite position
                 AND drawing returns
  decode: RETURN result.status = 'failed' AND result.error.code = 'NO_SIGNAL'
                 AND result.error.detail = 'The WAV contains no audio samples.'
                 AND result.peakDbfs = undefined                  // no sample was measured (2.3)
                 AND result.file = undefined AND result.stoppedAt = 'demodulate'
  web:    RETURN the page answers within 5 s AND the banner reads "Not recovered" with the NO_SIGNAL
                 message and that detail AND no download is offered
END FUNCTION
```

Within C1 for axes, only 0, +Infinity and positive values below about `1e-9 × n` hang today; negative values, NaN and
-Infinity end at once with at most one tick at 0 s. The fix gives every value in C1 a bounded result. `sampleFrames`
uses the fixed header rules, so a WAV covered by Bug 4 is not counted here.

#### Bug 2: stage tracker (1.4 to 1.6)

```
FUNCTION C2(X)
  // 1.6 holds for every finished decode (no stop point exists); 1.4 and 1.5 hold for every
  // finished decode whose status is not 'recovered'
  RETURN X is a finished decode (a decodeRecording call, or a Recover from Tape result including an unlock)
END FUNCTION

FUNCTION P2(X, report, states)
  STAGES := [parse, demodulate, frames, container]
  k := index of report.stoppedAt in STAGES
  RETURN report.stoppedAt is the same for repeated decodes of the same input
     AND report.stoppedAt = last stage passed to onProgress, or 'complete' after 'container'
     AND (report.stoppedAt = 'complete') = (report.status = 'recovered')
     AND (report.status IN {needs-password, auth-failed} => report.stoppedAt = 'container')
     AND (report.status = 'failed' AND report.error.code IN TABLE_2_4 => report.stoppedAt = TABLE_2_4[code])
     AND states = IF report.status = 'recovered' THEN [done, done, done, done]
                  ELSE [done] * k ++ [IF status = 'needs-password' THEN waiting ELSE failed] ++ [not-reached] * (3 - k)
     AND every state is shown with its own icon and accessible text, not by colour alone
END FUNCTION

TABLE_2_4: WAV_INVALID, WAV_UNSUPPORTED, INPUT_TOO_LARGE -> parse;  NO_SIGNAL, NO_FRAMES -> demodulate;
           INSUFFICIENT_FRAMES -> frames;  CONTAINER_INVALID, UNSUPPORTED_VERSION, INTEGRITY_MISMATCH -> container.
           Codes outside the table map to the stage in which decoding stopped: INVALID_INPUT -> parse,
           CRYPTO_UNAVAILABLE -> container, any unlock error (including the worker's INTERNAL) -> container.
```

#### Bug 3: opposite-polarity channels (1.7)

```
FUNCTION C3(wav)
  IF NOT parses(wav) OR channels(wav) < 2 THEN RETURN FALSE
  FOR c := 0 TO N - 1: E[c] := SUM over sample frames i of value(i, c)^2       // N = channel count
  Emix := SUM over i of (SUM over c of value(i, c) / N)^2
  RETURN Emix < max(E) / (4 * N^2)                 // FALSE when a sum is NaN or infinite
END FUNCTION

FUNCTION P3(wav, parsed, report)
  c* := smallest c with E[c] = max(E)
  RETURN parsed.samples[i] = clampFinite(value(i, c*)) FOR every i
     AND parsed.info.decodedChannel = c*
     AND report.warnings contains a warning that names "channel c* + 1 of N" and the cancellation
     AND parseWav allocates no full-length buffer per channel
     AND (1.7 example) report.status = 'recovered' with the original bytes
     AND (peak of channel c* below -60 dBFS) the warning stays AND report.error.code = 'NO_SIGNAL'
         AND report.error.detail = 'The recording is silent.'                                   // 2.7, 3.10
END FUNCTION
```

With average mixing and no negative cross-correlation, `Emix >= max(E) / N²` (one active channel out of N reaches that
bound exactly). The threshold is a quarter of the bound (about 6 dB of margin; for stereo, the mix is more than 12 dB
below the strongest channel). Only anti-correlated channels can go below it. For stereo, a right channel equal to
`-g × left` triggers the rule for `0.5 < g < 2`. A silent WAV meets the rule only when its channels carry
anti-correlated non-zero samples; all-zero channels give `0 < 0`, which is false, so they stay with the average (3.5).

#### Bug 4: unfinalized header sizes (1.8, 1.9)

```
FUNCTION C4(wav)
  declaredEnd := min(len(wav), 8 + riffSize(wav))
  scan1 := the chunk scan from offset 12 while the next 8-byte header ends at or before declaredEnd;
           it stops at the 'data' header
  smallRiff := scan1 found no 'data' header AND declaredEnd < len(wav)
               AND scanning on to len(wav) finds both 'fmt ' and 'data'
  d := the 'data' header found by scan1, or by the continued scan when smallRiff
  zeroData := d exists AND d.size = 0 AND d.body < len(wav) AND NOT plausibleChunkHeader(wav, d.body)
  RETURN smallRiff OR zeroData
END FUNCTION

FUNCTION plausibleChunkHeader(wav, p)
  RETURN p + 8 <= len(wav) AND wav[p .. p+3] are all in 0x20 .. 0x7E
         AND u32le(wav, p + 4) <= len(wav) - (p + 8)
END FUNCTION

FUNCTION P4(wav, parsed, report)
  RETURN (smallRiff => chunks are read up to the 'data' header AND a RIFF-size warning is added)
     AND (zeroData => the sample bytes are wav[d.body .. len(wav)) AND a data-size warning is added)
     AND the 200 MiB, 600 s and MAX_AUDIO_FRAMES caps are checked on the derived length before allocating
     AND (data is the last chunk) parsed.samples equal those of the same WAV with finalized sizes
     AND (TapeShift recording) report.status = 'recovered' with the original bytes
END FUNCTION
```

A WAV whose `data` header comes before `fmt ` is not in C4: the scan stops at `data` and reports "Missing fmt chunk."
as today.

Residual ambiguity (owner decision: a plausible chunk header after an empty data chunk means the chunk is really
empty). A data size of 0 cannot say whether samples follow, so two cases stay ambiguous:
- Sample bytes that happen to look like a chunk header are read as an empty data chunk, and the decode reports "The WAV
  contains no audio samples.". For 16-bit PCM this needs the first two samples both between about +0.25 and +0.99 of
  full scale (all four bytes printable) and the next four bytes to form a size that fits in the file. TapeShift
  recordings start with 0.25 s of digital silence (zero bytes), so their own unfinalized headers are never misread.
- When a recorder appends a chunk (for example `LIST`) after samples whose size it never wrote, that chunk is read as a
  few samples at the end of the audio. They count as sample frames but do not affect decoding of the frames before them.

#### Bug 5: unmeasured speed (1.10)

```
FUNCTION C5(wav)
  RETURN decoding wav reaches the frames stage AND no leader estimate was accepted
         (none was found, or |measured / nominal - 1| > 0.12)
END FUNCTION

FUNCTION P5(report, signalReport, cliOutput)
  RETURN report.speedRatio = undefined AND report.leaderHz = undefined
     AND the symbol stream equals the unfixed decoder's (nominal speed assumed)
     AND signalReport.speed.value = 'Not measured'
     AND signalReport.speed.hint = 'no leader tone · nominal speed assumed'
     AND cliOutput contains 'speed not measured (no leader tone; nominal speed assumed)' and no 'speed x'
END FUNCTION
```

#### Bug 6: live seed in the Signal Lab result (1.11)

```
FUNCTION C6(session)
  RETURN session shows a damaged result produced by run r with seed s
         AND a control (seed input, preset or slider) changed after r without a new run
END FUNCTION

FUNCTION P6(card, r)
  RETURN card.seed = r.seed AND card.downloadName = 'damaged-seed' + r.seed + '.wav'
     AND every other value in the card comes from r
END FUNCTION
```

#### Bug 7: unknown profile id (1.12 to 1.14)

```
FUNCTION C7(X)
  IF X is an encodeFile or decodeRecording call THEN
    p := its profile option
    RETURN p is neither undefined nor null AND p is not one of the ids in PROFILE_LIST ('reliable', 'fast')
           // includes '' and prototype keys such as 'toString', '__proto__', 'constructor', 'hasOwnProperty'
  IF X is a CLI encode invocation THEN
    RETURN the arguments contain '--profile'
           AND (no argument follows it                                   // missing value
                OR the argument p after it is not 'reliable' or 'fast')  // includes "" and 'toString'
  RETURN FALSE
END FUNCTION

FUNCTION P7(X, outcome)
  encode: outcome rejects with TapeShiftError('INVALID_INPUT', 'Unknown profile "<p>". Valid profiles: reliable, fast.')
          AND buildContainer, Argon2id and modulation did not run
  decode: outcome.status = 'failed' AND outcome.error.code = 'INVALID_INPUT' AND the detail names p
          AND outcome.stoppedAt = 'parse' AND parseWav did not run (outcome.wav = undefined)
  CLI:    stderr names p, or says that the value of --profile is missing, and lists 'reliable, fast'
          AND the exit code is 1 AND the input file was not read AND no output file was written
END FUNCTION
```

Only no profile (Glossary) selects the default or auto-detection: `undefined` or `null` in the two codec calls, and an
absent `--profile` flag in the CLI. The empty string is an unknown id in all three places. The unfixed decoder
auto-detected for it through a truthiness test (1.13), and the unfixed CLI turned a missing value into `reliable`
(1.14).

#### Bug 8: unhandled asynchronous errors (1.15 to 1.20)

```
FUNCTION C8(action)
  RETURN action.kind IN {storeSampleFetch, storeFileRead, storeHash, recoverFileRead, recoveredFileHash,
                         labCleanDecode, labLoadWav, playerStart}
         AND (action failed OR (action.kind = labLoadWav AND action.file.size > 200 MiB))
END FUNCTION

FUNCTION P8(action, page)
  IF action.kind = playerStart AND the rejection is an AbortError THEN
    RETURN no message is shown AND no page error occurs           // the user's own pause interrupted play()
  RETURN a readable inline error is shown where the action was started
     AND the app causes no unhandled rejection and no console error
         (the browser's own "Failed to load resource" line for a failed fetch is allowed)
     AND no spinner keeps running
     AND (labCleanDecode => a completed damaged run is still shown)
     AND (labLoadWav over 200 MiB => the file is not read AND the message equals Recover from Tape's)
END FUNCTION
```

`storeFileRead` and `recoverFileRead` (`File.arrayBuffer()` rejecting) are not named in 1.15 to 1.19 but fall under the
general clauses 1.20 and 2.20.

#### Bug 9: colour-only frame status (1.21)

```
FUNCTION C9(frames)
  RETURN frames.length > 0                  // the frame map is rendered
END FUNCTION

FUNCTION P9(map)
  RETURN glyph(clean), glyph(corrected), glyph(rebuilt), glyph(lost) are pairwise different
     AND every cell with status s shows glyph(s) AND the legend entry of s shows glyph(s)
END FUNCTION
```

#### Bug 10: final symbol not sampled (1.22)

```
FUNCTION C10(X)
  // X: a decodeRecording call; the loop runs on the discriminator of each profile the decoder tries
  run the unfixed recoverSymbols loop on that discriminator
  k := number of symbols emitted; t := the next sampling instant when the loop exits
  RETURN k >= 1 AND k < cap AND N - 1 <= t AND t < N - 1 + T / 2          // half-window rule (Glossary)
         AND ( symbol k would be the final bit of a codeword whose first bit b = k - 1455 the decoder locates
               (after a sync match or at a predicted position)
                   // the last frame is lost: cuts from inside the final symbol to E + 3 (Reliable) or E + 2 (Fast)
             OR symbol k would directly follow a codeword at b = k - 1456 that the decoder decodes )
                   // that frame's SNR estimate misses its final bit: cuts up to about one symbol after E
END FUNCTION

FUNCTION P10(X, stream, report)
  // stream: the fixed recoverSymbols output on that discriminator; report: the fixed decode report
  RETURN stream.count = k + 1 AND stream.pos[k] = (M - 1) * stride
     AND stream symbols 0 .. k - 1 and stream.period equal the unfixed loop's
     AND (final bit) that codeword's frame is accepted only after the RS, CRC-32 and header checks; for an
         otherwise clean recording cut at E + 0 .. E + 3 (Reliable) or E + 0 .. E + 2 (Fast) it is 'clean'
         with rawBitErrors = 0; every other frame keeps its unfixed status, except that missing data frames
         change from 'lost' to 'rebuilt' when that frame decides the outcome
     AND (symbol after a codeword) the frame results, totals, status and error equal the unfixed decoder's,
         except that frame's snrDb and the report's snrDbEstimate
     AND the status differs from the unfixed one only when that frame decides the outcome (exactly P other
         frames lost); the unfixed status is then 'failed', and the fixed one is the result of the unchanged
         container checks: 'recovered' only after SHA-256 (and, for a protected recording, the GCM tag)
         verifies, 'needs-password' or 'auth-failed' for a protected recording without the right password,
         or 'failed' with a container error
END FUNCTION
```

The half-window rule is the rule of 2.22. For an otherwise clean recording whose audio ends at E + c (so N = E + c),
the measured lateness τ and T = 40 (Reliable) or 20 (Fast) samples split the cuts of 1.22 into the ranges below. The
decoded range of the second row was measured in the scratch experiment (see Examples), and the first cut without loss
(E + 4 Reliable, E + 3 Fast) during the design phase; the other boundaries are calculated, and the slow sweep measures
them.

| c, Reliable | c, Fast | Next symbol when the unfixed loop stops | In C10 | F | F′ |
| --- | --- | --- | --- | --- | --- |
| -40 to -17 | -20 to -8 | the final bit with less than half of its window in the audio, or an earlier bit | no | last frame lost | the same |
| -16 to +3 | -7 to +2 | the final bit | yes | last frame lost | last frame decoded after the RS, CRC-32 and header checks |
| +4 to +23 | +3 to +12 | the symbol after the codeword, with less than half of its window in the audio | no | last frame decoded | the same |
| +24 to +43 | +13 to +22 | the symbol after the codeword (the first alternating trailer bit, a space) | yes | that symbol is not sampled | that symbol is sampled; only the last frame's SNR estimate and the median may change |

From +44 (Reliable) and +23 (Fast) on, the audio ends more than about one symbol after E, outside 1.22, and the loop
samples the symbol after the codeword itself. In the rows marked "no", and for every cut outside 1.22, a symbol that F′
appends is the final bit of no codeword and is read by no SNR estimate (`frameSnrDb` reads only one symbol past a
codeword; `buildPreview` and `endSample` read only symbols that F already had). It can complete a position that the
predicted-position retry tries up to 6 bits off a codeword; the RS, CRC-32 and header checks reject that position as
they reject every misaligned try today, so the report is identical.

#### I3: double parse in the worker (1.25)

```
FUNCTION C_I3(request)
  RETURN request.op = 'decode'
END FUNCTION

FUNCTION P_I3(request, response)
  RETURN parseWav runs exactly once for the request
     AND response.view = view(the samples the decoder decoded) when the WAV parsed, ELSE null
     AND the response carries no sample buffer besides the view's peaks and spectrogram
END FUNCTION
```

### Examples

"Measured" means reproduced in Node or Chrome (by the owner before `bugfix.md`, or by scratch probes while writing
this design); "read" means established by reading the code; "calculated" is arithmetic.

| Item | Input | Unfixed result | Expected result |
| --- | --- | --- | --- |
| Bug 1 | `writeWav16(new Float32Array(0), 48000)` (44 bytes) dropped on Recover from Tape | Page freezes (measured in Chrome: `page.evaluate` no answer within 8 s). Report: `failed`, `NO_SIGNAL`, "The recording is silent.", progress `parse` only (measured); `peakDbfs` -Infinity (read) | Page responsive; `NO_SIGNAL` with "The WAV contains no audio samples.", stop point `demodulate`, no `peakDbfs`, no file |
| Bug 1 | 45-byte WAV whose data chunk holds 1 byte | Same report plus "data chunk ends with a partial sample frame." (measured) | Same as the row above; the warning stays |
| Bug 1 | Axis, d = 0, n = 13 | `niceStep(0, 13)` returns 0, the loop never advances (read) | No ticks |
| Bug 1 | Axis, d = 1e-12 (or 1e-20), n = 13 | Step 1e-13; about 10,000 iterations (1e-20: about 1e12) (calculated) | No ticks (the old loop would exceed n + 1) |
| Bug 1 | Axis, d = +Infinity | Step +Infinity; t stays +Infinity and `t <= d + 1e-9` stays true (read) | No ticks |
| Bug 2 | 2 s, 1800 Hz tone on Recover from Tape | Four check marks next to "Not recovered" (measured in Chrome); report `NO_FRAMES` (measured) | Read WAV done, Demodulate tones failed, the other two not reached |
| Bug 2 | Protected recording, no password; then a wrong password | "Verify SHA-256" shown done (read) | First three done; Verify "waiting for the password", then failed |
| Bug 3 | 600-byte Reliable recording as 16-bit stereo, right = -left | `NO_SIGNAL`, "The recording is silent.", peak -Infinity dBFS (measured) | Channel 1 decoded alone, cancellation warning, recovered and verified |
| Bug 4 | Same recording with data size field 0 | `NO_SIGNAL`, silent, no warning (measured) | Bytes after the data header used as samples, warning, recovered |
| Bug 4 | RIFF size 0; RIFF size 20; RIFF size 0 and data size 0 | `WAV_INVALID` "Missing fmt chunk."; "Missing data chunk."; "Missing fmt chunk." (measured) | Chunks read to the end of the file, warning(s), recovered |
| Bug 5 | Recording with leader and trailer trimmed | Recovered, `speedRatio` 1, `leaderHz` unset (measured); UI "0.00 %" with "no leader found", CLI "speed x1.0000  leader - Hz" (read) | Both fields unset; UI "Not measured", "no leader tone · nominal speed assumed"; CLI "speed not measured (no leader tone; nominal speed assumed)" |
| Bug 5 | Signal Lab preset "Heavy hiss (3 dB SNR)", Fast profile, seeds 1 to 3 | Recovered with `speedRatio` 1 and no `leaderHz`: the 3 dB noise breaks the leader run, so the result card shows "0.00 %" (measured) | Same recovery; speed "Not measured" |
| Bug 6 | Run with seed 7, then type 8 in the seed input | "Seed" shows 8, download named `damaged-seed8.wav` (read) | Seed 7, `damaged-seed7.wav` |
| Bug 7 | `encodeFile(…, { profile: 'turbo' })` | `TypeError` "Cannot read properties of undefined (reading 'code')" (measured) | `TapeShiftError` `INVALID_INPUT`: `Unknown profile "turbo". Valid profiles: reliable, fast.` |
| Bug 7 | `profile: 'toString'` (also `__proto__`, `constructor`, `hasOwnProperty`) | No error: a 44-byte WAV with zero samples, `stats.profile` undefined, duration 0 (measured). CLI `--profile toString` writes that file, prints "profile undefined (undefined Bd)" and exits 0 (measured) | Same `INVALID_INPUT`; the CLI exits 1 and writes nothing |
| Bug 7 | `decodeRecording(valid WAV, { profile: 'turbo' })` | `WAV_UNSUPPORTED`, "Sample rate is too low for the TapeShift tones." (measured) | `INVALID_INPUT`, detail names "turbo", stop point `parse` |
| Bug 7 | `profile: ''` in `encodeFile`; in `decodeRecording` with a valid WAV | Encode: `PROFILES['']` is undefined, so the same `TypeError`. Decode: the truthiness test auto-detects and the WAV decodes as if no profile were given (read) | `INVALID_INPUT` naming `""` in both; the decoder stops at `parse` |
| Bug 7 | `npm run tapeshift -- encode f.bin out.wav --profile` (no value) | `flag()` returns undefined, `?? 'reliable'` applies, the CLI writes a Reliable WAV and exits 0 (read) | "Missing value for --profile. Valid profiles: reliable, fast." on stderr, exit 1, no output file |
| Bug 8 | Store sample fetch returns 404; no `crypto.subtle` in the page; Lab clean decode rejects; Lab Load WAV of 300 MiB; `play()` rejects | Unhandled rejection and no message; spinner never stops; the 300 MiB file is read (read) | Inline message at the action, no page error, no spinner |
| Bug 9 | Frame map with clean, corrected and rebuilt frames | Told apart by fill colour only (read) | Check mark, dot, circular arrow and cross in cells and legend |
| Bug 10 | 2,048-byte recording cut at E + 0 to E + 3 (Reliable) or E + 0 to E + 2 (Fast) | Last parity frame lost; first clean cut is E + 4 (Reliable) and E + 3 (Fast) (measured) | Last frame clean with 0 raw bit errors |
| Bug 10 | Same recording cut inside the final symbol, E - 16 to E - 1 (Reliable) or E - 7 to E - 1 (Fast) | Last parity frame lost: the loop stops without sampling the final bit for every cut up to E + 3 or E + 2 (read) | Last frame decoded after the RS, CRC-32 and header checks (scratch experiment: E - 16 corrected with 1 raw bit error, the rest clean) |
| Bug 10 | Same recording cut E + 24 to E + 43 (Reliable) or E + 13 to E + 22 (Fast), between about half a symbol and one symbol after E (calculated from τ) | Last frame decodes, but the symbol after its codeword is not sampled, so its SNR estimate cannot use the codeword's final bit (read) | That symbol is sampled; only the last frame's SNR estimate and the median SNR estimate may change (none changed in the scratch experiment) |
| I3 | Decode request for a 599 s, 48 kHz WAV | Two parses; the second Float32 copy is about 110 MiB (calculated); `decodeRecording` alone took 3.6 s and raised maxRSS from 228 to 716 MiB (measured by the owner) | One parse; peak memory before and after measured and recorded |

A scratch experiment while writing this design applied the proposed Bug 10 change to a copy of the codec (not
committed). Measured: the last frame was decoded for cuts E - 16 to E + 3 (Reliable; E - 16 corrected by RS with 1 raw
bit error, the rest clean with 0) and E - 7 to E + 2 (Fast, all clean). Full reports (statuses, positions, SNR, period,
recovered bytes) were identical to the unfixed decoder for every later cut up to E + 1.5 symbols (including the cuts
where the symbol after the codeword is now sampled), for all 48 preset
runs (8 presets x 3 seeds x 2 profiles) and for both bundled sample recordings. The implementation must measure this
again; these numbers only justify the design.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- Format v1 is unchanged (on-air, frame and container layouts, no version bump); recovered files keep identical bytes
  and the sanitized name after SHA-256 verification (3.1).
- Encoding the same file, name, MIME type and profile twice without a password gives identical WAV bytes; the same
  impairment settings and seed give identical damaged audio (3.2).
- The existing fast and slow Vitest suites, the 6 existing Playwright journeys (zero console errors) and the Signal
  Lab presets pass with their asserted outcomes; the conclusions of `docs/robustness-report.md` hold (3.3).
- A file is returned only when its SHA-256 (and the GCM tag when encrypted) verifies; partial results stay partial
  (3.4).
- Mono WAVs, and multi-channel WAVs outside the cancellation rule (including identical and uncorrelated channels, and
  silent channels that are not anti-correlated), decode the plain average with the same samples, warnings and outcome
  (3.5).
- A data chunk shorter than its non-zero declared size decodes the samples present with the existing truncation
  warning (3.6).
- When the declared RIFF range contains the `fmt ` and `data` headers and the data size is non-zero, the parser finds
  the same chunks, data length and header warnings, including "RIFF size is larger than the file (file may be
  truncated)." (3.7).
- Inputs over a cap (200 MiB, 600 s, `MAX_AUDIO_FRAMES`) are rejected with `INPUT_TOO_LARGE` before sample buffers are
  allocated, also when the length comes from an unfinalized header (3.8).
- `parseWav` and the frame and container parsers return a value or throw a `TapeShiftError`, never another exception
  (3.9).
- A WAV with at least one sample frame and a peak below -60 dBFS reports `NO_SIGNAL` with "The recording is silent."
  (3.10).
- Inputs outside every bug condition get the same status, error code, message and detail (3.11).
- Recordings with at least about one symbol of audio after the last codeword, which lie outside the condition of 1.22
  (every encoder output does; measured: 0.463 s for Reliable and 0.457 s for Fast follow the last codeword), keep the
  same frame statuses, raw bit error counts and recovered file, including zero raw bit errors on the clean test
  recordings and the bundled clean sample (3.12).
- A measured and accepted leader keeps the same speed correction, the same percentage and leader frequency in the web
  app and the same ratio and frequency in the CLI (3.13).
- `reliable`, `fast` or no profile behave as today: Reliable by default for encoding, auto-detection for decoding
  (3.14). No profile means an omitted, `undefined` or `null` option, or no `--profile` flag in the CLI; `''` and a
  `--profile` flag without a value are unknown profile ids (Bug 7).
- A recovered decode, also after a successful unlock, shows all four stages done and the same "Recovered and verified"
  banner (3.15). A decode in progress shows earlier stages done and the active stage with a spinner (3.16).
- Waveform and spectrogram views of audio with at least one sample frame draw the same ticks and labels (3.17).
- A completed Signal Lab run shows its seed and names its download `damaged-seed<seed>.wav` (3.18).
- Successful asynchronous actions behave as today; Recover from Tape keeps its messages for a failed sample load and for
  files over 200 MiB (3.19).
- Frame map cells keep their aria-label and title, data frames stay squares, parity frames circles, and the legend
  keeps per-status counts (3.20).
- `decodeRecording()` takes only the WAV bytes and the existing options and reads no encoder state, globals, storage
  or caches; the worker keeps no state between requests (3.21). The worker returns the same view for WAVs outside Bugs
  3 and 4 and no view when the WAV cannot be parsed (3.22).
- The codec depends at runtime only on `fflate` and `hash-wasm`, imports nothing from `src/app` or `src/worker`, uses
  no DOM API besides Web Crypto and throws only `TapeShiftError` with stable codes (3.23).
- The fast suite stays quick enough for the on-save hooks; slow sweeps live only in `*.slow.test.ts` (3.24).
- Counts, timings and memory figures in `docs/verification.md` and `README.md` are measured, estimates labelled, and
  updated after this work (3.25). Parts of `.kiro/specs/audio-codec/design.md` that already match the code keep their
  wording (3.26).

**Scope:**
All inputs that do not satisfy `isBugCondition` are unaffected by this fix. This includes:
- every encoder output, and every damaged copy produced by the Signal Lab presets except the three runs that fall under
  C5 (Heavy hiss, Fast profile, seeds 1 to 3, measured): they are mono, have finalized headers and about 0.46 s of
  trailer and silence after the last codeword (measured: 0.463 s Reliable, 0.457 s Fast);
- WAVs from other tools that the parser already reads: 8 to 32-bit PCM, 32 and 64-bit float, WAVE_FORMAT_EXTENSIBLE,
  extra chunks before `fmt `, truncated data, mono or non-cancelling multi-channel;
- calls with `reliable`, `fast` or no profile, and CLI encodes with `--profile reliable`, `--profile fast` or no
  `--profile` flag;
- recovered decodes and decodes in progress, as far as the stage tracker is concerned;
- views of audio with at least one sample frame;
- asynchronous actions that succeed.

**Behaviour changes that come with the fixes (reviewed):** every item below lies inside a bug condition and is
required by the `bugfix.md` clauses named in brackets, so no preservation clause covers it.

1. Silent and zero-sample decodes now report the `demodulate` progress stage before failing, because 2.4 assigns
   `NO_SIGNAL` to "Demodulate tones". Code, message and detail of silent recordings are unchanged (3.10). [C2; 1.6,
   2.6]
2. The empty string is an unknown profile id everywhere: `encodeFile` and `decodeRecording` reject `profile: ''` with
   `INVALID_INPUT`, and the CLI rejects `--profile ""` and a `--profile` flag without a value instead of encoding with
   Reliable. The unfixed decoder auto-detected for the empty string through a truthiness test; no caller in the
   repository passes it. [C7; 1.12 to 1.14, 2.12 to 2.14, 3.14]
3. Bug 10's half-window rule also decodes a last codeword when the audio ends inside its final symbol with at least
   about half of the window present (scratch experiment: E - 16 to E - 1 Reliable, E - 7 to E - 1 Fast). The frame is
   still accepted only after RS, CRC-32 and header checks. A decode status can change only when that frame decides the
   outcome (exactly P other frames lost), and then only from `failed` to the result of the unchanged container checks:
   a SHA-256-verified recovery (with the GCM tag verified for a protected recording), or `needs-password` or
   `auth-failed` for a protected recording decoded without the right password. [C10; 1.22, 2.22]
4. When the audio ends between about half a symbol and about one symbol after a codeword's end sample (calculated:
   E + 24 to E + 43 Reliable, E + 13 to E + 22 Fast), the appended symbol is the one after that codeword. It cannot
   complete or create a frame (a frame needs 1,456 further bits after its sync word), but the per-frame SNR estimator,
   which uses a symbol only when both neighbours carry the same bit, can now count the codeword's final bit. That
   frame's estimate, and with it the report's median SNR estimate, may shift; both are labelled estimates. In the
   scratch experiment no report changed at these cuts, and no preset or sample recording changed. [C10; 1.22, 2.22]
5. A report for a WAV without samples leaves `peakDbfs` unset (it was -Infinity although nothing was measured). [C1;
   1.3, 2.3]
6. The decoder branch that returned `WAV_UNSUPPORTED` "Sample rate is too low for the TapeShift tones." is removed. Only
   an unknown profile id could reach it, and that is now rejected first. Without a profile, `rankProfiles` always
   keeps Reliable because its 2400 Hz mark is below 0.45 x 8000 Hz. [C7; 1.13, 2.13]
7. A silent multi-channel WAV with anti-correlated channels gets the cancellation warning and still fails with
   `NO_SIGNAL`, "The recording is silent.". [C3; 2.7, 3.5]

## Hypothesized Root Cause

Every cause below was confirmed by reproduction (marked measured) or by reading the code. Line numbers refer to commit
`b7ce9b3`.

1. **Bug 1: unbounded tick loop and a misleading silence check.**
   - `niceStep` (`src/app/components/useCanvas.ts:31`) computes `10^floor(log10(range / target))`. For range 0 this is
     `10^-Infinity = 0` and the function returns 0; for range +Infinity it returns +Infinity.
   - `WaveformView.tsx:91` and `SpectrogramView.tsx:104` loop `for (t = 0; t <= d + 1e-9; t += step)`. A step of 0
     never advances; with a step of +Infinity, t becomes +Infinity and `Infinity <= Infinity + 1e-9` stays true; for
     0 < d much smaller than 1e-9 the tolerance, not d, bounds the loop at about `1e-9 / step` iterations.
   - The worker's `view()` (`codec.worker.ts`) returns `durationSec = 0` for a zero-frame WAV, and `DecodeResult.tsx:223`
     and `LabPage.tsx` draw views for every status, so a zero-sample WAV always reaches the loop.
   - `decoder.ts:334` tests `peak < 0.001`; with no samples the peak is 0, so the silence detail is reported.
2. **Bug 2: the tracker has no source of truth.** `RecoverPage.tsx:125` sets `doneStage = result ? true : i <
   stageIndex`, so any finished result marks all four stages done. `DecodeReport` has no stage field, and the progress
   events cannot stand in for one: the silence check (`decoder.ts:334`) returns before `onProgress('demodulate')`
   (`decoder.ts:336`).
3. **Bug 3: averaging is the only mixing rule.** `wav.ts:153` stores `acc / channels`. With right = -left the sum is
   exactly 0 in every frame, the peak is 0 and the silence branch fires (measured).
4. **Bug 4: header sizes are trusted.** `wav.ts:72` bounds the chunk scan by `min(file length, 8 + RIFF size)`, so a
   too-small RIFF size hides `fmt ` or `data`. `wav.ts:99` takes a data size of 0 literally (measured).
5. **Bug 5: a default is reported as a measurement.** `decoder.ts:355` sets `speedRatio = best.speed`, which is 1 when
   no leader was accepted, in a field documented as "measured from the leader tone" (`decoder.ts:66`).
   `DecodeResult.tsx:196` formats any truthy ratio as a percentage, and `scripts/cli.ts:55` prints
   `(r.speedRatio ?? 1).toFixed(4)`. The other consumers are `scripts/bench.ts:83`, which already prints "-" for a
   missing ratio, and `robustness.slow.test.ts:64`, which asserts a measured ratio.
6. **Bug 6: live state in a result card.** `LabPage.tsx:364` and `LabPage.tsx:377` read the `seed` state;
   `setDamagedFor` (`LabPage.tsx:212`) stores only the source and the response.
7. **Bug 7: the profile id indexes an object.** `encoder.ts:100` evaluates `PROFILES[options.profile ?? 'reliable']`.
   An unknown id gives `undefined` and a `TypeError` at `profile.code`. A prototype key (`toString`, `__proto__`,
   `constructor`, `hasOwnProperty`) gives an `Object.prototype` member, so encoding "succeeds" with a 44-byte,
   zero-sample WAV (measured). `decoder.ts:338` tests `options.profile` for truthiness, so `''` auto-detects; any
   other unknown id filters `PROFILE_LIST` to an empty list and `decoder.ts:339` blames the sample rate.
   `scripts/cli.ts:33` casts the flag to `ProfileId` after the input file has been read (`scripts/cli.ts:32`), and
   `flag()` (`scripts/cli.ts:15`) returns `undefined` both for an absent flag and for `--profile` as the last
   argument, so `?? 'reliable'` turns a missing value into the default. An `in` check or
   `PROFILES[id] !== undefined` would still accept prototype keys, so validation must compare against the ids in
   `PROFILE_LIST`.
8. **Bug 8: promises without a rejection path.**
   - `StorePage.tsx:132`: sample buttons await `fetchSample` and `load` without a catch; `load` hashes at
     `StorePage.tsx:67`.
   - `StorePage.tsx:76` and `RecoverPage.tsx:79`: `f.arrayBuffer()` inside handlers that `Dropzone` calls without
     awaiting.
   - `format.ts:31`: `crypto.subtle.digest` without a guard; used by `StorePage` and by `DecodeResult.tsx:112`, whose
     effect has no rejection handler.
   - `LabPage.tsx:180`: the clean decode `.then` has no rejection handler; `LabPage.tsx:359` renders results only when
     both `damaged` and `clean` exist.
   - `LabPage.tsx:256`: no size check and an unguarded read. Recover from Tape's check lives in a local constant
     (`RecoverPage.tsx:17`) with its message inline.
   - `AudioPlayer.tsx:95`: `await el.play()` without a catch; `AudioPlayer.tsx:45` ignores the `ctx.close()` promise on
     unmount.
9. **Bug 9: colour-only styles.** `FrameMap.tsx:5` defines only colour classes per status and the legend
   (`FrameMap.tsx:57`) draws colour dots. Only lost cells have a second cue, a dashed border.
10. **Bug 10: the loop stops one symbol early.** Three facts combine (measured):
    - `demodulator.ts:277` runs `while (t < N - 1 && k < cap)`, so an instant at or past the last sample is never
      sampled.
    - The Gardner loop settles τ = +3.7 (Reliable) and +2.1 (Fast) samples after the last sample of each symbol, so
      the final codeword bit is sampled near `E + 2.7` and `E + 1.1`. That is at or past `N - 1` for cuts up to
      `E + 3` and `E + 2`, the failing ranges measured for 1.22, and for every cut inside the final symbol. For the
      same reason the symbol after the codeword, sampled near `E + 2.7 + T` and `E + 1.1 + T`, is skipped for cuts up
      to about one symbol after E.
    - `interp()` (`demodulator.ts:155`) returns 0 when `i + 1 >= length`, so an instant exactly on the last stored
      discriminator value reads as silence.

    A fourth fact, read from the code, explains the third case of 1.22: `frameSnrDb` (`decoder.ts:258`) uses a symbol
    only when both of its neighbours exist and carry the same bit, so while the symbol after a codeword is missing,
    the codeword's final bit cannot count in that frame's SNR estimate.

    The lateness itself is harmless: the window still covers more than 90 % of the symbol. Changing the loop's steady
    state would move every symbol and break 3.12, so the fix handles only the end of the audio.
11. **I1:** `decoder.ts`, `demodulator.ts`, `modulator.ts`, `analysis.ts`, `gf256.ts` and `bytes.ts` have no colocated
    test file. Some are exercised indirectly (`reed-solomon.test.ts` checks a few GF(2^8) identities, `crc32.test.ts`
    checks `ByteReader`/`ByteWriter` round trips, the round-trip tests drive the modem).
12. **I2:** `.kiro/specs/audio-codec/design.md` was written before the DSP review and the security review changed the
    code; the drift is listed item by item in 1.24.
13. **I3:** `codec.worker.ts:65` calls `decodeRecording(req.wav)` and `codec.worker.ts:71` calls `parseWav(req.wav)`
    again for the view.

## Correctness Properties

Property 1: Bug Condition - Bounded time-axis ticks

_For any_ duration value d (including 0, negative values, NaN, plus and minus Infinity and positive values below one
sample frame) and any target tick count n from 2 to 1000, `timeTicks(d, n)` SHALL return at most n + 1 ticks, each with
a finite time and a finite position, and both views SHALL finish drawing; `niceStep` SHALL return a positive finite
step for every pair of numbers, equal to the unfixed value whenever that value was positive and finite.

**Validates: Requirements 2.1, 2.2**

Property 2: Preservation - Identical ticks for real audio durations

_For any_ finite duration of at least 1/192,000 s and any target tick count n from 2 to 1000, `timeTicks` SHALL return
the same tick times, labels and pixel positions as the unfixed drawing loop of both views.

**Validates: Requirements 3.17**

Property 3: Bug Condition - Honest result for audio without samples

_For any_ WAV that parses to zero sample frames and is decoded with a valid or absent profile, `decodeRecording` SHALL
return status `failed`, code `NO_SIGNAL`, detail "The WAV contains no audio samples.", no peak level (`peakDbfs`
unset), no file and stop point `demodulate`; loading such a WAV in Recover from Tape, or in Signal Lab with Load WAV followed by Damage and decode,
SHALL leave the page responsive and show that failure.

**Validates: Requirements 2.1, 2.3**

Property 4: Bug Condition - The report and the tracker say where decoding stopped

_For any_ finished decode, the report SHALL carry `stoppedAt`, equal to the last stage passed to `onProgress` (or
`complete`, exactly when the status is `recovered`), consistent with TABLE_2_4 and 2.5 and identical for repeated
decodes of the same input; and for any status, any stop point and any error code (including codes the codec does not
define), `decodeStageStates` SHALL mark the stages before the stop point done, the stop point failed (waiting for the
password for `needs-password`) and the later stages not reached, SHALL mark "Verify SHA-256" done only for
`recovered`, and SHALL give each state its own icon and accessible text.

**Validates: Requirements 2.4, 2.5, 2.6**

Property 5: Preservation - Recovered and in-progress stage display

_For any_ recovered decode, including one completed by a successful unlock, the tracker SHALL show all four stages done
next to the same banner, and for any stage reported while a decode runs it SHALL show the earlier stages done and that
stage with a spinner; adding `stoppedAt` SHALL change no other report field.

**Validates: Requirements 3.15, 3.16**

Property 6: Bug Condition - Cancelling channels are decoded from the strongest channel

_For any_ multi-channel WAV whose averaged mix energy is below 1/(4N²) of its strongest channel's energy, `parseWav`
SHALL return that channel's samples (the lowest index on ties), set `decodedChannel`, add a warning that names the
channel and the cancellation, and allocate no full-length buffer per channel; a TapeShift recording stored as stereo
with one channel negated SHALL decode to the verified file, and a silent WAV (peak below -60 dBFS) whose channels
cancel this way SHALL keep the warning and still fail with `NO_SIGNAL` and "The recording is silent.".

**Validates: Requirements 2.7**

Property 7: Bug Condition - Unfinalized RIFF and data sizes

_For any_ valid recording whose RIFF size is too small to cover its `fmt ` or `data` header, or whose data size is 0
with sample bytes after the header that do not form a plausible chunk header, `parseWav` SHALL read the chunks to the
end of the file, use the remaining bytes as samples within every cap and add the matching warning, and decoding SHALL
return the same samples and the same recovered file as the finalized WAV; and _for any_ byte array, the parser SHALL
return a value or throw only a `TapeShiftError`.

**Validates: Requirements 2.8, 2.9, 3.8, 3.9**

Property 8: Preservation - WAV parsing outside Bugs 3 and 4

_For any_ WAV outside the conditions of Properties 6 and 7 (mono; multi-channel without cancellation, including
identical, non-negatively scaled and independent channels, and silent channels that are not anti-correlated; a
declared RIFF range that contains both chunk
headers with a non-zero data size, also when that data is truncated), `parseWav` SHALL return bit-identical samples
and identical info and warnings to the unfixed parser, or throw the same code and message.

**Validates: Requirements 3.5, 3.6, 3.7, 3.8, 3.9**

Property 9: Bug Condition - Unmeasured speed is reported as not measured

_For any_ recording that decodes to frames without an accepted leader, the report SHALL leave `speedRatio` and
`leaderHz` unset while demodulation uses nominal speed, the signal report SHALL show "Not measured" with a
nominal-speed note and no percentage, and the CLI SHALL print that the speed was not measured, with no ratio.

**Validates: Requirements 2.10**

Property 10: Preservation - Measured speed is unchanged

_For any_ recording with an accepted leader, the report SHALL contain the same `speedRatio` (including the snap to 1
within ±0.001) and `leaderHz` as the unfixed decoder, and the web app and the CLI SHALL show the same text as before.

**Validates: Requirements 3.13**

Property 11: Bug Condition - Signal Lab results keep the seed that produced them

_For any_ completed Damage and decode run with seed s, followed by any change to the seed input or another control
without a new run, the result card SHALL show seed s and name the download `damaged-seed<s>.wav`, with every other card
value taken from that run.

**Validates: Requirements 2.11, 3.18**

Property 12: Bug Condition - Unknown profile ids are rejected

_For any_ profile value other than `undefined`, `null`, `reliable` and `fast` (including the empty string and prototype
keys such as `toString`, `__proto__`, `constructor` and `hasOwnProperty`), `encodeFile` SHALL reject with a
`TapeShiftError` `INVALID_INPUT` naming the value before any key derivation or audio generation, and `decodeRecording`
SHALL return `failed` with `INVALID_INPUT`, a detail naming the value and stop point `parse` whatever the WAV contains;
_for any_ CLI encode invocation whose `--profile` flag is followed by such a value (including `""` and `toString`) or
is the last argument with no value, the CLI SHALL print the value, or that the value is missing, together with the
valid profiles, and SHALL exit with code 1 without reading the input or writing a file. Only no profile (`undefined`
or `null`, or no `--profile` flag in the CLI) selects the default or auto-detection.

**Validates: Requirements 2.12, 2.13, 2.14**

Property 13: Preservation - Valid and absent profile ids

_For any_ file encoded with `reliable`, `fast` or no profile (an omitted, `undefined` or `null` option), encoding SHALL
produce the same WAV bytes as the unfixed code, with Reliable as the default, and the CLI encode command SHALL write
the same WAV as before with `--profile reliable`, `--profile fast` or no `--profile` flag; and _for any_ WAV outside
the other bug conditions decoded with `reliable`, `fast` or no profile, decoding SHALL give the same status, code,
message, detail and frame results as the unfixed code, with auto-detection when no profile is given.

**Validates: Requirements 3.2, 3.14**

Property 14: Bug Condition - Asynchronous failures are shown inline

_For any_ user-triggered asynchronous action in the web app that fails (sample fetch, file read, hashing without Web
Crypto, Signal Lab clean decode, Signal Lab Load WAV over 200 MiB, playback start), the page SHALL show a readable
inline error where the action started, SHALL cause no unhandled rejection and no app console error (the browser's own
network line for a failed fetch excepted), SHALL leave no spinner running and SHALL still show a completed damaged run
in Signal Lab; a play request interrupted by the user's own pause SHALL show nothing.

**Validates: Requirements 2.15, 2.16, 2.17, 2.18, 2.19, 2.20**

Property 15: Preservation - Successful asynchronous actions

_For any_ asynchronous action that succeeds (loading sample and user files, hashing, clean and damaged decodes,
playback), the web app SHALL behave as before, and Recover from Tape SHALL keep its existing messages for a failed
sample load and for files over 200 MiB.

**Validates: Requirements 3.19**

Property 16: Bug Condition - Frame status is not shown by colour alone

_For any_ non-empty list of frame reports, each of the four statuses SHALL have its own glyph, pairwise distinct and
shown in every cell of that status and in its legend entry, while every cell keeps its aria-label and title, data
frames stay squares, parity frames stay circles and the legend keeps its counts.

**Validates: Requirements 2.21, 3.20**

Property 17: Bug Condition - The final symbol is sampled

_For any_ discriminator on which the unfixed timing loop emits at least one symbol and then stops with its next
sampling instant at or past the last sample but less than half a symbol past it (the half-window rule), the fixed
`recoverSymbols` SHALL append exactly one symbol read at the last analysed sample and SHALL leave every earlier symbol
and the period unchanged. _For any_ recording in C10, whose audio ends less than about one symbol after its last
codeword's end sample E (including cuts inside the codeword's final symbol): when the appended symbol is the
codeword's final bit, the decoder SHALL accept that frame only after the Reed-Solomon, CRC-32 and header checks, and
SHALL decode it as clean with zero raw bit errors for an otherwise clean recording cut at E + 0 to E + 3 (Reliable) or
E + 0 to E + 2 (Fast); when it is the symbol after the codeword, only that frame's SNR estimate and the report's median
SNR estimate SHALL differ from the unfixed result. A decode status SHALL change only when that frame decides the
outcome (exactly P other frames lost), and then only from `failed` to the result of the unchanged container checks: a
file only after its SHA-256 (and, for a protected recording, the GCM tag) verifies, or `needs-password` or
`auth-failed` for a protected recording decoded without the right password.

**Validates: Requirements 2.22**

Property 18: Preservation - Symbols and decode results outside the bug conditions

_For any_ discriminator, the fixed `recoverSymbols` SHALL emit the same symbols (bits, soft values, positions,
amplitudes) and final period as the unfixed one, followed by at most one extra symbol; and _for any_ input outside the
bug conditions, in particular every encoder output (each has at least about one symbol of audio after its last
codeword, 3.12), every Signal Lab preset at seeds 1 to 3, both bundled sample recordings and the clean test corpus, the
decoder SHALL return the same status, code, message, detail, warnings, frame statuses, raw bit errors, corrected bytes,
SNR estimates and recovered bytes as the unfixed decoder, and a file only when SHA-256 (and the GCM tag) verify.

**Validates: Requirements 3.1, 3.4, 3.10, 3.11, 3.12**

Property 19: Bug Condition - One parse per worker decode request

_For any_ decode request, the worker SHALL call `parseWav` exactly once, SHALL build the view from the samples the
decoder decoded (equal to the unfixed view for WAVs outside Bugs 3 and 4, absent when the WAV cannot be parsed) and
SHALL post no sample buffer besides the view; the peak memory of a request on the 599 s, 48 kHz WAV SHALL be measured
before and after the change and recorded with its method.

**Validates: Requirements 2.25, 3.21, 3.22**

Property 20: Preservation - Format, determinism, boundaries and suites

_For any_ accepted file, the codec SHALL keep format v1, the byte-exact round trip and deterministic WAV output, SHALL
keep its runtime dependencies and boundaries (no imports from `src/app` or `src/worker`, no DOM API besides Web Crypto,
only `TapeShiftError` with stable codes), and the existing fast and slow suites, the six existing Playwright journeys
and the Signal Lab presets SHALL pass with their asserted outcomes.

**Validates: Requirements 3.1, 3.2, 3.3, 3.23**

Property 21: Improvement - Colocated fast unit tests

_For any_ of the modules `decoder.ts`, `demodulator.ts`, `modulator.ts`, `analysis.ts`, `gf256.ts` and `bytes.ts`, a
colocated `*.test.ts` file SHALL run in the fast project with fixed `mulberry32` seeds for random input, and all new
fast tests together SHALL add at most about 2 s to `npm run test:fast` (checked by measurement, not by a property-based
test).

**Validates: Requirements 2.23, 3.24**

Property 22: Improvement - Documents match the code and state measured numbers

_For any_ item listed in 1.24 and any behaviour added by Bugs 2, 3, 4, 5 and 10, `.kiro/specs/audio-codec/design.md`
SHALL describe what the code does while parts that already matched keep their wording, and `docs/verification.md` and
`README.md` SHALL state only newly measured counts, timings and memory figures (checked by review).

**Validates: Requirements 2.24, 3.25, 3.26**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct (it was confirmed for every item), the changes are as follows. Function
names are proposals; behaviour and constraints are binding.

#### Codec

**File**: `src/codec/profiles.ts`

**Functions**: new `isProfileId`, `profileById`

**Specific Changes**:
1. **Validation by id**: `isProfileId(value: unknown): value is ProfileId` and `profileById(value: unknown): Profile |
   undefined` compare `value` with the `id` of each entry in `PROFILE_LIST`. No object indexing, so prototype keys
   cannot match.
2. **Message helper**: `unknownProfileMessage(value: unknown)` returns
   `Unknown profile ${JSON.stringify(String(value).slice(0, 40))}. Valid profiles: reliable, fast.` (the list is built
   from `PROFILE_LIST`). `String()` handles non-strings and symbols; `JSON.stringify` quotes the value and escapes
   control characters before it reaches a terminal.

**File**: `src/codec/encoder.ts`

**Function**: `encodeFile`

**Specific Changes**:
1. **Validate first (Bug 7)**: the first statement resolves `options.profile ?? 'reliable'` with `profileById` and
   throws `TapeShiftError('INVALID_INPUT', unknownProfileMessage(id))` when it is undefined. This runs before
   `buildContainer`, so before Argon2id and modulation. `null` and `undefined` still mean Reliable; `''` is an
   unknown id like any other, because `??` does not replace it.

**File**: `src/codec/wav.ts`

**Function**: `parseWav`, `WavInfo`

**Specific Changes**:
1. **Two-phase chunk scan (Bug 4, 2.9)**: phase 1 is today's loop over `[12, min(len, 8 + riffSize))`, unchanged. If
   it ended because the next header did not fit, without a `data` chunk, while the file is longer than the declared
   range and the chunk limit is not used up, phase 2 continues from the same offset to the end of the file with the
   same loop body and the same 64-chunk counter, and adds the warning
   `RIFF size field (<riffSize> bytes) is smaller than the file; chunks were read up to the end of the file. The recorder probably did not finalize the header.`
   A `data` chunk found in phase 1 always ends the scan, so a `data` before `fmt ` still fails with "Missing fmt chunk.".
2. **Data size 0 (Bug 4, 2.8)**: when the data size field is 0, bytes follow the header and those bytes are not a
   plausible chunk header, `dataLen = len - body` and the warning
   `data chunk size field is 0, but <n> bytes follow its header; they were read as samples. The recorder probably did not finalize the header.`
   is added. With a plausible chunk header, or nothing after the header, the chunk is empty as today. The existing
   truncation rule for non-zero sizes is unchanged.
3. **Caps on derived lengths (3.8)**: no change in order. `frames = floor(dataLen / blockAlign)`, the 600 s check, the
   `MAX_AUDIO_FRAMES` check and the partial-frame warning already run on `dataLen` before `new Float32Array(frames)`;
   `bytes.length <= MAX_WAV_BYTES` is checked first as today.
4. **Cancellation check (Bug 3)**: mono keeps today's loop untouched. For two or more channels the same loop also
   accumulates `energy[c] += v * v` (a `Float64Array(channels)`, at most 8 entries) and `mixEnergy += s * s`, while it
   stores exactly today's value in `samples[i]`. After the loop, `best` is the first index with the largest energy. If
   `mixEnergy < energy[best] / (4 * channels * channels)` (false for NaN or Infinity), a second pass over the bytes
   overwrites `samples[i]` with `clampFinite(read(dataOff + i * blockAlign + best * bytesPerSample))`, sets
   `decodedChannel = best` and adds a warning such as
   `Channels cancel each other when mixed to mono (the mix is <x> dB below channel <best + 1>, or silent); decoded channel <best + 1> of <channels> on its own. One channel may be wired with inverted polarity.`
   Tests match `/cancel/i` and `channel <n> of <N>`, not the full sentence. No other full-length buffer is allocated.
5. **Additive info field**: `WavInfo.decodedChannel?: number`, the 0-based channel decoded on its own; absent for mono
   and for the average.

```
FUNCTION parseWav(bytes)                        // only the changed parts; everything else as today
  ... signature, size and RIFF/WAVE checks as today ...
  declaredEnd := 8 + u32le(bytes, 4)
  IF declaredEnd > len THEN warn('RIFF size is larger than the file (file may be truncated).')      // today
  state := scan(offset 12, end min(len, declaredEnd))                                              // today's loop
  IF state.data = none AND state.stoppedAtEnd AND min(len, declaredEnd) < len AND state.count < 64 THEN
    warn(RIFF_TOO_SMALL(u32le(bytes, 4)))
    state := scan(offset state.off, end len, counter state.count)                                  // same body
  ... 'Missing fmt chunk.' / 'Missing data chunk.' and fmt validation as today ...
  frames := floor(dataLen / blockAlign); caps as today; partial-frame warning as today
  samples := new Float32Array(frames)
  IF channels = 1 THEN today's loop
  ELSE
    energy := new Float64Array(channels); mixEnergy := 0
    FOR i: acc := 0; FOR c: v := read(i, c); acc += v; energy[c] += v * v
           s := acc / channels; mixEnergy += s * s; samples[i] := isFinite(s) ? clamp(s) : 0   // today's value
    best := first argmax(energy)
    IF mixEnergy < energy[best] / (4 * channels^2) THEN
      FOR i: x := read(i, best); samples[i] := isFinite(x) ? clamp(x) : 0
      decodedChannel := best; warn(CANCELLATION(best, channels, mixEnergy, energy[best]))
  RETURN { info (+ decodedChannel when set), samples }

INSIDE scan, for the 'data' chunk:
  dataOff := body
  IF size = 0 AND body < len AND NOT plausibleChunkHeader(bytes, body) THEN
    dataLen := len - body; warn(DATA_SIZE_ZERO(dataLen))
  ELSE IF body + size > len THEN today's truncation rule and warning
  ELSE dataLen := size
  stop the scan
```

**File**: `src/codec/demodulator.ts`

**Function**: `recoverSymbols`

**Specific Changes**:
1. **Final symbol (Bug 10)**: after the existing `while` loop, which is not changed, append one symbol when the loop
   emitted at least one symbol, there is room (`k < cap`) and its next instant satisfies `N - 1 <= t < N - 1 + T / 2`.
   The value is read directly at the last stored discriminator index `j = d.length - 1`, which is the last analysed
   sample `j * stride <= N - 1`: `y = amp[j] >= threshold ? d[j] : 0`, `pos = j * stride`, `amp = amp[j]`. The loop
   state (`T`, acquisition) is not updated, so `period` is unchanged.
2. **`interp()` stays as it is**, so every symbol the loop emits is bit-identical to today's (Property 18).
3. **Doc comment**: `SymbolStream.pos` notes that the last position may be the last analysed sample, when the audio
   ends less than half a symbol before the loop's next sampling instant (the half-window rule). That symbol can be a
   codeword's final bit or the symbol after a codeword.

```
// after the unchanged while loop
IF k >= 1 AND k < cap AND t >= N - 1 AND t < N - 1 + T / 2 AND d.length > 0 THEN
  j := d.length - 1
  y := amp[j] >= threshold ? d[j] : 0
  bits[k] := y > 0 ? 1 : 0; soft[k] := y; pos[k] := j * stride; ampOut[k] := amp[j]; k := k + 1
RETURN { bits, soft, pos, amp: ampOut, count: k, period: T }
```

**File**: `src/codec/decoder.ts`

**Functions**: `decodeRecording`, new `decodeRecordingWithAudio`, `DecodeReport`

**Specific Changes**:
1. **Stop point (Bug 2)**: `DecodeReport.stoppedAt: DecodeStage | 'complete'` (exported type alias
   `DecodeStopPoint`), required and initialised to `'parse'`. A local `enter(stage)` sets `report.stoppedAt = stage`
   and then calls `options.onProgress?.(stage)`; every current `onProgress` call goes through it. A recovered container
   sets `'complete'`. So the stop point always equals the last progress stage, and the fields of the report other than
   `stoppedAt` are unchanged by this item.
2. **Profile check before parsing (Bug 7)**: right after `enter('parse')`, a present profile that fails `isProfileId`
   returns `fail(report, 'INVALID_INPUT', unknownProfileMessage(profile))`; `parseWav` does not run. "Present" means
   not `undefined` and not `null`, so `''` is checked and rejected instead of auto-detected.
3. **Signal checks belong to demodulation (Bugs 1, 2)**: after parsing, the peak loop and `parseMs` stay where they are;
   `peakDbfs` is set only when there is at least one sample. Then `enter('demodulate')`, then
   `samples.length === 0` returns `NO_SIGNAL` with detail `The WAV contains no audio samples.`, then the unchanged
   `peak < 0.001` silence check. `tDemod` starts after the checks, so `demodMs` keeps its meaning.
4. **Candidate profiles**: `order = profile present ? [profileById(profile)] : rankProfiles(...)`; the unreachable
   `order.length === 0` branch (`decoder.ts:339`) is removed.
5. **Measured speed only (Bug 5)**: after frames are found, `speedRatio` and `leaderHz` are set together, only when
   `best.leaderHz !== undefined`, with the same values as today (including the snap of `speed` to 1 within ±0.001).
   Demodulation still uses `best.speed`, which is 1 without a leader. The doc comment says the field is absent when no
   leader was accepted and nominal speed was assumed.
6. **Entry point for the worker (I3)**: the body moves into `decodeRecordingWithAudio(wavBytes, options)`, which
   returns `{ report, audio }` with `audio = { samples, sampleRate }` once parsing succeeded and `null` otherwise
   (including an unknown profile). `decodeRecording(wavBytes, options)` returns `(await
   decodeRecordingWithAudio(...)).report`, so its contract, inputs and statelessness are unchanged. The decoder never
   writes to `samples`.

```
FUNCTION decodeRecordingWithAudio(wavBytes, options)
  report := { status: 'failed', stoppedAt: 'parse', warnings: [], ... }
  enter('parse')
  IF options.profile is present AND NOT isProfileId(options.profile) THEN
    RETURN { report: fail(report, INVALID_INPUT, unknownProfileMessage(options.profile)), audio: null }
  parsed := parseWav(wavBytes)  -- on TapeShiftError: RETURN { report: fail(report, code, message), audio: null }
  report.wav := info; warnings; IF samples.length > 0 THEN report.peakDbfs := ...; parseMs as today
  audio := { samples, sampleRate }
  enter('demodulate')
  IF samples.length = 0 THEN RETURN { report: fail(NO_SIGNAL, 'The WAV contains no audio samples.'), audio }
  IF peak < 0.001 THEN RETURN { report: fail(NO_SIGNAL, 'The recording is silent.'), audio }
  ... candidate order, attempts, NO_FRAMES / NO_SIGNAL as today ...
  enter('frames')
  report.profile := best.profile.id
  IF best.leaderHz is defined THEN report.speedRatio := best.speed; report.leaderHz := best.leaderHz
  ... frames, totals, preview, INSUFFICIENT_FRAMES as today ...
  enter('container')
  openContainer: recovered -> report.status := 'recovered'; report.stoppedAt := 'complete'
                 needs-password, auth-failed, failed -> as today (stoppedAt stays 'container')
  RETURN { report, audio }
```

**File**: `src/codec/index.ts`

**Specific Changes**:
1. **Additive exports**: `decodeRecordingWithAudio`, `type DecodedAudio`, `type DecodeStopPoint`, `isProfileId`,
   `unknownProfileMessage` (for the CLI) and `MAX_WAV_BYTES`. Nothing is removed.

#### Worker

**File**: `src/worker/view.ts` (new) and `src/worker/codec.worker.ts`

**Specific Changes**:
1. **Shared view builder**: `view(samples, sampleRate)` moves unchanged from `codec.worker.ts` into `view.ts`, so the
   worker and the memory measurement script build the same view.
2. **Single parse (I3)**: the decode op calls `decodeRecordingWithAudio` and builds the view from `audio` when it is not
   null; the separate `parseWav(req.wav)` call goes away. The message protocol is unchanged and no samples are posted.
   The `encode`, `unlock` and `impair` ops are unchanged.

#### CLI and scripts

**File**: `scripts/cli.ts`

**Specific Changes**:
1. **Profile check first (Bug 7)**: for `encode`, the `--profile` argument is checked before the input file is read.
   The check uses `args.indexOf('--profile')` instead of `flag()`, because `flag()` returns `undefined` both for an
   absent flag and for a missing value:
   - no `--profile` flag: `reliable`, as today (3.14);
   - `--profile reliable` or `--profile fast`: that profile, as today (3.14);
   - `--profile` as the last argument: prints
     `Missing value for --profile. Valid profiles: reliable, fast.` (the list built from `PROFILE_LIST`) to stderr and
     returns 1;
   - a following value that fails `isProfileId`, including `""` and prototype keys such as `toString`: prints
     `unknownProfileMessage(value)`, that is `Unknown profile "<value>". Valid profiles: reliable, fast.`, to stderr
     and returns 1.

   Neither error path reads the input file or writes the output file. `flag()` keeps its current behaviour for
   `--password-env`, which this spec does not change.
2. **Signal line (Bug 5)**: with a measured ratio the line is byte-identical to today
   (`speed x<ratio.toFixed(4)>  leader <hz.toFixed(1)> Hz`). Without one it reads
   `signal  profile <id>  speed not measured (no leader tone; nominal speed assumed)  SNR~<x> dB (estimate)`.

**File**: `scripts/bench.ts`

**Specific Changes**:
1. **No code change**: line 83 already prints "-" when `speedRatio` is absent, which after the fix also covers frames
   found without a leader. Every row of the report's speed table has a measured leader or a failed decode.

**File**: `scripts/capture-decode-baseline.ts` (new), `scripts/measure-decode-memory.ts` (new)

**Specific Changes**:
1. **Golden baseline**: builds the decode corpus (Testing Strategy) and writes
   `src/codec/__fixtures__/decode-baseline.json`. Run once on commit `b7ce9b3` before any fix.
2. **Memory measurement (I3)**: `prepare` writes the deterministic 599 s test WAV to `out/`; `run <mode>` measures one
   worker-equivalent decode request in a fresh process (method under Testing Strategy).

#### Web app

**File**: `src/app/lib/axis.ts` (new); `src/app/components/useCanvas.ts`, `WaveformView.tsx`, `SpectrogramView.tsx`

**Specific Changes**:
1. **`niceStep` moves to `axis.ts` (Bug 1)**. It computes today's value and returns it when it is positive and finite,
   and 1 otherwise (range 0, negative, NaN or infinite, an underflowing ratio, a step that overflows to Infinity).
2. **`timeTicks(durationSec, target)`** returns `Array<{ sec, frac, label }>`, where `frac = sec / durationSec`. It
   runs today's loop with today's label rule and returns an empty list when the loop would exceed n + 1 ticks.
3. **Views**: both views iterate over `timeTicks(...)`. WaveformView draws at `Math.round(tick.frac * w) + 0.5`,
   SpectrogramView at `LEFT + tick.frac * plotW`. These are the same floating-point operations as today's
   `(t / durationSec) * w`, so pixel positions are identical. `useCanvas.ts` keeps only the hook.

```
FUNCTION timeTicks(d, target)
  n := isFinite(target) ? clamp(floor(target), 1, 1000) : 1
  IF NOT (isFinite(d) AND d > 0) THEN RETURN []
  step := niceStep(d, n)                       // positive and finite for every input
  ticks := []
  FOR t := 0; t <= d + 1e-9; t := t + step DO   // today's loop and tolerance
    IF length(ticks) = n + 1 THEN RETURN []    // the unfixed loop would not have ended in bounds
    APPEND { sec: t, frac: t / d, label: (step < 1 ? t.toFixed(1) : Math.round(t)) + ' s' } TO ticks
  RETURN ticks
```

For every finite duration of at least 1/192,000 s and n up to 1000, the step is at least 5.2e-9 s, so
`(d + 1e-9) / step <= n + 0.2` and today's loop already ends within n + 1 ticks; the cap never fires there.

**File**: `src/app/lib/stages.ts` (new); `src/app/pages/RecoverPage.tsx`

**Specific Changes**:
1. **Stage states (Bug 2)**: `DECODE_STAGES` (the four ids and labels, moved from `RecoverPage`) and
   `decodeStageStates({ progress, report })`, which returns `{ id, label, state, stateText }` for each stage with state
   in `done | active | pending | failed | waiting | not-reached`. `pending` is today's look for stages not yet started
   while a decode runs; `not-reached` is used only after a decode finished. Accessible texts: done, in progress,
   pending, failed, waiting for the password, not reached.
2. **Rendering**: each `<li>` keeps the label and colour classes and gets a state icon (check, spinner, today's info
   icon, cross, lock, dash), a visually hidden state text, `data-state` and `aria-current="step"` for the active stage.
   No visible text is added, so the 390 px layout does not change.
3. **Unlock path**: success sets `stoppedAt: 'complete'` together with `status: 'recovered'`; any failure, including
   `AUTH_FAILED`, `CRYPTO_UNAVAILABLE` and the worker's `INTERNAL`, sets `stoppedAt: 'container'`.

```
FUNCTION decodeStageStates(progress, report)
  IF report != null THEN
    IF report.status = 'recovered' THEN RETURN [done, done, done, done]
    k := report.status IN {needs-password, auth-failed} ? 3 : indexOf(report.stoppedAt)
    IF k < 0 THEN k := 3                        // 'complete' or unknown with a non-recovered status
    RETURN [i < k ? done : i = k ? (report.status = 'needs-password' ? waiting : failed) : not-reached FOR i IN 0..3]
  j := indexOf(progress)                        // unknown progress names give -1
  RETURN [j >= 0 AND i < j ? done : i = j ? active : pending FOR i IN 0..3]
```

**File**: `src/app/lib/speed.ts` (new); `src/app/components/DecodeResult.tsx`

**Specific Changes**:
1. **Speed text (Bug 5)**: `speedSummary(report)` returns today's value and hint when `speedRatio` is defined
   (`((r - 1) * 100).toFixed(2) + ' %'` and `leader tone <hz.toFixed(1)> Hz`); `Not measured` with
   `no leader tone · nominal speed assumed` when frames were found (`profile` set) without a ratio; today's `-` and
   `no leader found` when no frames were found.
2. **Independent hash failure (Bug 8, 2.16)**: the hash effect gets a rejection handler that stores the error for that
   file; the recovered-file card then shows a warning note
   `The independent SHA-256 could not be computed in this browser: <reason>` in place of the comparison. The decoder's
   own verification is unaffected (a file exists only after it).
3. **Frame status meta**: `STATUS_STYLE` is imported from `src/app/lib/frameStatus.ts`.

**File**: `src/app/lib/failures.ts` (new); `src/app/lib/format.ts`; `StorePage.tsx`; `RecoverPage.tsx`; `LabPage.tsx`;
`AudioPlayer.tsx`

**Specific Changes**:
1. **Shared helpers (Bug 8)**: `errorText(e, fallback)` (the message of an `Error` or `CodecError`, else the fallback);
   `isPlayInterruption(e)` (true for an object whose `name` is `AbortError`); `WAV_TOO_LARGE_MESSAGE`, today's text
   "This file is larger than 200 MiB, which is far longer than any TapeShift recording."; and
   `wavSizeProblem(size)`, which returns that message when `size > MAX_WAV_BYTES` (imported from the codec index) and
   null otherwise.
2. **`sha256Hex` guard**: when `globalThis.crypto?.subtle` is missing, it throws an `Error` with
   `Secure cryptography (Web Crypto) is not available here, so SHA-256 cannot be computed. Open TapeShift over https or on localhost.`
3. **Store to Tape**: `load()` catches a hashing failure, clears the source and shows the message inline; the sample
   buttons catch `fetchSample` failures and show `errorText(e, 'Could not load <name>.')`, and report the demo event
   only on success; `onFile` catches a failed read and shows `Could not read “<name>”: <reason>`.
4. **Recover from Tape**: the drop handler uses `wavSizeProblem` (same message as today) and catches a failed read with
   the same `Could not read` text; the local `MAX_WAV` constant goes away.
5. **Signal Lab**: the clean decode gets a rejection handler that stores an error keyed by the source, and the source
   line shows `Clean decode failed: <reason>` instead of the spinner. Results render whenever a damaged result exists
   for the current source; without a clean result the "Clean copy" summary and the clean waveform show that message
   or "still decoding" in their place. Load WAV checks `wavSizeProblem` before reading and catches a failed read.
6. **Player**: `toggle` wraps `ctx.resume()` and `play()`; an AbortError is ignored, any other error shows
   `Playback could not start: <reason>` in a `role="alert"` line under the player, cleared on the next attempt and
   when the WAV changes. The unmount `ctx.close()` gets an empty rejection handler.

**File**: `src/app/pages/LabPage.tsx` (Bug 6)

**Specific Changes**:
1. **Run record**: `damagedFor` becomes `{ src, r, seed, settings }`, filled in `run()` from the `ImpairmentSettings`
   actually sent. The card reads the run record through one `damagedRun` value (`damagedFor` when its `src` is the
   current source): the "Seed" stat and `damaged-seed${damagedRun.seed}.wav` use the stored seed.

**File**: `src/app/lib/frameStatus.ts` (new); `src/app/components/FrameMap.tsx`; `src/app/components/ui.tsx`

**Specific Changes**:
1. **Glyphs (Bug 9)**: `STATUS_STYLE` moves to `frameStatus.ts` and gains `glyph`: clean `check`, corrected `dot`,
   rebuilt `refresh` (circular arrow), lost `x`. `ui.tsx` gains the icon paths `dot` (filled circle) and `minus` (used
   by the stage tracker).
2. **Cells and legend**: each cell renders its glyph centred and `aria-hidden` (dark on filled cells, rose on lost
   cells), with `data-status` on the button and `data-glyph` on the icon. Legend swatches show the same glyph inside a
   small box. aria-label, title, the square and round shapes, the dashed lost border and the counts stay.

#### Tests and configuration

**File**: `tsconfig.node.json`

**Specific Changes**:
1. **Type-check the new UI and worker tests**: add `src/app/lib/**/*.test.ts` and `src/worker/**/*.test.ts` to
   `include`. These tests may import only pure modules that do not use Vite-specific types (for example not
   `src/app/lib/samples.ts`). Vitest's fast project already includes `src/**/*.test.ts`.

**Files**: test-only modules under `src/codec/__fixtures__/`

**Specific Changes**:
1. **Frozen references**: `legacy-wav.ts` (the `parseWav` of `b7ce9b3`) and `legacy-timing.ts` (`recoverSymbols`,
   `findZeroCrossing` and `interp` of `b7ce9b3`), verbatim apart from import paths and names. The old tick loop and old
   `niceStep` live inside `src/app/lib/axis.test.ts`. A header comment marks each copy as frozen and test-only.
2. **WAV builder**: `wav-builder.ts`, a small multi-format WAV writer with the same logic as the `buildWav` helper in
   `wav.test.ts` (which stays as it is), used by the corpus and the new WAV property tests.
3. **Corpus builder**: `decode-corpus.ts` builds the golden-baseline corpus. It takes the bytes of
   `public/samples/field-notes.txt` as a parameter, so it needs no Node API and type-checks under both configs.
4. **Golden baseline**: `decode-baseline.json`, written by `scripts/capture-decode-baseline.ts` on `b7ce9b3`. Non-finite
   numbers (for example a peak of -Infinity dBFS) are stored as strings, because JSON has no Infinity.

#### Documentation

**File**: `.kiro/specs/audio-codec/design.md` (I2), then `docs/verification.md` and `README.md`. The edits are listed
under Testing Strategy, "Documentation checks".

## Testing Strategy

### Validation Approach

The strategy has two phases: first surface counterexamples that show each defect on the unfixed code F, then check that
the fixed code F′ satisfies the bug-condition properties and preserves everything else. F is represented by frozen
references and by a golden baseline captured from commit `b7ce9b3`, so preservation is checked against real old
behaviour rather than against expectations written from memory.

Order:
1. On `b7ce9b3`, before any fix: copy the frozen references, write `wav-builder.ts` and `decode-corpus.ts`, capture
   `decode-baseline.json`, and run the I3 memory measurement in `two-parse` mode (the true "before"). Moving `view()`
   into `src/worker/view.ts` is a pure move with no behaviour change; it may happen in this step so the measurement
   script can import it.
2. Write the exploration tests and confirm they fail on F. Commit them as `it.fails(...)` (Vitest) or with
   `test.fail()` (Playwright), so the PostTaskExec gate stays meaningful, and record the observed counterexamples in the
   task notes.
3. Implement the fixes. Each fix task turns its exploration tests into normal tests (an `it.fails` that starts passing
   turns red, which forces the switch) and adds the fix-checking and preservation tests.
4. Add the I1 unit tests, update the documents (I2), run the e2e journeys in the UI tasks, measure I3 "after", and
   update `docs/verification.md` and `README.md` with newly measured numbers.

| Item | Exploration test (fails on F) | Fix checking | Preservation checking |
| --- | --- | --- | --- |
| Bug 1 | `axis.test.ts`: the views' loop with the current `niceStep`, capped at 10,000 iterations, must stay within n + 1 ticks (counterexample d = 0); `decoder.test.ts`: zero-sample detail and no peak level; e2e: Recover and Lab with a bounded responsiveness check | Properties 1, 3 | Property 2 |
| Bug 2 | `decoder.test.ts`: `stoppedAt` is undefined; e2e: tone WAV shows four check marks | Property 4 | Property 5, golden baseline |
| Bug 3 | `wav.test.ts`: stereo with right = -left must decode (samples are all zero on F) | Property 6 | Property 8 |
| Bug 4 | `wav.test.ts`: data size 0 and RIFF size 0 / 20 must decode | Property 7 | Property 8 |
| Bug 5 | `decoder.test.ts`: leaderless recording must leave `speedRatio` unset (F gives 1); e2e and CLI text | Property 9 | Property 10, golden baseline |
| Bug 6 | e2e: change the seed after a run | Property 11 | Property 11 (the run's own seed) |
| Bug 7 | `encoder.test.ts`, `decoder.test.ts`: `turbo`, `toString`, `__proto__` and `''` must give `INVALID_INPUT`; `cli.slow.test.ts`: `--profile turbo`, `--profile toString` and `--profile` with no value must exit 1 without writing a file | Property 12 | Property 13 |
| Bug 8 | e2e: each failing action must show a message and cause no page error | Property 14 | Property 15, existing journeys |
| Bug 9 | `frameStatus.test.ts`: four distinct glyphs (none exist on F); e2e glyph check | Property 16 | Property 16 (labels, shapes, counts) |
| Bug 10 | `demodulator.test.ts`, `decoder.test.ts`: a recording cut at E + 0 to E + 3 (Reliable) or E + 0 to E + 2 (Fast), or inside the final symbol, must yield the final bit and decode the last frame; a cut at E + 32 (Reliable) or E + 17 (Fast), between half a symbol and one symbol after E, must yield the symbol after the codeword | Property 17 | Property 18, golden baseline (including the cut sweep) |
| I3 | `codec.worker.test.ts`: a decode request must call `parseWav` once (F calls it twice) | Property 19 | Property 19 (view equality) |

### Exploratory Bug Condition Checking

**Goal**: Surface counterexamples that demonstrate each bug BEFORE implementing the fix. Confirm or refute the root
cause analysis. If a test refutes it, re-hypothesize before fixing.

**Test Plan**: Write the tests in the table above against F. Codec and UI-logic tests run in Vitest (node). Browser
behaviour runs in new Playwright journeys. A test that demonstrates the freeze must not hang the runner: the Vitest
version runs a copy of the views' loop with an iteration cap, and the Playwright version races `page.evaluate(() => 1)`
against a 5 s timer and uses a 30 s test timeout.

**Test Cases**:
1. **Zero-duration axis**: the loop with the current `niceStep` for d in {0, +Infinity, 1e-12} and n = 13 exceeds the
   cap (will fail on unfixed code).
2. **Zero-sample WAV**: `decodeRecording(writeWav16(new Float32Array(0), 48000))` must give detail "The WAV contains no
   audio samples." (will fail: "The recording is silent.") and leave `peakDbfs` unset (will fail: -Infinity); the same WAV in Recover and Lab must keep the page answering
   (will fail: no answer within 5 s).
3. **Stop point**: decodes of a non-WAV, a 1800 Hz tone, a truncated recording and a recovered recording must carry
   `stoppedAt` (will fail: undefined); the tracker for the tone must show Demodulate tones as failed (will fail: four
   check marks).
4. **Cancelling stereo**: a 300-byte recording as stereo with right = -left must recover (will fail: `NO_SIGNAL`).
5. **Unfinalized sizes**: data size 0, RIFF size 0, RIFF size 20 and both 0 must recover (will fail).
6. **Leaderless recording**: frames kept, leader and trailer trimmed: `speedRatio` must be undefined (will fail: 1);
   the signal report must show "Not measured" (will fail: "0.00 %"); `inspect` must print "speed not measured" (will
   fail).
7. **Live seed**: run with seed 7, type 8: the card must show 7 and the download must be `damaged-seed7.wav` (will
   fail).
8. **Unknown profiles**: `encodeFile` with `turbo` or `''` must reject with `INVALID_INPUT` (will fail: `TypeError`),
   with `toString` must reject at all (will fail: resolves with a 44-byte WAV); `decodeRecording` with `turbo` must
   give `INVALID_INPUT` (will fail: `WAV_UNSUPPORTED`), and with `''` on a valid recording too (will fail: the profile
   is auto-detected and the file recovered); the CLI with `--profile turbo` and `--profile toString` must exit 1 with
   the valid profiles listed (will fail: raw message, or exit 0), and with `--profile` as the last argument must exit 1
   with a missing-value message and no output file (will fail: writes a Reliable WAV and exits 0).
9. **Async failures**: each failing action of Property 14 must show a message and cause no page error (will fail with
   `pageerror` "Uncaught (in promise)" events, a permanent spinner or a missing message).
10. **Frame map**: every status must have a glyph (will fail: the field does not exist; no `svg` in cells).
11. **Final symbol**: `recoverSymbols` on a one-frame recording cut at E + 0 to E + 3 (Reliable) or E + 0 to E + 2
    (Fast), and inside the final symbol at E - 8 (Reliable) or E - 4 (Fast), must end with the codeword's last bit
    (will fail: the stream is one symbol short); the decoder must report the last frame decoded, clean from E + 0 on
    (will fail: lost). Cut at E + 32 (Reliable) or E + 17 (Fast), the stream must end with the symbol after the
    codeword, the first trailer bit (0) (will fail: it ends with the codeword's last bit).
12. **Double parse**: the worker decode op must call `parseWav` once (will fail: twice).

**Expected Counterexamples**:
- `niceStep(0, n) = 0` and `niceStep(Infinity, n) = Infinity`; the loop exceeds the cap for d = 0.
- `NO_SIGNAL` with "The recording is silent." for zero samples, cancelling stereo and data size 0; `peakDbfs`
  -Infinity for zero samples; `WAV_INVALID` "Missing fmt chunk." for RIFF size 0.
- `stoppedAt` undefined; four check marks for a failed decode.
- `speedRatio === 1` with `leaderHz === undefined`.
- `TypeError` for `turbo` and `''`; a resolved 44-byte WAV for `toString`; `WAV_UNSUPPORTED` from the decoder, and
  auto-detection for `''`; CLI exit 0 with a Reliable WAV for `--profile` without a value.
- `pageerror` events for unhandled rejections; the "Clean decode" spinner never disappears.
- A stream one symbol short; the last frame `lost` for cuts from inside the final symbol to E + 3 (Reliable) or E + 2
  (Fast); a stream that ends with the codeword's last bit for cuts at E + 32 (Reliable) or E + 17 (Fast).
- Two `parseWav` calls per decode request.
- Possible causes if a test does not fail as expected: the exploration input is outside the condition (for example a
  cut where the unsampled symbol has less than half of its window in the audio, or one more than about one symbol
  after E), or the root cause differs from the analysis and must be re-examined.

### Fix Checking

**Goal**: Verify that for all inputs where the bug condition holds, the fixed system produces the expected behaviour.

**Pseudocode:**
```
FOR ALL X WHERE isBugCondition(X) DO
  result := F'(X)
  ASSERT expectedBehavior(X, result)
END FOR
```

Each Pn is checked by the property-based tests below where its input space can be generated (axes, WAV variants,
profile values, stage combinations, discriminators), and by example and journey tests where it cannot (Signal Lab
seed, asynchronous failures, frame map rendering, CLI output).

### Preservation Checking

**Goal**: Verify that for all inputs where the bug condition does NOT hold, the fixed system produces the same result
as the original system.

**Pseudocode:**
```
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)
END FOR
```

**Testing Approach**: Property-based testing is recommended for preservation checking because:
- It generates many test cases automatically across the input domain
- It catches edge cases that manual unit tests might miss
- It provides strong guarantees that behavior is unchanged for all non-buggy inputs

**Test Plan**: Observe behaviour on the UNFIXED code first, through the frozen references and the golden baseline, then
write property-based tests that compare F′ with them.

**Test Cases**:
1. **Tick preservation**: for random finite durations from 1/192,000 s to 1e6 s and widths from 1 to 4000 px, `timeTicks`
   gives the frozen loop's times, labels and pixel positions (Property 2).
2. **Parser preservation**: for generated WAVs outside C3 and C4 (all formats, 1 to 8 channels, extra chunks, truncated
   non-zero data, RIFF sizes at or above the needed size), F′ `parseWav` equals `legacy-wav.ts` bit for bit, or both
   throw the same code and message (Property 8). The test computes C3 and C4 itself and asserts P3/P4 instead for
   generated cases that fall inside them.
3. **Symbol preservation**: for discriminators of seeded audio (cut TapeShift bursts at random positions, noise at
   random SNR, tones, silence), F′ `recoverSymbols` emits `legacy-timing.ts`'s symbols and period plus at most one
   symbol (Property 18).
4. **Decode preservation**: the golden-baseline corpus decoded by F′ matches the baseline field by field (Property 18,
   slow suite).
5. **Measured speed and valid profiles**: corpus entries with a leader keep `speedRatio` and `leaderHz`;
   `speedSummary` gives today's strings for any measured ratio; encodes with `reliable`, `fast` or no profile give the
   same WAV SHA-256 as in the baseline (Properties 10, 13).
6. **Stage display**: recovered reports and in-progress stages give today's tracker states (Property 5).
7. **Existing suites and journeys**: the 238 fast and 28 slow tests and the 6 journeys pass unchanged (Property 20).

**Golden-baseline corpus** (built by `decode-corpus.ts`, all deterministic):
- the clean round-trip cases of `roundtrip.test.ts` (Reliable), a 2,000-byte seeded file (Fast) and the 16 KiB seeded
  maximum (Fast);
- `seededBytes(2048, 2026)` in both profiles under every Signal Lab preset at seeds 1, 2 and 3 (48 decodes);
- both bundled sample recordings, regenerated in memory from `public/samples/field-notes.txt` exactly as
  `scripts/make-samples.ts` does;
- foreign and failing inputs: non-WAV text, a 30-byte truncated header, a recording truncated at 45 %, a 2 s 1800 Hz
  tone, A-law, silence of recording length, the 44.1 kHz float stereo export with a `LIST` chunk, and 8-bit 22.05 kHz;
- the Bug 10 cut sweep, kept in its own section of `decode-baseline.json` and compared only by
  `decoder.slow.test.ts`: the clean `seededBytes(2048, 2026)` recording in both profiles, cut at every sample from
  E - 24 to E + 1.5 symbols (E + 60 Reliable, E + 30 Fast), 140 decodes.

Compared fields: status, error code, message and detail, warnings, WAV info (excluding the new `decodedChannel`),
profile, `speedRatio`, `leaderHz`, `peakDbfs`, frame and parity counts, container length, stream count, totals, every
frame report (index, kind, status, start and end sample, sync errors, corrected bytes, erasures, raw bit errors,
`viaPrediction`, `snrDb`), `snrDbEstimate`, `symbolPeriod`, and the SHA-256, name and MIME of a recovered file.
Integers and strings compare exactly, other numbers to 9 significant digits. `timings` and the new `stoppedAt` are not
compared. A different per-frame SNR estimate, and with it a different median SNR estimate, is accepted only inside
C10, for the frame whose codeword the appended symbol follows (2.22); every other difference fails the test. An entry
that falls inside a bug condition is checked against its Pn instead of the baseline for the fields that condition
changes. Measured while writing this design: the Heavy hiss preset with the Fast profile (seeds 1 to 3)
recovers without an accepted leader, so it is inside C5; its baseline has `speedRatio` 1 and no `leaderHz`, and F′
must leave both unset while every other field matches. Expected result for all other entries: no difference (the
scratch experiment found none for the preset and sample entries). For the cut sweep, the expected differences are
those in the C10 table under Bug Details, and none outside its "yes" rows.

### Unit Tests

Colocated, in the fast project, with fixed `mulberry32` seeds:
- `src/codec/gf256.test.ts` (I1): table consistency (`GF_EXP[GF_LOG[x]] = x`, `GF_EXP` is a permutation of 1..255 over
  0..254, the second half repeats the first, `GF_EXP[8] = 0x1d`); field axioms; `gfPow` against repeated `gfMul`,
  including negative powers; `gfDiv` and `gfInverse` throw for zero; `polyMul`, `polyDiv` and `polyEval` consistency.
- `src/codec/bytes.test.ts` (I1): `ByteReader` big-endian reads, `position` and `remaining`, `bytesCopy` returns a copy,
  `rest()`, reads past the end and negative lengths throw `TapeShiftError` with the configured code (default
  `CONTAINER_INVALID`), reading from a subarray view; `ByteWriter` growth from the minimum capacity, big-endian layout,
  masking, `finish()` length; `concatBytes`, `bytesEqual`, `toHex`; `sha256("abc")` known vector; `sha256` throws
  `CRYPTO_UNAVAILABLE` when `globalThis.crypto` is stubbed out.
- `src/codec/modulator.test.ts` (I1): `frameBits` layout (preamble 0101...01, sync `0x1ACFFC1D` MSB first, codeword
  bytes MSB first, 1,536 bits); `signalLayout(...).totalSamples` equals `modulate(...)` length; frame spans are
  contiguous and `payloadStartSample - startSample = 80 x sps`; phase continuity (no sample step larger than
  `OUTPUT_AMPLITUDE x 2π x markHz / fs` plus a small tolerance); zero samples outside the tone block and zero at the
  fade edges; peak at most `OUTPUT_AMPLITUDE`; determinism; leader zero-crossing rate near twice the mark frequency.
- `src/codec/demodulator.test.ts` (I1, Bug 10): `highPass` removes DC and passes a 2400 Hz tone within 1 %; the
  discriminator is near +1 on a mark tone and near -1 on a space tone, with the amplitude near the tone amplitude and
  `d.length = floor((N - 1) / stride) + 1`; `presenceThreshold` floor of 0.001, 5 % of the 99th percentile for loud
  input, Infinity for empty input; `estimateLeader` within 0.001 of a 1.05 speed on a resampled leader, null for
  silence and for a leader shorter than 0.15 s; `recoverSymbols` returns a known bit pattern including the final symbol
  for cuts E + 0 to E + 3 (Reliable) and E + 0 to E + 2 (Fast) and for one cut inside the final symbol (E - 8
  Reliable, E - 4 Fast), with the appended position at `(M - 1) x stride`, and for a cut at E + 32 (Reliable) or
  E + 17 (Fast) it also returns the symbol after the codeword, the first trailer bit (0).
- `src/codec/analysis.test.ts` (I1): `waveformPeaks` per-column min and max, column count `min(columns, length)`,
  `start`/`end`; `fft` against a direct DFT on seeded input (n = 8, 64, 256, error below 1e-9); a full-scale sine at a
  bin-centred frequency (2343.75 Hz at 48 kHz, bin 50) reads about 0 dBFS (data value at least 250) in its bin; input
  shorter than one FFT and empty input give one column without throwing.
- `src/codec/decoder.test.ts` (I1, Bugs 1, 2, 5, 7, 10): stop point and last progress stage for every TABLE_2_4 row and
  the other codes (non-WAV, A-law, an 8 kHz 8-bit WAV with more than 600 s of data, unknown profile, zero samples,
  silence, 1800 Hz tone, truncated recording, crafted containers giving `CONTAINER_INVALID`, `UNSUPPORTED_VERSION` and
  `INTEGRITY_MISMATCH`, `needs-password` and `auth-failed` with a cheap KDF, recovered); totals consistency
  (decoded + rebuilt + lost = D + P, corrected <= decoded, bits checked = decoded x 1,456, percentage); a codeword
  overwritten for ten symbols is `corrected` with corrected bytes and raw bit errors above 0; a silenced data frame is
  `rebuilt`; a silenced parity frame is `lost` while the file still recovers; leaderless recording; unknown profile with
  non-WAV bytes still gives `INVALID_INPUT` (proves the check runs before parsing); `profile: ''` gives `INVALID_INPUT`
  on a valid recording; zero-sample detail and no `peakDbfs`; last frame clean for cuts E + 0 to E + 3 (Reliable) and
  E + 0 to E + 2 (Fast), and decoded for a cut inside the final symbol (E - 8 Reliable, E - 4 Fast). Small payloads (one
  to three data frames, mostly Fast) keep the file under about 1 s.
- `src/codec/wav.test.ts` additions (Bugs 3, 4): the cancelling-stereo example equals the left channel exactly, with
  `decodedChannel` 0 and the warning; four-channel cancellation picks the strongest channel; data size 0 and RIFF sizes
  0 and 20 give the original samples with their warnings; a plausible chunk header after an empty data chunk gives zero
  frames; caps still apply to a derived length (a header with data size 0 followed by more than 600 s of 8 kHz data);
  a silent stereo WAV (peak below -60 dBFS) with right = -left gets the cancellation warning and still decodes to
  `NO_SIGNAL` with "The recording is silent.", while an all-zero stereo WAV keeps the average without a warning.
- `src/codec/encoder.test.ts` additions (Bug 7): unknown, empty-string and prototype-key profiles (`toString`,
  `__proto__`, `constructor`, `hasOwnProperty`) reject with `INVALID_INPUT`; `null` still encodes with Reliable; an
  unknown profile together with non-`Uint8Array` bytes, or with a 17 KiB file, still reports the profile (proves the
  check runs before `buildContainer`).
- `src/app/lib/axis.test.ts`, `stages.test.ts`, `speed.test.ts`, `failures.test.ts` (`errorText`,
  `isPlayInterruption` for AbortError and others, `wavSizeProblem` at 200 MiB and 200 MiB + 1 byte, which covers the
  Signal Lab size check without a 200 MiB browser fixture), `frameStatus.test.ts` (every status has a label and a
  glyph; the four glyphs differ).
- `src/worker/codec.worker.test.ts` (I3): with a fake `self` and `vi.mock` wrapping `parseWav` of `src/codec/wav.ts`, a
  decode request calls `parseWav` once, the posted view equals `view(parseWav(wav).samples, rate)` for a normal
  recording, the view is null for non-WAV bytes, and a zero-sample WAV gives a view with `durationSec` 0.

### Property-Based Tests

fast-check with fixed seeds; run counts keep each file within the fast budget unless marked slow:
- **Property 1**: `fc.double()` (all values, including NaN, ±Infinity, -0 and subnormals) x n in 2..1000: tick count
  at most n + 1, finite `sec` and `frac`; `niceStep` positive and finite for any two doubles.
- **Property 2**: durations in [1/192,000, 1e6] x widths in 1..4000: `timeTicks` equals the frozen loop.
- **Property 4**: status x stop point (the four stages, `complete`, unknown strings) x error code (every
  `TapeShiftErrorCode`, `INTERNAL`, arbitrary strings): four states; all done exactly for `recovered`; otherwise done
  prefix, one failed or waiting stage, not-reached suffix; "Verify SHA-256" done only for `recovered`; distinct icons
  and non-empty texts. A codec-side check over the decoder corpus asserts `stoppedAt` equals the last progress stage.
- **Properties 6 and 8**: generated WAVs (1 to 8 channels, all supported formats, 0 to 300 frames, or 2,048 frames for
  independent noise channels; identical, non-negatively scaled, independent, one-active and negated channel classes):
  inside C3 the strongest channel is decoded with the warning; outside, F′ equals the frozen parser.
- **Property 7**: valid WAVs with a RIFF size drawn from 0 to just below the offset of the data header, a data size of
  0, or both, with data as the last chunk: same samples as the finalized WAV plus the matching warnings. Totality:
  random `u32` RIFF and data sizes, truncations and junk chunks only ever return or throw `TapeShiftError`, and a
  returned result never has more sample frames than bytes after the data header allow.
- **Properties 12 and 13**: `fc.string()` (which includes `''`) and prototype keys outside {`reliable`, `fast`}:
  encode rejects and decode returns `INVALID_INPUT`, before any work; `reliable`, `fast` and absent profiles (omitted,
  `undefined`, `null`) keep the baseline WAV SHA-256.
- **Properties 17 and 18**: seeded audio as in Preservation case 3 (40 runs): prefix equality with the frozen loop and
  at most one extra symbol, at `(M - 1) x stride`. The extra symbol must be present exactly when the frozen loop's
  estimated next instant (its last position plus the final period) lies less than half a symbol past the last sample;
  runs within one sample of that boundary are skipped, because the estimate ignores the last loop correction. Whenever
  the frozen stream ends one bit short of a codeword, or right after one, under that condition, F′ appends that
  codeword's final bit or the symbol after it.
- **Slow**: `src/codec/decoder.slow.test.ts` sweeps every cut from E - 24 to E + 1.5 symbols for both profiles (the
  cut-sweep entries of the golden baseline). This covers the whole range of 1.22, from inside the final symbol through
  E + 0 to E + 3 (Reliable) or E + 2 (Fast) to about one symbol after E, and the cuts on either side. Per cut it
  asserts that F′'s stream equals the frozen loop's plus at most one symbol, that the last frame is decoded wherever
  F′ appended its final bit and is clean with zero raw bit errors from E + 0 on, that the report equals the unfixed
  one except for the fields P10 allows in the "yes" rows of the C10 table, and that no recovered result ever differs
  from the payload. It also checks `stoppedAt` against the last progress stage over 200 seeded random and corrupted
  inputs.

### Integration Tests

- **Golden baseline** (`src/codec/preservation.slow.test.ts`): the full corpus against `decode-baseline.json`.
- **CLI cross-process** (`src/codec/cli.slow.test.ts` additions): `encode … --profile turbo`, `--profile toString` and
  `--profile ""` exit 1, print the value and "reliable, fast" and write no file; `encode f.bin out.wav --profile` (no
  value) exits 1, says that the value of `--profile` is missing, lists "reliable, fast" and writes no file;
  `encode missing.bin out.wav --profile turbo` and `encode missing.bin out.wav --profile` report the profile problem,
  not a missing file; `encode` without `--profile` and with `--profile fast` writes the same WAV bytes as `encodeFile`
  with Reliable and Fast for the same bytes and name (3.14); `inspect` on a leaderless recording prints "speed not
  measured" and no "speed x"; `inspect` on a normal recording prints today's speed line.
- **Worker protocol** (`src/worker/codec.worker.test.ts`, fast): see Unit Tests.
- **Playwright journeys** in a new `e2e/robustness-and-honesty.spec.ts` with helpers in `e2e/support.ts`
  (`watchConsole` with an explicit allow list, fixture builders that import the codec in Node, which was checked to
  work in the Playwright runner, and a bounded responsiveness check). Every journey asserts zero page errors and zero
  console errors except allowed lines.
  1. Zero-sample WAV in Recover from Tape: page answers within 5 s; "Not recovered", the `NO_SIGNAL` message and "The
     WAV contains no audio samples."; no Download button; tracker done, failed, not reached, not reached.
  2. Zero-sample WAV in Signal Lab via Load WAV, then Damage and decode: page answers; the damaged result renders.
  3. Stage tracker: a 2 s 1800 Hz tone (done, failed, not reached, not reached); a protected recording encoded in Node
     with a cheap KDF (three done and waiting, then failed after a wrong password, then all done after the right one);
     the Clean recording sample (all done).
  4. Speed: a leaderless recording recovers and its signal report shows "Not measured" and no "%".
  5. Signal Lab seed: run with seed 7, type 8; the card shows 7 and the download is named `damaged-seed7.wav`.
  6. Sample fetch failure: `page.route` answers 404 for `field-notes.txt` on Store to Tape; an inline error appears; the
     only allowed console line is Chrome's "Failed to load resource: the server responded with a status of 404"
     (a probe while writing this design showed that Chrome logs it for any failed fetch).
  7. Web Crypto unavailable: `page.addInitScript` removes `crypto.subtle` in the page (the worker keeps it). Store to
     Tape shows the Web Crypto message after a sample button; Recover from Tape recovers the clean sample and the card
     says the independent SHA-256 could not be computed.
  8. Signal Lab clean decode rejected: an init script wraps `window.Worker` so the first `decode` request gets an
     `INTERNAL` error message (test-only; the app has no hook). The source line shows the error, no spinner remains,
     and Damage and decode still shows the damaged result.
  9. File read failure: an init script makes `Blob.prototype.arrayBuffer` reject; loading a file in Store to Tape,
     Recover from Tape and Signal Lab shows an inline error each time.
  10. Player: an init script makes `HTMLMediaElement.prototype.play` reject with `NotSupportedError` (a message appears
      under the player) and with `AbortError` (nothing appears); no page error in either case.
  11. Frame map: after the Worn recording sample, every cell's `data-glyph` matches its `data-status`, and the legend
      shows four different glyphs.

### Budgets, gates and measurements

- **Fast suite**: measured at about 3.5 s for 238 tests on the owner's machine before this work. All new fast tests
  together may add at most about 2 s (median of three `npm run test:fast` runs, same machine, before and after). The
  decoder tests use one- to three-frame recordings and shared fixtures; anything heavier goes to `*.slow.test.ts`. The
  on-save hook timeout is 180 s.
- **Gates**: the PostTaskExec hook runs typecheck, lint, the fast and slow suites and the build after every task. The UI
  tasks also run `npm run test:e2e` explicitly. Once all fixes are in, `npm run bench` runs as a preservation check:
  every non-timing cell must match the committed `docs/robustness-report.md`; the committed report is kept unless a
  non-timing cell changed for an explained reason (none is expected).
- **I3 memory measurement** (recorded in `docs/verification.md`, labelled measured):
  1. `node node_modules/tsx/dist/cli.mjs scripts/measure-decode-memory.ts prepare` writes `out/mem-599s.wav`: 599.0 s,
     48 kHz, 16-bit mono; the first 188.6 s are the Reliable recording of `seededBytes(16384, 599)`, the rest silence.
  2. `… measure-decode-memory.ts run two-parse` reproduces the old worker op (`decodeRecording`, then `parseWav`, then
     `view`); `… run single-parse` the new one (`decodeRecordingWithAudio`, then `view` from its samples). Each run is a
     fresh process that reads the WAV, records `process.resourceUsage().maxRSS` (KiB), performs the op, and prints
     wall time and maxRSS before and after as JSON.
  3. Three runs per mode; the median is reported with OS, CPU, Node version and commit. "Before" is `two-parse` on
     `b7ce9b3`; "after" is `single-parse` on the fixed commit, with `two-parse` repeated there for a same-code
     comparison.

### Documentation checks

I2 edits to `.kiro/specs/audio-codec/design.md` (everything else keeps its wording, including the format v1 tables):
- Module table: `writeWav` becomes `writeWav16`; add `crypto.ts` (Argon2id and AES-256-GCM), `analysis.ts` (waveform
  peaks, spectrogram), `presets.ts` (Signal Lab presets with tested outcomes) and `prng.ts` (mulberry32, Gaussian,
  seeded bytes); the `wav.ts` row names the accepted input: PCM 8/16/24/32-bit, float 32/64-bit, EXTENSIBLE, 1 to 8
  channels, 8 to 192 kHz.
- DSP front end: high-pass at 0.15 x the space frequency; channel mixing with the cancellation rule and the warning
  (Bug 3); unfinalized RIFF and data sizes (Bug 4).
- Presence threshold: 5 % of the 99th-percentile amplitude, at least -60 dBFS.
- Speed estimate: without an accepted leader the decoder assumes nominal speed and leaves `speedRatio` and `leaderHz`
  unset (Bug 5).
- Timing loop: updates freeze below half the median active level; when the loop's next sampling instant lies less
  than half a symbol past the last sample, so that at least half of that symbol's window lies in the audio, one final
  symbol is read at the last analysed sample (Bug 10). That symbol can be the last codeword's final bit, also when the
  audio ends inside it, or the symbol after the last codeword, which the per-frame SNR estimate can then use.
- Predicted-position retry: the nearest decoded frames before and after the gap, ±6 bits.
- Interfaces: `EncodeResult` with `frames: FrameSpan[]` (plus `wav`, `samples`, `sampleRate`, `name`, `mime`,
  `sha256`, `stats`); `onProgress(stage)`; decode options with `profile`; `DecodeReport.stoppedAt` (Bug 2);
  `decodeRecordingWithAudio` for the worker (I3).
- Error table: messages copied from `errors.ts`; rows added for `INVALID_INPUT` (including unknown profile ids),
  `RS_UNCORRECTABLE` and `CRYPTO_UNAVAILABLE`; the `NO_SIGNAL` row mentions a WAV without samples.

Final updates, with newly measured values only: `docs/verification.md` (latest results table, new test matrix rows for
the items above, the I3 measurement with its method) and `README.md` (test counts and fast-suite time).
