# How Kiro was used to build TapeShift

TapeShift was built in the **Kiro IDE** (agent in Autopilot mode) from an empty folder, starting on
2026-11-19. Everything below can be checked against the files in `.kiro/` and the Git history. Where something did not
work or was not used, that is stated too.

## At a glance

| What the rules ask about | Short answer | Section |
| --- | --- | --- |
| Kiro IDE, CLI, Web, Crew | Kiro IDE only, agent in Autopilot | 1, 9 |
| Spec-driven development | Four specs: three requirements-first feature specs and one bugfix spec for ten defects | 2 |
| Steering docs | Five files; the honesty rules became executable tests | 3 |
| Agent hooks | Three command hooks through one runner; it caught a real tooling break | 4 |
| Custom agents | Two read-only reviewer agents (seven findings fixed), plus Kiro's built-in sub-agents | 5 |
| Property-based testing | 16 fast-check properties, from the Reed-Solomon bound to the time axis | 7 |
| MCP, Kiro powers | Not used, on purpose | 9 |

## 1. Starting point: checking the tools before trusting them

Before writing code, the agent inspected the machine (Node 26.8 alpha, npm 11.3, Git, Python 3.13, Chrome) and asked
Kiro's built-in **introspect** sub-agent for the *currently documented* on-disk formats of specs, steering, hooks and
custom agents. That answer changed the build: the older `.kiro.hook` / `when`/`then` hook format is legacy in IDE 1.0,
and the current format is `.kiro/hooks/*.json` with `version: "v1"`, `trigger`, `matcher` and `action`. It also flagged
that custom agents must not contain a `hooks` field in the IDE, and that it is unclear whether agents inherit steering,
so both agent files list their steering files explicitly under `resources`.

Version checks also surfaced a real constraint, recorded in `tech.md` steering: npm's latest TypeScript is 7.0.2, but
typescript-eslint 8.73 supports `<6.1`, so TypeScript is pinned to 6.0.3.

## 2. Spec-driven development

Four specs live in `.kiro/specs/`: three requirements-first feature specs and one bugfix spec.

| Spec | Contents |
| --- | --- |
| `audio-codec` | 7 requirements in EARS form (encode, decode, framing, FEC, defensive parsing, reporting, impairments), a design with the complete on-air format, DSP chain, error codes and **6 correctness properties**, and 13 tasks |
| `web-app` | 6 requirements (Store, Recover, Signal Lab, guided demo, privacy/accessibility, the haunting interface), state boundaries, the costume's visual language, 14 tasks (2 still open) |
| `password-protection` | Requirements, an alternatives table (PBKDF2, scrypt, ChaCha20, AES-CTR+HMAC), threat notes, 7 tasks |
| `robustness-and-honesty-fixes` | Bugfix spec: current, expected and **unchanged** behaviour for ten defects and three improvements (76 numbered clauses), a design with bug conditions, 22 correctness properties and a preservation plan, and a task record |

The spec files were written by the agent in the documented `.kiro/specs/<name>/` layout from chat, not created with
the Specs panel's **+** button.

How the spec drove the work:

- **The milestone gate came from the spec.** Task 8 of `audio-codec` lists the MVP cases (empty file, text,
  random binary, null bytes, Unicode filename, malformed WAV, truncated WAV, non-TapeShift audio). They became
  `src/codec/roundtrip.test.ts` almost line for line, and no UI was written until they passed.
- **Each correctness property maps to a test.** Property 1 (round trip) → `roundtrip.slow.test.ts` (fast-check
  through real audio); Property 2 (RS bound) → `reed-solomon.test.ts`; Property 3 (outer rebuild) →
  `frames.test.ts`; Property 4 (parser totality) → `wav.test.ts` and `container.test.ts`; Property 5 (determinism) →
  `impairments.test.ts`; Property 6 (filename safety) → `filename.test.ts`.
- **The design changed when evidence disagreed with it, and the spec was updated.** The first speed estimator used
  10-cycle blocks (unambiguous to ±5%). `npm run bench` showed recovery stopping at ±8%. The design now says 4-cycle
  blocks and a ±12% guard, with a note explaining why. The slow suite now asserts ±10% and an honest failure at ±13%.
  The KDF limits and container parse order in `design.md` were revised the same way after the security review.
