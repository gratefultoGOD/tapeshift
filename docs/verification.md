# Verification log

Results recorded on 2026-11-29 and 2026-12-01 (after the robustness-and-honesty fixes and the interface redesign) on
Windows 11, Node 26.8.0-alpha, Chrome (installed channel), Intel i5-12450H. `docs/robustness-report.md` was
re-measured on 2026-12-01 with the fixed codec. The first log, from 2026-11-19, is in the git history.
Re-run everything with:

```bash
npm run verify      # typecheck + lint + all Vitest tests + production build
npm run test:e2e    # production build + Playwright journeys in Chrome
npm run bench       # regenerates docs/robustness-report.md
```

## Latest results

| Gate | Command | Result |
| --- | --- | --- |
| Typecheck (app + node configs) | `npm run typecheck` | pass |
| Lint | `npm run lint` | pass, 0 problems |
| Fast tests (18 files) | `npm run test:fast` | **324 passed** (~3.1 s) |
| Slow tests (4 files) | `npx vitest run --project slow` | **34 passed** (~14 s) |
| Production build | `npm run build` | pass (JS 317 kB, 100 kB gzip; CSS 42 kB, 9 kB gzip; worker 78 kB) |
| Browser checks | `npm run test:e2e` | **16 passed** (6 journeys + 9 fix checks + 1 slide-switch check; 24.2 s of tests with 2 workers, after the build) |

## Robustness and honesty fixes (2026-11-29)

Spec: `.kiro/specs/robustness-and-honesty-fixes/` (bugfix.md, design.md). Each defect was reproduced before the fix.

| Bug | Before | After | Test |
| --- | --- | --- | --- |
| 1 | A WAV with zero samples froze Recover and Signal Lab (time-axis loop with step 0) | Bounded ticks; "The WAV contains no audio samples." | `axis.test.ts` (property), `decoder.test.ts`, `e2e/fixes.spec.ts` |
| 2 | Every stage showed a check mark after any finished decode | Report carries `stoppedAt`; tracker shows done / failed / waiting / not reached | `decoder.test.ts`, `stages.test.ts`, e2e |
| 3 | Opposite-polarity stereo cancelled to "silent" | Strongest channel decoded, with a warning | `wav.test.ts` (property over channel gain) |
| 4 | Unfinalized RIFF or data size made valid audio unreadable | Rest of file used, with a warning, inside every cap | `wav.test.ts` (property over header sizes) |
| 5 | Speed shown as a measured 0.00 % without a leader | Speed reported only when measured; "Not measured" in UI and CLI | `decoder.test.ts`, `cli.slow.test.ts`, e2e |
| 6 | Signal Lab result showed the live seed | Seed and download name come from the run shown | e2e |
| 7 | Unknown profile: raw `TypeError` (encode), "sample rate too low" (decode); `toString` produced an empty WAV | `INVALID_INPUT` naming the profile, before any work; CLI exits 1 | `encoder.test.ts`, `decoder.test.ts`, `cli.slow.test.ts` |
| 8 | Unhandled promise rejections (sample fetch, Web Crypto, Lab clean decode, Load WAV, playback) | Readable inline errors, 200 MiB check in Lab | `stages.test.ts`, e2e |
| 9 | Frame status told apart by colour only | One shape per status (check, stitches, ghost, tombstone) | e2e |
| 10 | Last frame lost when the audio ended 0 to 3 samples after it | Final symbol read when half its window is audio | `decoder.test.ts`, `demodulator.test.ts` |

Preservation: `src/codec/preservation.slow.test.ts` decodes 67 recordings (clean, all Signal Lab presets × 3 seeds × 2
profiles, stereo, 44.1 kHz float, 8-bit, padded/inverted/clipped, truncated, leaderless, non-TapeShift) and compares every
report field except timings with `src/codec/__fixtures__/decode-baseline.json`, captured from commit `b7ce9b3` before
any fix. Statuses, codes, messages, warnings, frame statuses, counts and recovered files must be identical;
floating-point estimates are compared within 1e-3 (1e-6 for the speed ratio and symbol period) and sample positions
within one sample, so the check also holds on other JavaScript engines. All 67 match; the only allowed difference is
Bug 5 (no speed ratio without a measured leader, 4 recordings).

I3, worker decode request parses the WAV once (`decodeRecordingWithAudio`). Measured with
`scripts/measure-decode-memory.ts` on a deterministic 599 s, 48 kHz noise WAV (54.8 MiB), one fresh Node process per run:

| Path | Runs | Peak RSS |
| --- | --- | --- |
| Two parses (old worker path), before the fixes | 3 | 716–717 MiB |
| Two parses, after the fixes | 2 | 713 MiB |
| One parse (new worker path) | 3 | 714–732 MiB |

