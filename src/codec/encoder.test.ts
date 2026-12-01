import { describe, expect, it } from 'vitest';
import { encodeFile, estimateEncoding } from './encoder';
import { KDF_ARGON2ID } from './crypto';
import { seededBytes } from './prng';

const CHEAP = { id: KDF_ARGON2ID, memoryKiB: 8192, iterations: 1, parallelism: 1 };

describe('estimateEncoding', () => {
  it.each([
    ['text, plain', new TextEncoder().encode('abc '.repeat(300)), false],
    ['random, plain', seededBytes(5000, 1), false],
    ['random, encrypted', seededBytes(1000, 2), true],
    ['empty, encrypted', new Uint8Array(0), true],
  ] as const)('matches a real encode exactly (%s)', async (_l, bytes, encrypted) => {
    const input = { bytes, name: 'estimate-me.bin', mime: 'application/octet-stream' };
    const estimates = estimateEncoding(input, encrypted);
    for (const est of estimates) {
      const real = await encodeFile(input, { profile: est.profile, ...(encrypted ? { password: 'pw', kdf: CHEAP } : {}) });
      expect(est.containerBytes).toBe(real.stats.containerBytes);
      expect(est.dataFrames).toBe(real.stats.dataFrames);
      expect(est.parityFrames).toBe(real.stats.parityFrames);
      expect(est.wavBytes).toBe(real.wav.length);
      expect(est.durationSec).toBeCloseTo(real.stats.durationSec, 9);
    }
  });

  it.each(['turbo', 'toString', '__proto__', 'constructor', 'hasOwnProperty', '', 'FAST'])(
    'rejects the unknown profile %j with INVALID_INPUT before any key derivation',
    async (id) => {
      // A KDF cost outside the allowed bounds would fail with CONTAINER_INVALID if key derivation ran first.
      const badKdf = { id: KDF_ARGON2ID, memoryKiB: 1, iterations: 1, parallelism: 1 };
      await expect(
        encodeFile({ bytes: seededBytes(10, 1), name: 'x.bin' }, { profile: id as never, password: 'pw', kdf: badKdf }),
      ).rejects.toMatchObject({ code: 'INVALID_INPUT', message: expect.stringContaining(JSON.stringify(id)) });
    },
  );

  it('treats a null profile like no profile (Reliable)', async () => {
    const r = await encodeFile({ bytes: seededBytes(10, 1), name: 'x.bin' }, { profile: null as never });
    expect(r.stats.profile).toBe('reliable');
  });

  it('reports encode statistics consistently', async () => {
    const r = await encodeFile({ bytes: seededBytes(2048, 3), name: 's.bin' }, { profile: 'fast' });
    expect(r.stats.baud).toBe(2400);
    expect(r.stats.wavBytes).toBe(r.wav.length);
    expect(r.stats.netBitsPerSecond).toBeCloseTo((2048 * 8) / r.stats.durationSec, 6);
    expect(r.frames.length).toBe(r.stats.dataFrames + r.stats.parityFrames);
    expect(r.frames[0]!.startSample).toBeGreaterThan(0);
  });
});
