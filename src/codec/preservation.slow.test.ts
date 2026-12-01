/**
 * Golden preservation check (slow project). decode-baseline.json was captured from commit b7ce9b3, before the
 * robustness-and-honesty fixes (scripts/capture-decode-baseline.ts). Every corpus decode must still produce the same
 * observable report. Statuses, codes, messages, warnings, frame statuses, counts and the recovered file must be
 * identical. Floating-point estimates are compared within a small tolerance and sample positions within one sample,
 * because Math functions may differ in the last digit on another JavaScript engine (CI runs Node 22).
 * The one intended difference: a speed ratio is reported only when a leader was measured (Bug 5).
 */
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildCorpus, decodeCorpus, type DecodeSummary } from './__fixtures__/decode-corpus';
import baseline from './__fixtures__/decode-baseline.json';

type Value = number | string | null;
const TOL = { speedRatio: 1e-6, leaderHz: 1e-3, peakDbfs: 1e-3, snrDbEstimate: 1e-3, symbolPeriod: 1e-6 } as const;
type Approx = keyof typeof TOL;

function close(actual: Value, expected: Value, tol: number, what: string) {
  if (typeof actual === 'number' && typeof expected === 'number') expect(Math.abs(actual - expected), what).toBeLessThanOrEqual(tol);
  else expect(actual, what).toEqual(expected);
}

const num = (s: string | undefined): Value => (s === undefined || s === '' ? null : Number(s));

/** Frame strings are index:kind:status:start:end:sync:corrected:erasures:raw:snr:prediction (decode-corpus.ts). */
function compareFrames(actual: string[], expected: string[], id: string) {
  expect(actual.length, `${id}: frame count`).toBe(expected.length);
  actual.forEach((a, i) => {
    const x = a.split(':');
    const y = expected[i]!.split(':');
    const what = `${id}: frame ${i}`;
    expect([...x.slice(0, 3), ...x.slice(5, 9), x[10]], what).toEqual([...y.slice(0, 3), ...y.slice(5, 9), y[10]]);
    close(num(x[3]), num(y[3]), 1, `${what} start`);
    close(num(x[4]), num(y[4]), 1, `${what} end`);
    close(num(x[9]), num(y[9]), 1e-3, `${what} SNR`);
  });
}

/** Everything except the approximate fields, the frames and the preview position, which are compared separately. */
function exact(s: DecodeSummary) {
  const out: Record<string, unknown> = { ...s, frames: null, preview: s.preview ? { ...s.preview, startSample: null } : null };
  for (const k of Object.keys(TOL)) delete out[k];
  return out;
}

describe('golden decode baseline', () => {
  it('every corpus recording decodes as before the fixes (apart from Bug 5 speed honesty)', async () => {
    const entries = await buildCorpus(new Uint8Array(readFileSync('public/samples/field-notes.txt')));
    const now = await decodeCorpus(entries);
    const before = baseline.entries as Record<string, DecodeSummary>;
    expect(Object.keys(now).sort()).toEqual(Object.keys(before).sort());
    let unmeasured = 0;
    for (const [id, actual] of Object.entries(now)) {
      const expected = { ...before[id]! };
      if (expected.leaderHz === null) {
        // Bug 5: without an accepted leader the old report claimed a measured speed of 1.
        if (expected.profile !== null) unmeasured++;
        expected.speedRatio = null;
      }
      expect(exact(actual), id).toEqual(exact(expected));
      for (const k of Object.keys(TOL) as Approx[]) close(actual[k], expected[k], TOL[k], `${id}: ${k}`);
      compareFrames(actual.frames, expected.frames, id);
      close(actual.preview?.startSample ?? null, expected.preview?.startSample ?? null, 1, `${id}: preview start`);
    }
    // The leaderless recording and the Fast "heavy hiss" runs (seeds 1-3) recover without a measured leader.
    expect(unmeasured).toBeGreaterThanOrEqual(4);
  });
});