Peak memory did not change measurably: the second parse ran after the decoder's own buffers had already set the peak.
The change removes the duplicate parse and the second sample copy that the worker held after decoding, nothing more.
Decode times varied between sessions (3.5–4.0 s in the first session, 1.3–1.4 s later for both paths), so no speed-up is
claimed.

## Milestone A proof: file → FSK WAV → separate process → identical file

```text
> npx tsx scripts/cli.ts encode out/random-4k.bin out/random-4k.wav
input   out/random-4k.bin  4096 B  sha256 9806734c5db864f026fe09122679fbb09b2f879b959500c88ae0b80b7acd10f9
output  out/random-4k.wav  4833964 B  50.35 s  48000 Hz  16-bit mono
profile reliable (1200 Bd)  frames 33+5  compressed=false  encrypted=false

> npx tsx scripts/cli.ts decode out/random-4k.wav out/recovered      (new process)
status  recovered
frames  38 decoded (0 corrected), 0 rebuilt, 0 lost of 38; raw bit errors 0/55328
sha256  expected 9806734c5db864f026fe09122679fbb09b2f879b959500c88ae0b80b7acd10f9
sha256  actual   9806734c5db864f026fe09122679fbb09b2f879b959500c88ae0b80b7acd10f9  MATCH

> Get-FileHash (PowerShell, independent of the codec)
9806734C5DB864F026FE09122679FBB09B2F879B959500C88AE0B80B7ACD10F9  out/random-4k.bin
9806734C5DB864F026FE09122679FBB09B2F879B959500C88AE0B80B7ACD10F9  out/recovered/random-4k.bin
```

The input was 4,096 bytes from `System.Random(2026)`. The same proof runs automatically in `src/codec/cli.slow.test.ts`.

## Test matrix

| Class | Cases | Where | Result |
| --- | --- | --- | --- |
| Clean round trip | empty, text, 3 KiB random, 700 null bytes, all 256 byte values, Unicode filename, both profiles | `roundtrip.test.ts` | pass |
| Randomized round trip | 30 random byte arrays (0–2,500 B) × random Unicode names × both profiles, through audio | `roundtrip.slow.test.ts` (Property 1) | pass |
| Payload boundaries | 0 B, 16,384 B incompressible (Fast profile), 16,385 B rejected with `FILE_TOO_LARGE` | `roundtrip.test.ts` | pass |
| File metadata | `../../etc/passwd`, Windows paths, bidi override, reserved names, 200-char names, 3,000 random strings | `filename.test.ts` (Property 6), `container.test.ts` | pass |
| WAV robustness | 8/16/24/32-bit PCM, 32/64-bit float, EXTENSIBLE, stereo, unknown/odd chunks, truncated header/data, bad rate/channels, A-law, 2,000 mutated headers | `wav.test.ts` (Property 4) | pass; only `TapeShiftError` escapes |
| External edits | 44.1 kHz float stereo export with `LIST` chunk; 22.05 kHz 8-bit; re-quantised samples; −6 dB to +6 dB with clipping; polarity inversion; 4 s + 3 s silence padding | `wav.test.ts`, `roundtrip.test.ts`, `robustness.slow.test.ts` | pass |
| Corruption (seeded) | 8 Signal Lab presets × 2 profiles × 3 seeds; noise sweep 6 to −8 dB; ±10% speed; dropouts | `robustness.slow.test.ts`, `docs/robustness-report.md` | expected outcomes hold; failures are reported honestly |
| FEC | 120 `reedsolo` 1.7.0 vectors (90 correctable, 30 beyond the bound); 300 random 2e+f ≤ nsym patterns; outer rebuild of any P frames (150 runs); > P missing fails | `reed-solomon.test.ts` (Property 2), `frames.test.ts` (Property 3) | pass; outcomes identical to the reference |
| Security | wrong password, altered ciphertext, altered header with valid CRC, trailing bytes, KDF bounds, decompression bomb (10 MB of zeros), oversized lengths, name/MIME hidden in ciphertext, fresh salt and nonce | `crypto.test.ts`, `container.test.ts` | pass |
| Argon2id | 4 `argon2-cffi` 25.1.0 vectors including the default cost (64 MiB, t=3) | `crypto.test.ts` | pass |
| Statelessness | encode and decode in separate OS processes; encode in one browser context, decode in a brand-new context; real page reload in the guided demo | `cli.slow.test.ts`, `e2e/journey.spec.ts` | pass |
| Determinism | identical WAV bytes for repeated encodes; identical impaired samples for the same seed | `roundtrip.test.ts`, `impairments.test.ts` (Property 5) | pass |
| UI / e2e | encode → download → new context → decode → download → SHA-256 compare; demo with reload; sample recordings; Signal Lab success + honest failure; password locked/wrong/right; 390 px mobile layout without horizontal overflow; no console errors | `e2e/journey.spec.ts`, `e2e/fixes.spec.ts` | 16/16 pass |
| Estimates | pre-encode duration, WAV size and frame counts equal the real encode (plain and encrypted) | `encoder.test.ts` | pass |
| Metrics honesty | SNR estimate within 1.5 dB of the simulated SNR at 3, 10, 20 dB; speed estimate within 0.001; speed reported only when the leader was measured | `robustness.slow.test.ts`, `decoder.test.ts` | pass |
| Codec module units | GF(2^8) field axioms (fast-check), byte reader/writer bounds, modulator layout and phase continuity, discriminator and timing recovery, FFT against a direct DFT, decoder report consistency | `gf256`, `bytes`, `modulator`, `demodulator`, `analysis`, `decoder` `.test.ts` | pass |
| Preservation | 67-recording golden baseline from before the latest fixes | `preservation.slow.test.ts` | pass |
| UI logic | bounded time ticks for any duration and identical ticks for real ones (fast-check), stage states for every status and stop point, speed text, error helpers | `src/app/lib/*.test.ts` | pass |

