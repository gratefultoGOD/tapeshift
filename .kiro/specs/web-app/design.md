# Design Document: web-app

## Architecture

```mermaid
flowchart LR
  UI[React pages] -- postMessage bytes --> W[codec.worker.ts]
  W -- encodeFile / decodeRecording / applyImpairments --> C[src/codec]
  W -- result + SignalView (peaks, spectrogram) --> UI
```

- `src/app/lib/codecClient.ts`: one lazily created module worker, request ids, progress callbacks, typed errors.
- `src/worker/protocol.ts`: `encode`, `decode`, `unlock`, `impair` requests. The worker keeps no state between requests.
- Visual data (`waveformPeaks`, `spectrogram`) is computed in the worker from the same samples the decoder sees.

## State boundaries

| State | Lives in | Persisted |
| --- | --- | --- |
| Selected file, password fields | `StorePage` | never |
| Last encode result (WAV bytes) | `App` (for Signal Lab source) | never |
| Decode result, recovered file | `RecoverPage` / `LabPage` | never |
| Demo step name | `App`, sessionStorage only across the demo reload | step name only |

The Recover tab decodes only bytes the user provides (file input or bundled sample WAV); it never reads the Store result.

## Components

`Dropzone`, `Cassette` (original SVG), `AudioPlayer` (Web Audio `AnalyserNode` scope), `WaveformView` and
`SpectrogramView` (canvas, axes in seconds and Hz, profile tones marked), `FrameMap`, `BitsView`, `HashCompare`,
`FilePreview` (text and PNG/JPEG/GIF/WebP only, via `<img>`), `DecodeResult`, `DemoGuide`.

## Visual language

Dark warm neutrals (stone), amber accent (tape label / VU), emerald = verified, amber = corrected, sky = rebuilt,
rose = lost/failed. Parity frames are circles, data frames squares, so status is not colour-only. System fonts only.

## Security

- Production CSP: `default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; object-src 'none'; ...`
  (`'wasm-unsafe-eval'` is required for Argon2id in WebAssembly). The dev server omits it for React Fast Refresh.
- No HTML/SVG rendering of recovered data. Downloads use the codec's sanitized filename.

## Testing

Playwright journeys against the production build in installed Chrome (`e2e/journey.spec.ts`):
encode -> download -> new browser context -> decode -> byte compare; guided demo with a real reload; sample recordings;
Signal Lab recoverable and failing presets; password locked/wrong/right. Console errors fail the tests.
