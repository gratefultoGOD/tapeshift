import { describe, expect, it } from 'vitest';
import { applyImpairments } from './impairments';

const tone = new Float32Array(48000).map((_, n) => (n > 4800 && n < 43200 ? 0.7 * Math.sin((2 * Math.PI * 2400 * n) / 48000) : 0));

describe('impairment simulator', () => {
  const settings = { seed: 99, noiseSnrDb: 10, gainDb: -3, dropouts: { count: 2, lengthMs: 20 }, hum: { hz: 50, dbfs: -30 } };

  it('Property 5: same seed and settings give identical samples', () => {
    const a = applyImpairments(tone, 48000, settings).samples;
    const b = applyImpairments(tone, 48000, settings).samples;
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(true);
  });

  it('a different seed gives different noise', () => {
    const a = applyImpairments(tone, 48000, settings).samples;
    const b = applyImpairments(tone, 48000, { ...settings, seed: 100 }).samples;
    expect(Buffer.from(a.buffer).equals(Buffer.from(b.buffer))).toBe(false);
  });

  it('does not modify its input', () => {
    const copy = tone.slice();
    applyImpairments(tone, 48000, settings);
    expect(copy).toEqual(tone);
  });

  it('adds noise at the requested SNR', () => {
    const out = applyImpairments(tone, 48000, { seed: 1, noiseSnrDb: 10 }).samples;
    let sig = 0;
    let noise = 0;
    for (let n = 4801; n < 43200; n++) {
      sig += tone[n]! * tone[n]!;
      noise += (out[n]! - tone[n]!) ** 2;
    }
    expect(10 * Math.log10(sig / noise)).toBeCloseTo(10, 0);
  });

  it('silences dropout spans and changes length with speed', () => {
    const r = applyImpairments(tone, 48000, { seed: 3, dropouts: { count: 1, lengthMs: 10 } });
    const [s, e] = r.dropoutSpans[0]!;
    expect(e - s).toBe(480);
    for (let n = s; n < e; n++) expect(r.samples[n]).toBe(0);
    expect(applyImpairments(tone, 48000, { seed: 1, speed: 1.05 }).samples.length).toBeLessThan(tone.length);
  });
});
