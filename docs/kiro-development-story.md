# How Kiro was used to build TapeShift

TapeShift was built in the **Kiro IDE** (agent in Autopilot mode) from an empty folder, starting on
2026-11-19. Everything below can be checked against the files in `.kiro/` and the Git history. Where something did not
work or was not used, that is stated too.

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

Three requirements-first specs live in `.kiro/specs/`:

| Spec | Contents |
| --- | --- |
| `audio-codec` | 7 requirements in EARS form (encode, decode, framing, FEC, defensive parsing, reporting, impairments), a design with the complete on-air format, DSP chain, error codes and **6 correctness properties**, and 13 tasks |
| `web-app` | 5 requirements (Store, Recover, Signal Lab, guided demo, privacy/accessibility), state boundaries, 12 tasks (2 still open) |
| `password-protection` | Requirements, an alternatives table (PBKDF2, scrypt, ChaCha20, AES-CTR+HMAC), threat notes, 7 tasks |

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
| `codec-tests-on-save` | `PostFileSave`, `src/codec/*.ts` | fast Vitest project (238 tests) | ~2.5 s |
| `verify-after-spec-task` | `PostTaskExec` | typecheck, lint, fast + slow tests, build | ~20 s |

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

## 6. Independent oracles instead of trusting our own code

The brief warned against inventing a fake Reed-Solomon decoder. So the agent installed the Python reference
libraries and generated committed fixture vectors:

- `scripts/oracle/rs_vectors.py` → 120 vectors from **`reedsolo` 1.7.0**, including 30 that the reference *cannot*
  decode. The TypeScript decoder must fail on exactly those.
- `scripts/oracle/argon2_vectors.py` → 4 vectors from **`argon2-cffi` 25.1.0** (libargon2), including the
  production cost.

Both pass. The Python libraries are only needed to regenerate the vectors, not to run the tests.

## 7. Browser verification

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

## 8. Not used

- **MCP servers and Powers:** none were installed (`~/.kiro/powers/installed.json` is empty and there is no
  `mcp.json`). Web search and fetch, used to check the official rules and the Kansas City Standard history, were
  enough. Adding integrations without a need would only have been for show.
- **Kiro CLI, Web and Crew:** not used; all work was in the IDE.
- **The Specs panel and "Run all tasks":** the specs were authored through the agent chat, as described above.

## Evidence index

| Claim | Where to look |
| --- | --- |
| Specs, steering, hooks, agents | `.kiro/` (19 files, all committed) |
| Commit history | `78ef4b1` codec → `f0b66a5` web app → `4c54bf6` security fixes → `ab2a1ac` DSP fixes |
| Test results | `docs/verification.md` |
| Measured robustness | `docs/robustness-report.md` (`npm run bench`) |
| Oracle vectors | `src/codec/__fixtures__/` and `scripts/oracle/` |
