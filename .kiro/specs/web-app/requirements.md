# Requirements Document

## Introduction

The TapeShift web app wraps the audio codec in a judge-friendly, privacy-preserving browser experience:
Store to Tape (encode), Recover from Tape (decode), Signal Lab (damage and inspect), How it works, and a guided demo.
Everything runs locally in the browser; the codec runs in a Web Worker.

## Glossary

- **App**: the static React application in `src/app/`.
- **Worker**: the module Web Worker in `src/worker/` that runs the codec.
- **Sample files**: `public/samples/field-notes.txt` and `tiny-cassette.png`, created for this project.
- **Sample recordings**: WAVs generated from the sample note by `npm run samples` using the real encoder.

## Requirements

### Requirement 1: Store to Tape

**User Story:** As a user, I want to turn a file into a recording and see exactly what was produced.

#### Acceptance Criteria

1. WHEN a user selects or drops a file of at most 16 KiB, THE App SHALL show its name, MIME type, byte size and SHA-256.
2. IF the file is larger than 16 KiB, THEN THE App SHALL reject it before reading it fully and explain the limit.
3. THE App SHALL show the exact recording duration and frame counts for each profile before encoding.
4. WHEN the user encodes, THE App SHALL show a playable recording, a waveform with leader/data/parity lanes, a spectrogram with Hz and seconds axes, and the measured encode statistics.
5. THE App SHALL let the user download the WAV as `<name>.tapeshift.wav`.

### Requirement 2: Recover from Tape

**User Story:** As a judge, I want to load a WAV in a fresh session and get the verified file back.

#### Acceptance Criteria

1. WHEN a user loads a WAV, THE App SHALL decode it in the Worker from the WAV bytes only and show stage progress.
2. WHEN decoding is verified, THE App SHALL show the file, a safe preview (plain text or raster image only), both SHA-256 values and a download button with the sanitized filename.
3. IF decoding fails, THEN THE App SHALL show the reason and the usable data percentage, and SHALL NOT offer a file.
4. WHEN a recording is password protected, THE App SHALL ask for the password and decrypt without re-demodulating.
5. THE App SHALL show the frame map (clean, corrected, rebuilt, lost), signal statistics labelled as measured or estimated, and the decided bits around the first sync word.

### Requirement 3: Signal Lab

**User Story:** As a student, I want to damage a recording reproducibly and compare the result with the clean copy.

#### Acceptance Criteria

1. THE App SHALL offer presets whose expected outcome is asserted by the slow test suite, and custom controls for noise, gain, drift, dropouts, speed, low-pass and hum, plus a seed.
2. WHEN the user runs an experiment, THE App SHALL decode the damaged audio and show clean vs damaged results side by side, with dropout spans marked.
3. THE App SHALL let the user download the damaged WAV.

### Requirement 4: Guided demo

**User Story:** As a judge with one minute, I want a guided path through the whole promise.

#### Acceptance Criteria

1. THE App SHALL guide: load sample, encode, download, reload, recover, verified.
2. WHEN the user reloads during the demo, THE App SHALL keep only the demo step name in sessionStorage and SHALL NOT keep any file or recording data.

### Requirement 5: Privacy, accessibility, quality

#### Acceptance Criteria

1. THE App SHALL make no network requests other than loading its own static files; the production build SHALL set a Content-Security-Policy with `connect-src 'self'`.
2. THE App SHALL be operable by keyboard (tabs with arrow keys, labelled controls, visible focus) and SHALL not rely on colour alone for frame status.
3. THE App SHALL respect `prefers-reduced-motion`.
4. THE App SHALL pass `npm run typecheck`, `npm run lint`, and the Playwright journeys in `e2e/`.

### Requirement 6: Haunting interface (Costume Contest)

**User Story:** As a judge, I want a haunting interface whose spooky parts help me understand what the decoder did.

Added after the redesign, to record it: the redesign was built straight from the owner's brief, then written down here.

#### Acceptance Criteria

1. THE App SHALL present itself as a 1970s data cassette recorder (deck panels, piano-key section keys, phosphor screens, a paper J-card) using only original SVG and CSS artwork and local fonts.
2. WHILE a recording plays, THE App SHALL move a VU needle with the real output level measured by a Web Audio analyser, and SHALL draw the scope from the same audio.
3. THE App SHALL derive the decode stage lamps only from the decoder's progress and the report's stop point, and SHALL stamp "VERIFIED" only on a recovered, SHA-256-verified file.
4. THE App SHALL show each frame status with its own glyph (clean, corrected, rebuilt, lost) in addition to colour.
5. THE App SHALL show the SNR estimate on a needle meter labelled as an estimate, with the measured recovery limit of the profile marked.
6. WHEN `prefers-reduced-motion` is set, THE App SHALL stop reels, lamp flicker and entrance animations.
