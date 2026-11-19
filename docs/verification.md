# Verification log

Results recorded on 2026-11-19 on Windows 11, Node 26.8.0-alpha, Chrome (installed channel), Intel i5-12450H.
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
| Fast tests (10 files) | `npm run test:fast` | **238 passed** (~2.5 s) |
| Slow tests (3 files) | `npx vitest run --project slow` | **28 passed** (~10 s) |
| Production build | `npm run build` | pass (JS 300 kB, 95 kB gzip; worker 75 kB) |
| Browser journeys | `npm run test:e2e` | **6 passed** (~13 s) |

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
| UI / e2e | encode → download → new context → decode → download → SHA-256 compare; demo with reload; sample recordings; Signal Lab success + honest failure; password locked/wrong/right; 390 px mobile layout without horizontal overflow; no console errors | `e2e/journey.spec.ts` | 6/6 pass |
| Estimates | pre-encode duration, WAV size and frame counts equal the real encode (plain and encrypted) | `encoder.test.ts` | pass |
| Metrics honesty | SNR estimate within 1.5 dB of the simulated SNR at 3, 10, 20 dB; speed estimate within 0.001 | `robustness.slow.test.ts` | pass |

## Measured robustness summary

From `docs/robustness-report.md` (2,048 random bytes, 5 seeds per noise level):

| Condition | Reliable (1200 Bd) | Fast (2400 Bd) |
| --- | --- | --- |
| White noise, all 5 seeds recovered down to | −3 dB SNR | 0 dB SNR |
| White noise, none recovered at | −4 dB SNR | −2 dB SNR |
| Steady speed error recovered | ×0.90 to ×1.10 | ×0.90 to ×1.10 |
| 400 ms dropouts, all 3 seeds recovered | up to 3 | up to 2 |
| Low-pass (tape HF loss) recovered down to | 1.5 kHz | 2 kHz |
| Decode speed (16 KiB file) | ~680–990× real time | ~460–800× real time |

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
- The GitHub Actions workflows in `.github/workflows/` have not run yet (no remote).
