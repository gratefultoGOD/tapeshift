---
inclusion: always
---

# TapeShift product steering

## Purpose
TapeShift brings back cassette-era data storage (Kansas City Standard / CUTS-style FSK) for modern files.
A user turns a small file into a WAV recording that contains the data as audio tones, then later
recovers the exact file by demodulating that audio. Integrity is verified with SHA-256.

## Audiences
- Retro-computing enthusiasts, makers, digital-preservation hobbyists.
- Students learning modulation, DSP, error correction and data integrity.
- Developers experimenting with data-over-audio and offline media.

## Core promise (must always hold)
1. Encode: real file bytes -> versioned container -> framed, FEC-protected bits -> 2-FSK audio -> mono 16-bit PCM WAV.
2. Decode: WAV samples only -> timing recovery -> frames -> FEC -> container -> SHA-256 verified file.
3. Decoding works in a fresh session, another browser or another machine. Nothing but the audio is needed.

## Scope
- Phase 1 is software only. No tape deck, microphone capture, firmware, microcontroller or SDR is required or simulated as "real".
- Future roadmap (not built now): microphone/line-in decoding, validated cassette workflows, hardware loaders.

## Truthful claims
- Say "designed to be recordable to cassette" only. Do not claim cassette compatibility until tested with real hardware.
- Report only measured numbers. Placeholder or estimated metrics must be labelled as estimates.
- Never present data as recovered unless the file SHA-256 matches. Distinguish clean, corrected, rebuilt-from-parity, lost and auth-failed.
- Do not claim analog tape is better than modern storage or that recordings last indefinitely.
- Password protection may be advertised only when its tests pass (AES-256-GCM + Argon2id).

## Language
Repository files, UI copy, specs and submission material: clear English.
Milestone status reports to the project owner: Turkish.
