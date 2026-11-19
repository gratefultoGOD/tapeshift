/**
 * GF(2^8) arithmetic with primitive polynomial x^8 + x^4 + x^3 + x^2 + 1 (0x11d) and generator 2.
 * Same field and conventions as the Python `reedsolo` reference (used as a test oracle).
 */
export const PRIM_POLY = 0x11d;
export const FIELD_CHARAC = 255;

export const GF_EXP = new Uint8Array(512);
export const GF_LOG = new Uint8Array(256);

(() => {
  let x = 1;
  for (let i = 0; i < FIELD_CHARAC; i++) {
    GF_EXP[i] = x;
    GF_LOG[x] = i;
    x <<= 1;
    if (x & 0x100) x ^= PRIM_POLY;
  }
  for (let i = FIELD_CHARAC; i < 512; i++) GF_EXP[i] = GF_EXP[i - FIELD_CHARAC]!;
})();

export function gfMul(a: number, b: number): number {
  if (a === 0 || b === 0) return 0;
  return GF_EXP[GF_LOG[a]! + GF_LOG[b]!]!;
}

export function gfDiv(a: number, b: number): number {
  if (b === 0) throw new Error('GF(256) division by zero');
  if (a === 0) return 0;
  return GF_EXP[(GF_LOG[a]! + FIELD_CHARAC - GF_LOG[b]!) % FIELD_CHARAC]!;
}

/** a^power for any integer power (negative powers allowed, a != 0). */
export function gfPow(a: number, power: number): number {
  if (a === 0) return power === 0 ? 1 : 0;
  const e = (((GF_LOG[a]! * power) % FIELD_CHARAC) + FIELD_CHARAC) % FIELD_CHARAC;
  return GF_EXP[e]!;
}

export function gfInverse(a: number): number {
  if (a === 0) throw new Error('GF(256) inverse of zero');
  return GF_EXP[FIELD_CHARAC - GF_LOG[a]!]!;
}

// Polynomials are number arrays with the highest-degree coefficient first.

export function polyScale(p: readonly number[], x: number): number[] {
  return p.map((c) => gfMul(c, x));
}

export function polyAdd(p: readonly number[], q: readonly number[]): number[] {
  const r = new Array<number>(Math.max(p.length, q.length)).fill(0);
  for (let i = 0; i < p.length; i++) r[i + r.length - p.length] = p[i]!;
  for (let i = 0; i < q.length; i++) r[i + r.length - q.length]! ^= q[i]!;
  return r;
}

export function polyMul(p: readonly number[], q: readonly number[]): number[] {
  const r = new Array<number>(p.length + q.length - 1).fill(0);
  for (let j = 0; j < q.length; j++) {
    const qj = q[j]!;
    if (qj === 0) continue;
    for (let i = 0; i < p.length; i++) r[i + j]! ^= gfMul(p[i]!, qj);
  }
  return r;
}

export function polyEval(p: readonly number[], x: number): number {
  let y = p[0] ?? 0;
  for (let i = 1; i < p.length; i++) y = gfMul(y, x) ^ p[i]!;
  return y;
}

/** Synthetic division by a monic divisor. Returns [quotient, remainder]. */
export function polyDiv(dividend: readonly number[], divisor: readonly number[]): [number[], number[]] {
  const out = dividend.slice();
  const steps = dividend.length - (divisor.length - 1);
  for (let i = 0; i < steps; i++) {
    const coef = out[i]!;
    if (coef === 0) continue;
    for (let j = 1; j < divisor.length; j++) {
      const dj = divisor[j]!;
      if (dj !== 0) out[i + j]! ^= gfMul(dj, coef);
    }
  }
  // Clamp: JS treats negative slice indices as "from the end", Python-style code assumes "empty".
  const sep = Math.max(0, out.length - (divisor.length - 1));
  return [out.slice(0, sep), out.slice(sep)];
}
