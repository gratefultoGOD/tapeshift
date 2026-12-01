import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { GF_EXP, GF_LOG, gfDiv, gfInverse, gfMul, gfPow, polyAdd, polyDiv, polyEval, polyMul } from './gf256';

const elem = fc.integer({ min: 0, max: 255 });
const nonzero = fc.integer({ min: 1, max: 255 });
const poly = (min: number, max: number) => fc.array(elem, { minLength: min, maxLength: max });

describe('GF(2^8), primitive polynomial 0x11d', () => {
  it('has consistent exp/log tables and 2 generates every non-zero element', () => {
    for (let a = 1; a < 256; a++) expect(GF_EXP[GF_LOG[a]!]).toBe(a);
    for (let i = 0; i < 257; i++) expect(GF_EXP[i + 255]).toBe(GF_EXP[i]);
    expect(new Set(Array.from({ length: 255 }, (_, i) => gfPow(2, i))).size).toBe(255);
    expect(gfMul(0x80, 2)).toBe(0x1d);
  });

  it('multiplication is commutative, associative and distributes over addition (XOR)', () => {
    fc.assert(
      fc.property(elem, elem, elem, (a, b, c) => {
        expect(gfMul(a, b)).toBe(gfMul(b, a));
        expect(gfMul(gfMul(a, b), c)).toBe(gfMul(a, gfMul(b, c)));
        expect(gfMul(a, b ^ c)).toBe(gfMul(a, b) ^ gfMul(a, c));
      }),
      { numRuns: 500, seed: 1 },
    );
  });

  it('division and inverse undo multiplication', () => {
    fc.assert(
      fc.property(elem, nonzero, (a, b) => {
        expect(gfDiv(gfMul(a, b), b)).toBe(a);
        expect(gfMul(b, gfInverse(b))).toBe(1);
      }),
      { numRuns: 500, seed: 2 },
    );
    expect(() => gfDiv(1, 0)).toThrow();
    expect(() => gfInverse(0)).toThrow();
  });

  it('powers are periodic and negative powers are inverses', () => {
    fc.assert(
      fc.property(nonzero, fc.integer({ min: -600, max: 600 }), (a, k) => {
        expect(gfMul(gfPow(a, k), gfPow(a, -k))).toBe(1);
        expect(gfPow(a, k + 255)).toBe(gfPow(a, k));
      }),
      { numRuns: 500, seed: 3 },
    );
    expect(gfPow(0, 0)).toBe(1);
    expect(gfPow(0, 5)).toBe(0);
  });

  it('polynomial helpers: evaluating a product, and dividend = quotient * divisor + remainder', () => {
    fc.assert(
      fc.property(poly(1, 12), poly(1, 12), elem, (p, q, x) => {
        expect(polyEval(polyMul(p, q), x)).toBe(gfMul(polyEval(p, x), polyEval(q, x)));
        expect(polyEval(polyAdd(p, q), x)).toBe(polyEval(p, x) ^ polyEval(q, x));
      }),
      { numRuns: 300, seed: 4 },
    );
    fc.assert(
      fc.property(poly(0, 8), poly(8, 20), (tail, dividend) => {
        const divisor = [1, ...tail]; // monic
        fc.pre(dividend.length >= divisor.length);
        const [quot, rem] = polyDiv(dividend, divisor);
        expect(polyAdd(polyMul(quot, divisor), rem)).toEqual(dividend);
        expect(rem.length).toBe(divisor.length - 1);
      }),
      { numRuns: 300, seed: 5 },
    );
  });
});
