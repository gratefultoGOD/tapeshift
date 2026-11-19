import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { rsDecode, rsEncode } from './reed-solomon';
import { gfDiv, gfInverse, gfMul, gfPow } from './gf256';
import { TapeShiftError } from './errors';
import { toHex } from './bytes';

interface Vector {
  nsym: number;
  message: string;
  codeword: string;
  received: string;
  erasures: number[];
  errors: number;
  expect: { ok: true; message: string } | { ok: false };
}

const fixture = JSON.parse(
  readFileSync(new URL('./__fixtures__/rs-vectors.json', import.meta.url), 'utf8'),
) as { generator: string; vectors: Vector[] };

const hex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));

describe('GF(2^8)', () => {
  it('has a multiplicative inverse for every non-zero element', () => {
    for (let a = 1; a < 256; a++) expect(gfMul(a, gfInverse(a))).toBe(1);
  });

  it('division undoes multiplication', () => {
    for (let a = 0; a < 256; a += 7) for (let b = 1; b < 256; b += 11) expect(gfDiv(gfMul(a, b), b)).toBe(a);
  });

  it('generator 2 has order 255', () => {
    expect(gfPow(2, 255)).toBe(1);
    const seen = new Set<number>();
    for (let i = 0; i < 255; i++) seen.add(gfPow(2, i));
    expect(seen.size).toBe(255);
  });
});

describe('Reed-Solomon vs reedsolo 1.7.0 oracle', () => {
  it('fixture comes from the reference implementation', () => {
    expect(fixture.generator).toBe('reedsolo 1.7.0');
    expect(fixture.vectors.length).toBeGreaterThanOrEqual(100);
  });

  it.each(fixture.vectors.map((v, i) => [i, v] as const))('vector %i: parity and decode outcome match', (_i, v) => {
    const msg = hex(v.message);
    expect(toHex(rsEncode(msg, v.nsym))).toBe(v.codeword);

    let ours: { ok: true; message: string } | { ok: false };
    try {
      ours = { ok: true, message: toHex(rsDecode(hex(v.received), v.nsym, v.erasures).message) };
    } catch (e) {
      expect(e).toBeInstanceOf(TapeShiftError);
      ours = { ok: false };
    }
    expect(ours).toEqual(v.expect);
  });
});

describe('Reed-Solomon properties', () => {
  it('Property 2: corrects any 2e + f <= nsym pattern', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 2, max: 40 }).chain((nsym) =>
          fc.record({
            nsym: fc.constant(nsym),
            msg: fc.uint8Array({ minLength: 1, maxLength: 255 - nsym }),
            seed: fc.integer(),
            f: fc.integer({ min: 0, max: nsym }),
          }),
        ),
        ({ nsym, msg, seed, f }) => {
          const cw = rsEncode(msg, nsym);
          const n = cw.length;
          const e = Math.floor((nsym - f) / 2);
          // Deterministic position choice from the seed.
          const order = Array.from({ length: n }, (_, i) => i);
          let s = seed >>> 0;
          for (let i = n - 1; i > 0; i--) {
            s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
            const j = s % (i + 1);
            [order[i], order[j]] = [order[j]!, order[i]!];
          }
          const fCount = Math.min(f, n);
          const erasures = order.slice(0, fCount);
          const errors = order.slice(fCount, Math.min(n, fCount + e));
          const bad = cw.slice();
          for (const p of erasures) bad[p] = (bad[p]! + 77) & 0xff;
          for (const p of errors) bad[p] = bad[p]! ^ (1 + (p % 255));
          const res = rsDecode(bad, nsym, erasures);
          expect(toHex(res.message)).toBe(toHex(msg));
        },
      ),
      { numRuns: 300, seed: 42 },
    );
  });

  it('reports the number of corrected bytes', () => {
    const msg = Uint8Array.from({ length: 150 }, (_, i) => i);
    const cw = rsEncode(msg, 32);
    const bad = cw.slice();
    bad[3]! ^= 0xff;
    bad[100]! ^= 0x01;
    bad[170]! ^= 0x10;
    const res = rsDecode(bad, 32);
    expect(res.correctedCount).toBe(3);
    expect(res.errataPositions.sort((a, b) => a - b)).toEqual([3, 100, 170]);
  });

  it('rebuilds erasures only (outer-code mode)', () => {
    const msg = Uint8Array.from({ length: 9 }, (_, i) => i * 17);
    const cw = rsEncode(msg, 2);
    const bad = cw.slice();
    bad[0] = 0;
    bad[5] = 0;
    expect(Array.from(rsDecode(bad, 2, [0, 5], true).message)).toEqual(Array.from(msg));
  });

  it('throws RS_UNCORRECTABLE beyond capacity rather than returning garbage silently', () => {
    const msg = Uint8Array.from({ length: 20 }, (_, i) => i);
    const cw = rsEncode(msg, 4);
    expect(() => rsDecode(cw, 4, [0, 1, 2, 3, 4])).toThrow(TapeShiftError);
  });
});
