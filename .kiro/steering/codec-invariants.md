---
inclusion: fileMatch
fileMatchPattern: ["src/codec/**/*.ts", "src/worker/**/*.ts", "scripts/**/*.ts"]
---

# Codec invariants (do not break)

1. **Audio carries the data.** The WAV contains only `fmt ` and `data` chunks. Payload bytes exist only as
   modulated PCM samples. No metadata chunk, sidecar, storage, cache or filename may carry payload.
2. **Stateless decoding.** `decodeRecording()` takes WAV bytes (and optionally a password) and nothing else.
   It must not read encoder state, globals, storage or caches.
3. **Byte-exact round trip.** For every accepted input, decode(encode(file)) returns identical bytes,
   identical sanitized name, and SHA-256 equality is checked before reporting success.
4. **No fabricated recovery.** A file is returned only when SHA-256 (and GCM tag if encrypted) verifies.
   Partial results are reported as partial and never offered as the verified file.
5. **Real FEC only.** Reed-Solomon over GF(2^8), poly 0x11d, fcr 0, generator 2. Every change to
   `gf256.ts` / `reed-solomon.ts` must keep the reedsolo oracle vectors passing.
6. **Validate before trust.** Every frame passes RS decoding *and* CRC-32 before its header is used.
   Header fields are range-checked before any allocation based on them.
7. **Versioned formats.** Container magic `TAPE` v1, frame magic `TS` v1. Any layout change bumps the version
   and keeps the decoder able to reject unknown versions with a clear error.
8. **Determinism.** Without encryption, the same file + name + MIME + profile produces identical WAV bytes.
   Impairments are seeded; the same seed gives the same damaged audio.
9. **Bounded resources.** Respect the caps in `profiles.ts` (file size, WAV size, duration, frame counts).
   Decompression is bounded by the declared original size.
10. **Honest metrics.** Metrics shown to users are computed from the signal or the decode, and estimates are labelled.