- **Task status is honest.** `tasks.md` marks only verified work as done. Task 8.1 was first marked as only partly
  covered because no randomized round trip through audio existed yet. That gap became task 13, which was then
  implemented (30 runs in 1.3 s).

Compared with plain "vibe coding", the spec made it obvious what "done" meant for Milestone A. It also left a single
place (`design.md`) to change when measurements disproved an assumption.

### The bugfix spec

After the first release candidate, the owner asked the agent to analyse the project, find bugs and test them. The
agent read every module and ran probes in Node and in Chrome. All 266 tests passed, yet it found ten defects. A WAV
with no samples froze the page, because an axis loop stepped by zero. The stage tracker ticked stages that had
failed. Stereo with one inverted channel decoded as silence. Speed showed "0.00 %" when nothing was measured.

The spec was written with Kiro's bugfix workflow, run as a sub-agent, one phase at a time:

- **`bugfix.md`** states, for each defect, the current behaviour, the expected behaviour and what must **not**
  change. The "unchanged" clauses turned into the most useful test: a golden baseline of 67 decodes, captured from the
  unfixed code before any edit, that every later decode must match.
- **`design.md`** gives each defect a bug condition and a property. The design phase's own probes changed the
  requirements before any code was written:
  - profile ids such as `toString` made the encoder return an empty WAV;
  - the last-frame loss covered cuts up to 3 samples after the frame, not 1;
  - one Signal Lab preset already decoded without a measured speed.

  `bugfix.md` was amended to match.
- **The tasks phase was interrupted twice**, once by an IDE update and once by a network error, and the owner asked
  for speed. So the fixes were implemented straight from `design.md`. Its `tasks.md` was written afterwards as a
  record and says so.

Result: all ten defects were reproduced, fixed and tested, and all 67 baseline decodes still match. The only
difference is the intended one: speed is now reported only when it was measured.

## 3. Steering

| File | Inclusion | Effect |
| --- | --- | --- |
| `product.md` | always | Truthful-claims rules. These directly shaped the UI copy: "Real cassette round trips have not been validated yet", "SNR (estimate)", "No file is offered, because it could not be verified", and the Limitations card |
| `tech.md` | always | Stack, codec priorities (correctness > honesty > robustness > speed), security caps, oracle requirement |
| `structure.md` | always | Module map and conventions: codec never imports the UI, `Uint8Array` only, big-endian, tests next to modules |
| `codec-invariants.md` | `fileMatch` on `src/codec/**`, `src/worker/**`, `scripts/**` | Ten invariants loaded only while working on the codec, e.g. "audio carries the data", "no fabricated recovery" |
| `hackathon.md` | manual | Deadline, deliverables and the rule not to push, deploy or submit without owner approval |

The most useful strategy was turning the honesty rules into **executable checks**:

- `robustness.slow.test.ts` asserts on every trial that a `recovered` status implies byte-identical output.
- `roundtrip.test.ts` asserts that the WAV holds only `fmt ` and `data` chunks.
- `roundtrip.test.ts` also re-quantises the samples through a different writer before decoding, so no hidden byte
  could survive.
- `src/codec/presets.ts` stores the expected outcome of every Signal Lab preset, and the slow suite tests each one.
  The UI therefore only claims outcomes that are tested.

## 4. Agent hooks

Three command hooks (`.kiro/hooks/*.json`, v1 format) call one runner, `scripts/hooks/run-check.mjs`.

| Hook | Trigger | Command | Measured cost |
| --- | --- | --- | --- |
| `typecheck-on-save` | `PostFileSave`, `\.(ts|tsx)$` | both tsconfig projects | ~2–3 s |
| `codec-tests-on-save` | `PostFileSave`, `src/codec/*.ts` | fast Vitest project (324 tests) | ~3 s |
| `verify-after-spec-task` | `PostTaskExec` | typecheck, lint, fast + slow tests, build | ~20–30 s (28.7 s on 2026-12-01) |

How the runner is built:

