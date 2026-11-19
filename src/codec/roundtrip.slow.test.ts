/** Property 1 (Round trip) through real audio, randomized with fast-check. Slow project. */
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { decodeRecording, encodeFile, sanitizeFilename, toHex } from './index';

describe('Property 1: round trip through audio', () => {
  it('decode(encode(bytes, name)) returns the same bytes and the sanitized name', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.uint8Array({ minLength: 0, maxLength: 2500 }),
        fc.string({ unit: 'grapheme', maxLength: 60 }),
        fc.constantFrom('reliable' as const, 'fast' as const),
        async (bytes, name, profile) => {
          const enc = await encodeFile({ bytes, name }, { profile });
          const r = await decodeRecording(new Uint8Array(enc.wav));
          expect(r.status).toBe('recovered');
          expect(toHex(r.file!.bytes)).toBe(toHex(bytes));
          expect(r.file!.name).toBe(sanitizeFilename(name));
          expect(r.profile).toBe(profile);
        },
      ),
      { numRuns: 30, seed: 2026 },
    );
  });
});
