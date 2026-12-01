import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { niceStep, timeTicks } from './axis';

/** Frozen copy of the views' tick loop before the fix (b7ce9b3), with an iteration guard so it cannot hang a test. */
function legacyNiceStep(range: number, target: number): number {
  const raw = range / Math.max(1, target);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  for (const m of [1, 2, 5, 10]) if (raw <= m * mag) return m * mag;
  return 10 * mag;
}
function legacyTicks(durationSec: number, target: number, guard = 100_000) {
  const step = legacyNiceStep(durationSec, target);
  const out: Array<{ sec: number; frac: number; label: string }> = [];
  for (let t = 0; t <= durationSec + 1e-9; t += step) {
    if (out.length >= guard) return null; // the unfixed loop would never stop
    out.push({ sec: t, frac: t / durationSec, label: `${step < 1 ? t.toFixed(1) : Math.round(t)} s` });
  }
  return out;
}

describe('time axis (Bug 1)', () => {
  it('the unfixed loop never ends for a 0 s or infinite duration (exploration)', () => {
    expect(legacyTicks(0, 5)).toBeNull();
    expect(legacyTicks(Infinity, 5)).toBeNull();
  });

  it('Property 1: any duration gives at most target + 1 finite ticks and a positive finite step', () => {
    const weird = fc.oneof(
      fc.double(),
      fc.constantFrom(0, -0, -1, NaN, Infinity, -Infinity, Number.MIN_VALUE, 1e-12, 1 / 192000, 1e308),
    );
    fc.assert(
      fc.property(weird, fc.oneof(fc.integer({ min: -5, max: 1000 }), fc.constantFrom(NaN, Infinity)), (d, n) => {
        const ticks = timeTicks(d, n);
        const bound = Number.isFinite(n) ? Math.min(1000, Math.max(1, Math.floor(n))) + 1 : 2;
        expect(ticks.length).toBeLessThanOrEqual(bound);
        for (const t of ticks) {
          expect(Number.isFinite(t.sec)).toBe(true);
          expect(Number.isFinite(t.frac)).toBe(true);
        }
        const s = niceStep(d, n);
        expect(Number.isFinite(s) && s > 0).toBe(true);
      }),
      { numRuns: 2000, seed: 17 },
    );
  });

  it('Property 2: real audio durations get exactly the ticks the views drew before', () => {
    fc.assert(
      fc.property(fc.double({ min: 1 / 192000, max: 7200, noNaN: true }), fc.integer({ min: 2, max: 1000 }), (d, n) => {
        expect(timeTicks(d, n)).toEqual(legacyTicks(d, n));
        expect(niceStep(d, n)).toBe(legacyNiceStep(d, n));
      }),
      { numRuns: 2000, seed: 18 },
    );
    expect(timeTicks(50.35, 9).map((t) => t.label)).toEqual(['0 s', '10 s', '20 s', '30 s', '40 s', '50 s']);
  });

  it('a zero-sample recording draws no ticks', () => {
    expect(timeTicks(0, 8)).toEqual([]);
  });
});