## Measured robustness summary

From `docs/robustness-report.md` (2,048 random bytes, 5 seeds per noise level):

| Condition | Reliable (1200 Bd) | Fast (2400 Bd) |
| --- | --- | --- |
| White noise, all 5 seeds recovered down to | −3 dB SNR | 0 dB SNR |
| White noise, none recovered at | −4 dB SNR | −2 dB SNR |
| Steady speed error recovered | ×0.90 to ×1.10 | ×0.90 to ×1.10 |
| 400 ms dropouts, all 3 seeds recovered | up to 3 | up to 2 |
| Low-pass (tape HF loss) recovered down to | 1.5 kHz | 2 kHz |
| Decode speed (16 KiB file, one run on 2026-12-01) | 548× real time | 467× real time |

Measured raw BER matches non-coherent FSK theory within the noise of the measurement
(e.g. Reliable at −3 dB: 4.0e-3 measured, 3.3e-3 theory).

## Independent reviews

Two clean-context reviews ran as Kiro sub-agents using the briefs in `.kiro/agents/`. Their findings and fixes:

| Finding | Severity | Fix | Commit |
| --- | --- | --- | --- |
| Crafted header could force Argon2id at 256 MiB × 10 passes before authentication (~14× default time, measured 2.4 s) | Medium | Limits 64 MiB / 4 passes; reject body < GCM tag before KDF; map WASM failure to `CRYPTO_UNAVAILABLE` | `4c54bf6` |
| 192 kHz × 600 s WAV needs a 461 MB Float32 buffer | Low–Medium | Cap decoded frames at 600 s × 48 kHz | `4c54bf6` |
| `sha256()` threw `TypeError` without Web Crypto | Low | Guard and throw `CRYPTO_UNAVAILABLE` | `4c54bf6` |
| Trailing bytes after the container body were accepted | Low | Require exact body length | `4c54bf6` |
| Corrupted version byte reported as "newer version" | Low | Verify header CRC before interpreting fields | `4c54bf6` |
| Noise inside a dropout drove the timing loop (up to 6 symbols of slip at 12 dB) | Low–Medium | Freeze loop updates below half the active median level | `ab2a1ac` |
| Predicted-position retry used one anchor and ±2 bits | Low | Anchors before and after the gap, ±6 bits | `ab2a1ac` |

## Not verified

- Recording to and playing back from a real cassette deck.
- Wow and flutter, tape stretch, azimuth error.
- Screen-reader pass (NVDA/VoiceOver) and a physical phone. Mobile layout is checked only in a 390 px emulated viewport.
- Firefox and Safari (the e2e suite uses Chrome).

## Published build (2026-12-01)

| Check | Result |
| --- | --- |
| CI (`ci.yml`, Node 22 on `ubuntu-latest`, `npm ci` + `npm run verify`), first push of `main` | pass ([run](https://github.com/gratefultoGOD/tapeshift/actions/runs/46649082274)) |
| Deploy to GitHub Pages (`deploy-pages.yml`, same verify gate, then upload and deploy) | pass ([run](https://github.com/gratefultoGOD/tapeshift/actions/runs/46649135840)) |
| GitHub license detection | MIT |
| Live site smoke test in Chrome: HTTP 200, CSP meta with `connect-src 'self'`; encode the sample note → download → decode in a fresh browser context → download | recovered; SHA-256 equal to `public/samples/field-notes.txt`; zero console errors |
| Live site: bundled "Worn recording" sample | recovered, zero console errors |
| Slide switch (reported by the owner on the live site): the knob sat on the right while off and slid out of its track when on, because the absolutely positioned knob had no `left` and the button centred it | fixed (`left-0`, 4 px travel margins); `e2e/fixes.spec.ts` measures the knob inside the track in both states |

Live URL: https://gratefultogod.github.io/tapeshift/
