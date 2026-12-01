# Design Document: web-app

## Architecture

```mermaid
flowchart LR
  UI[React pages] -- postMessage bytes --> W[codec.worker.ts]
  W -- encodeFile / decodeRecordingWithAudio / applyImpairments --> C[src/codec]
  W -- result + SignalView (peaks, spectrogram) --> UI
```

- `src/app/lib/codecClient.ts`: one lazily created module worker, request ids, progress callbacks, typed errors.
- `src/worker/protocol.ts`: `encode`, `decode`, `unlock`, `impair` requests. The worker keeps no state between requests.
- Visual data (`waveformPeaks`, `spectrogram`, built by `src/worker/view.ts`) is computed in the worker from the same
  samples the decoder decoded; a decode request parses the WAV once.
- Pure UI logic lives in `src/app/lib/` and is unit-tested in Vitest: `axis.ts` (bounded time ticks), `stages.ts`
  (stage tracker states from the report's `stoppedAt`), `speed.ts` (speed readout, measured noise limits),
  `failures.ts` (error text, size check), `frameStatus.ts` (status labels and glyphs).

## State boundaries

| State | Lives in | Persisted |
| --- | --- | --- |
| Selected file, password fields | `StorePage` | never |
| Last encode result (WAV bytes) | `App` (for Signal Lab source) | never |
| Decode result, recovered file | `RecoverPage` / `LabPage` | never |
| Signal Lab run record (result, seed, settings) | `LabPage` | never |
| Demo step name | `App`, sessionStorage only across the demo reload | step name only |

The Recover tab decodes only bytes the user provides (file input or bundled sample WAV); it never reads the Store result.

## Components

`Dropzone`, `Cassette` (original SVG, turning hubs, moving tape pack), `AudioPlayer` (tape counter, VU `Meter` and
phosphor scope from a Web Audio `AnalyserNode`), `Meter` (SVG needle meter for VU and SNR), `WaveformView` and
`SpectrogramView` (canvas on a phosphor screen, axes in seconds and Hz, profile tones marked), `FrameMap` (status
glyphs), `BitsView`, `HashCompare` (stamped verdict), `FilePreview` (text and PNG/JPEG/GIF/WebP only, via `<img>`),
`DecodeResult`, `DemoGuide`, and the primitives in `ui.tsx` (`Button` keys, `Card` panels, `Stat` readouts, `Lamp`,
`Toggle`, `Segmented`).

## Visual language: the costume (the resurrected machine)

The app is dressed as a 1970s data cassette recorder found in a dark room at midnight. Rule: **every spooky element
is an instrument**; it shows a measurement or a check, never decoration only.

| Material (CSS utility in `src/index.css`) | Used for |
| --- | --- |
| Deck plastic with rivets (`deck`), recessed wells (`well`) | Panels, readouts, inputs |
| Piano-key transport caps (`keycap`, `keycap-lamp`, `keycap-rec`) | Tabs (REC, PLAY, TEST, NOTES) and buttons; the selected key stays pressed |
| Green phosphor screen with scanlines (`crt`) | Waveform, spectrogram, scope, bit view |
| Paper J-card (`paper`, `typed`, `ruled`) | Recovered file, encoding report, verdict banners, How it works |
| Embossed label tape (`dymo`) and silkscreen (`silk`) | Panel titles and captions |
| Rubber stamp (`stamp`) | VERIFIED / UNVERIFIED and the SHA-256 Match stamp |
| Lamps (`Lamp`) | Decode stages, profile selection, toggles, demo steps |

Colours: lamp amber `#ffb04a` (attention, work in progress), phosphor green `#86f7ad` (signal, done), REC red
`#e2412d` (record, failure), ghost white `#d8ecff` (rebuilt), paper `#ece1c3` with ink `#261d14`.

Frame status is never colour-only: clean = tick, corrected = stitches, rebuilt = ghost, lost = gravestone (glyphs in
cells and legend), parity frames are round and data frames square.

Motion: turning reels, a needle with VU ballistics, flickering lamps while working, a "materialize" entrance for the
verified banner. All of it stops under `prefers-reduced-motion`. Fonts are local system fonts; nothing is fetched, so
the CSP and offline use are unaffected.

## Security

- Production CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; object-src 'none'; ...`
  (`'wasm-unsafe-eval'` is required for Argon2id in WebAssembly). The dev server omits it for React Fast Refresh.
- No HTML/SVG rendering of recovered data. Downloads use the codec's sanitized filename.

## Testing

Playwright against the production build in installed Chrome; any console error fails a test.

- `e2e/journey.spec.ts` (6 journeys): encode → download → new browser context → decode → byte compare; guided demo
  with a real reload; sample recordings; Signal Lab recoverable and failing presets; password locked/wrong/right;
  390 px layout without horizontal overflow.
- `e2e/fixes.spec.ts` (10 checks): zero-sample WAV in Recover and Lab, stage tracker states, unmeasured speed, Lab run
  seed, failed sample fetch, missing Web Crypto, failed clean decode, one glyph per frame status, and the slide
  switch knob staying in its track in both states.