- It calls tool binaries directly through `node` (no npm/npx startup).
- It always exits 0 so the summary reaches the agent's context, and prints `PASS`/`FAIL` on the first line.
- It never edits code.
- Command actions cost no credits, which is why command hooks were chosen over agent hooks.
- The expensive full gate runs only after a spec task, not on every save, to avoid repeated slow runs.

What actually happened:

- **The hook runner caught a real tooling break.** When `verify` mode was first run, ESLint printed "The unix formatter
  is no longer part of core ESLint". ESLint 10 had dropped the formatter the runner relied on, so a lint failure would
  have been reported without details. The runner now parses `--format json`. This is in commit `f0b66a5`.
- **The hook files were first written by hand**, then deleted and recreated with Kiro's `createHook` tool. Kiro loads
  hooks at session start, so they were not firing automatically during the session that created them. During that
  session the same runner commands were run manually after each change, 14 times. Automatic hook runs belong to later
  sessions.
- **In the bug-fix and redesign session, no hook output reached the agent.** The fixes were not run as spec tasks
  (see section 2), so `PostTaskExec` had nothing to fire on. No `PostFileSave` result appeared after the agent's file
  writes either. The agent therefore ran the same runner in `verify` mode, plus direct Vitest, tsc and Playwright runs,
  after each step.

## 5. Custom agents and sub-agents

`.kiro/agents/` defines two narrowly scoped, read-only reviewers:

- `dsp-codec-reviewer.md`: timing recovery, discriminator, framing and RS bounds.
- `security-parser-reviewer.md`: untrusted parsers, resource caps and crypto use.

Each one loads the relevant steering through `resources`, and its shell permissions are limited to test and diff
commands.

In this session the reviews ran as Kiro **sub-agents**, each with a clean context and the same brief. The reviewer
did not share the implementer's assumptions, and that made the difference.

- The first attempt ran both reviews in parallel with broad prompts, and **both aborted** without output.
- Narrower prompts (three files, three questions, a word limit) then succeeded.

**Security review findings**, fixed in `4c54bf6`. Each fix came with a regression test.

- A crafted header could make Argon2id run at 256 MiB × 10 passes *before* GCM can authenticate. That took 2.4 s,
  about 14× the default. It is now capped at 64 MiB and 4 passes.
- A 192 kHz, 10-minute WAV would allocate 461 MB.
- `sha256()` threw a `TypeError` without Web Crypto.
- Trailing bytes after the container body were accepted.
- The header CRC was checked after the fields were interpreted.

**DSP review findings**, fixed in `ab2a1ac`. The reviewer wrote scratch experiments and measured the effects.

- Noise inside a 400 ms dropout kept the timing loop updating its period estimate. That caused up to 6 symbols of slip
  at 12 dB SNR, more than the ±2-bit predicted-position retry could absorb.
- Fix: the loop now freezes when the level is below half the median tone level, and the retry searches ±6 bits from
  anchors on both sides of the gap.

The reviewer also confirmed several things as correct: the Gardner sign, the sync-search register rebuild, and
re-acquisition during long constant runs. It reported this with evidence, which is why those areas were left alone.

Kiro's built-in sub-agents did the rest. **introspect** checked the documented file formats (section 1). The
**bugfix spec workflow** wrote the requirements and design phases of the bugfix spec (section 2). The design phase
ran its own scratch probes, and they changed three of the bug conditions.

## 6. Independent oracles instead of trusting our own code

The brief warned against inventing a fake Reed-Solomon decoder. So the agent installed the Python reference
libraries and generated committed fixture vectors:

- `scripts/oracle/rs_vectors.py` → 120 vectors from **`reedsolo` 1.7.0**, including 30 that the reference *cannot*
  decode. The TypeScript decoder must fail on exactly those.
- `scripts/oracle/argon2_vectors.py` → 4 vectors from **`argon2-cffi` 25.1.0** (libargon2), including the
  production cost.

Both pass. The Python libraries are only needed to regenerate the vectors, not to run the tests.

## 7. Property-based testing

There are 16 fast-check properties, each with a fixed seed so a failure can be replayed.

