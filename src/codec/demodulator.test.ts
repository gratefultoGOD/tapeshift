import { describe, expect, it } from 'vitest';
import { computeDiscriminator, estimateLeader, highPass, presenceThreshold, recoverSymbols } from './demodulator';
import { modulate } from './modulator';
import { CODEWORD_BYTES, PROFILES, SYNC_WORD, type Profile } from './profiles';
import { seededBytes } from './prng';

const fs = 48000;
const tone = (hz: number, n: number, amp = 0.5) => new Float32Array(n).map((_, i) => amp * Math.sin((2 * Math.PI * hz * i) / fs));
const concat = (...parts: Float32Array[]) => {
  const out = new Float32Array(parts.reduce((a, p) => a + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
};
const rms = (x: Float32Array) => Math.sqrt(x.reduce((a, v) => a + v * v, 0) / x.length);

function frontEnd(x: Float32Array, p: Profile) {
  const sps = fs / p.baud;
  const filtered = highPass(x, fs, 0.15 * p.spaceHz);
  const disc = computeDiscriminator(filtered, fs, p.spaceHz, p.markHz, Math.round(sps), Math.max(1, Math.floor(Math.round(sps) / 20)));
  return { filtered, disc, stream: recoverSymbols(disc, sps) };
}

/** Index of the first stream bit after an exact sync-word match, or -1. */
function afterSync(bits: Uint8Array, count: number): number {
  let w = 0;
  for (let k = 0; k < count; k++) {
    w = ((w << 1) | bits[k]!) >>> 0;
    if (k >= 31 && w === SYNC_WORD) return k + 1;
  }
  return -1;
}

describe('highPass', () => {
  it('removes DC and passes the tones unchanged in level', () => {
    const dc = highPass(new Float32Array(48000).fill(0.5), fs, 180);
    expect(Math.abs(dc[dc.length - 1]!)).toBeLessThan(1e-4);
    const t = tone(1200, 48000);
    const y = highPass(t, fs, 180);
    expect(rms(y.subarray(4800)) / rms(t.subarray(4800))).toBeCloseTo(1, 2);
  });
});

describe('computeDiscriminator', () => {
  it('gives d near +1 on the mark tone, near -1 on the space tone, and the tone amplitude', () => {
    const p = PROFILES.reliable;
    const disc = computeDiscriminator(concat(tone(p.markHz, 4800), tone(p.spaceHz, 4800)), fs, p.spaceHz, p.markHz, 40, 2);
    expect(disc.d.length).toBe(4800);
    expect(disc.d[1200]).toBeGreaterThan(0.95);
    expect(disc.d[3600]).toBeLessThan(-0.95);
    expect(disc.amp[1200]).toBeCloseTo(0.5, 2);
  });

  it('is independent of gain', () => {
    const p = PROFILES.fast;
    const x = concat(tone(p.markHz, 2400), tone(p.spaceHz, 2400));
    const a = computeDiscriminator(x, fs, p.spaceHz, p.markHz, 20, 1);
    const b = computeDiscriminator(x.map((v) => v * 0.01), fs, p.spaceHz, p.markHz, 20, 1);
    for (const i of [600, 1200, 3000, 4000]) expect(b.d[i]).toBeCloseTo(a.d[i]!, 4);
  });
});

describe('presenceThreshold', () => {
  it('is 5% of the 99th percentile, never below -60 dBFS', () => {
    expect(presenceThreshold(new Float32Array(1000).fill(0.5))).toBeCloseTo(0.025, 6);
    expect(presenceThreshold(new Float32Array(1000))).toBe(0.001);
    expect(presenceThreshold(new Float32Array(0))).toBe(Infinity);
  });
});

describe('estimateLeader', () => {
  it('measures a leader played 2% fast', () => {
    const p = PROFILES.reliable;
    const x = concat(new Float32Array(12000), tone(p.markHz * 1.02, 48000, 0.7), new Float32Array(4800));
    const { filtered, disc } = frontEnd(x, p);
    const est = estimateLeader(filtered, disc)!;
    expect(est.speed).toBeCloseTo(1.02, 3);
    expect(est.measuredHz).toBeCloseTo(2448, 0);
  });

  it('finds nothing in silence', () => {
    const { filtered, disc } = frontEnd(new Float32Array(48000), PROFILES.reliable);
    expect(estimateLeader(filtered, disc)).toBeNull();
  });
});

describe('recoverSymbols', () => {
  it.each(['reliable', 'fast'] as const)('recovers every codeword bit of a clean %s frame', (id) => {
    const p = PROFILES[id];
    const cw = seededBytes(CODEWORD_BYTES, 5);
    const { stream } = frontEnd(modulate([cw], p, fs).samples, p);
    const start = afterSync(stream.bits, stream.count);
    expect(start).toBeGreaterThan(0);
    for (let j = 0; j < CODEWORD_BYTES * 8; j++) expect(stream.bits[start + j], `bit ${j}`).toBe((cw[j >> 3]! >> (7 - (j & 7))) & 1);
    expect(stream.period).toBeCloseTo(fs / p.baud, 1);
  });

  it.each(['reliable', 'fast'] as const)('keeps the final bit when the %s audio ends right after it (half-window rule)', (id) => {
    const p = PROFILES[id];
    const cw = seededBytes(CODEWORD_BYTES, 6);
    const sig = modulate([cw], p, fs);
    const cut = sig.samples.slice(0, sig.frames[0]!.endSample);
    const { stream } = frontEnd(cut, p);
    const start = afterSync(stream.bits, stream.count);
    expect(stream.count).toBeGreaterThanOrEqual(start + CODEWORD_BYTES * 8);
    expect(stream.bits[start + CODEWORD_BYTES * 8 - 1]).toBe(cw[CODEWORD_BYTES - 1]! & 1);
    expect(stream.pos[stream.count - 1]).toBeLessThanOrEqual(cut.length - 1);
  });

  it('returns an empty stream for silence', () => {
    expect(frontEnd(new Float32Array(9600), PROFILES.reliable).stream.count).toBe(0);
  });
});