| Property | Runs | File |
| --- | --- | --- |
| Round trip through real audio, random bytes and Unicode names, both profiles | 30 | `roundtrip.slow.test.ts` |
| Reed-Solomon corrects every pattern with 2e + f ≤ nsym | 300 | `reed-solomon.test.ts` |
| Any P missing frames are rebuilt from parity | 150 | `frames.test.ts` |
| Parsers only ever throw `TapeShiftError` (random and mutated WAV headers, container garbage) | 2,000 + 500 | `wav.test.ts`, `container.test.ts` |
| Sanitized filenames are always safe | 3,000 | `filename.test.ts` |
| Any RIFF / data size field gives a value or a `TapeShiftError`, never more samples than bytes | 400 | `wav.test.ts` |
| A channel switch happens exactly when the mix cancels (right = g × left) | 150 | `wav.test.ts` |
| GF(2^8) field axioms: commutativity, associativity, distributivity, inverses, powers, polynomial division | 300–500 each (5 properties) | `gf256.test.ts` |
| Time ticks are bounded for any duration, and identical to the old loop for every real duration | 2,000 + 2,000 | `src/app/lib/axis.test.ts` |
| "Verify SHA-256" shows as done exactly when the file was recovered, for any status and stop point | 100 runs over 20 combinations | `src/app/lib/stages.test.ts` |

PBT was enabled for invariants that must hold for every input: the round trip, the FEC bounds, parser totality,
filename safety and the time axis. Example-based tests cover the rest. In the bug-fix round, the new properties passed
on their first run. The ten defects were found by targeted probes, not by PBT. The properties did their main job
after the fix: they pinned behaviour. For example, the axis property compares the fixed code with a frozen copy of
the old loop over 2,000 random durations. That is how the Bug 1 fix was shown to leave the axis of every real
recording unchanged.

## 8. Browser verification

Playwright runs the production build, with its strict CSP, in the installed Chrome. Any console error fails the test.
The judge journey encodes in one browser context, downloads the WAV, decodes it in a **new** context, downloads the
result and compares SHA-256 in Node.

Screenshots from these runs were reviewed by the agent and led to design fixes:

- The waveform was a solid slab, because FSK has a constant envelope; it now uses a gradient.
- The bit view was too zoomed in to show the sync word.
- The cassette reels overlapped the label.
- On a 390 px screen, the "Download WAV" button wrapped.
- Random dropout positions clustered inside the leader, so the "two dropouts" demo showed no rebuilt frame. The
  simulator now uses stratified positions, and the e2e test asserts that a frame was rebuilt.
- After the haunted-deck redesign, full-page screenshots showed a band where the page background stopped at the
  height of the first screen (a fixed background layer). The background now scrolls with the page.
- Nine more Playwright checks cover the fixed bugs. One of them is a responsiveness probe: the page must answer
  within 5 s after a WAV with no samples is dropped in, which the unfixed build could not do.
- **What the screenshots missed:** after publishing, the owner noticed that the password switch showed its knob on the
  right while it was off, and slid it out of the track when on. The knob was absolutely positioned without `left`, so
  the button centred it; the agent's screenshots had only shown the switch in passing. Fixed, and a Playwright check
  now measures the knob inside its track in both states.

## 9. Not used

- **MCP servers and Powers:** none were installed (`~/.kiro/powers/installed.json` is empty and there is no
  `mcp.json`). Web search and fetch, used to check the official rules and the Kansas City Standard history, were
  enough. Adding integrations without a need would only have been for show.
- **Kiro CLI, Web and Crew:** not used; all work was in the IDE.
- **The Specs panel and "Run all tasks":** the specs were authored through the agent chat, as described above.

## Evidence index

| Claim | Where to look |
| --- | --- |
| Specs, steering, hooks, agents | `.kiro/` (23 files, all committed) |
| Commit history | `78ef4b1` codec → `f0b66a5` web app → `4c54bf6` security fixes → `ab2a1ac` DSP fixes → `b7ce9b3` docs → `942abab` bugfix spec fixes and the haunted-deck redesign → submission docs (the category settled on Resurrection) |
| Golden baseline (preservation) | `src/codec/__fixtures__/decode-baseline.json`, `src/codec/preservation.slow.test.ts` |
| Test results | `docs/verification.md` |
| Measured robustness | `docs/robustness-report.md` (`npm run bench`) |
| Oracle vectors | `src/codec/__fixtures__/` and `scripts/oracle/` |
