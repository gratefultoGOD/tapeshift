import { describe, expect, it } from 'vitest';
import { frameBits, modulate, signalLayout } from './modulator';
import { CODEWORD_BYTES, FRAME_BITS, LEAD_SILENCE_S, OUTPUT_AMPLITUDE, PREAMBLE_BITS, PROFILES, SYNC_WORD } from './profiles';
import { seededBytes } from './prng';

const fs = 48000;

describe('frameBits', () => {
  it('lays out alternating preamble, sync word and codeword, MSB first', () => {
    const cw = seededBytes(CODEWORD_BYTES, 1);
    const bits = frameBits(cw);
    expect(bits.length).toBe(FRAME_BITS);
    for (let i = 0; i < PREAMBLE_BITS; i++) expect(bits[i]).toBe(i & 1);
    let sync = 0;
    for (let i = 0; i < 32; i++) sync = ((sync << 1) | bits[PREAMBLE_BITS + i]!) >>> 0;
    expect(sync).toBe(SYNC_WORD);
    const back = new Uint8Array(CODEWORD_BYTES);
    for (let j = 0; j < CODEWORD_BYTES * 8; j++) back[j >> 3]! |= bits[PREAMBLE_BITS + 32 + j]! << (7 - (j & 7));
    expect(back).toEqual(cw);
  });
});

describe('modulate', () => {
  it.each(['reliable', 'fast'] as const)('matches signalLayout exactly (%s)', (id) => {
    const p = PROFILES[id];
    for (const n of [1, 3]) {
      const cws = Array.from({ length: n }, (_, i) => seededBytes(CODEWORD_BYTES, 10 + i));
      const sig = modulate(cws, p, fs);
      const layout = signalLayout(p, n, fs);
      const sps = fs / p.baud;
      expect(sig.samples.length).toBe(layout.totalSamples);
      expect(sig.symbolCount).toBe(layout.symbolCount);
      expect(sig.leaderEndSample).toBe(layout.lead + Math.round(layout.leaderSymbols * sps));
      sig.frames.forEach((f, i) => {
        expect(f.index).toBe(i);
        expect(f.endSample - f.startSample).toBe(Math.round(FRAME_BITS * sps));
        expect(f.payloadStartSample - f.startSample).toBe(Math.round((PREAMBLE_BITS + 32) * sps));
        if (i > 0) expect(f.startSample).toBe(sig.frames[i - 1]!.endSample);
      });
    }
  });

  it('is deterministic, phase-continuous, faded at the edges and within the output level', () => {
    const p = PROFILES.fast;
    const cws = [seededBytes(CODEWORD_BYTES, 3)];
    const a = modulate(cws, p, fs).samples;
    expect(modulate(cws, p, fs).samples).toEqual(a);
    const lead = Math.round(LEAD_SILENCE_S * fs);
    for (let i = 0; i < lead; i++) expect(a[i]).toBe(0);
    expect(Math.abs(a[lead + 1]!)).toBeLessThan(0.01);
    const maxStep = OUTPUT_AMPLITUDE * ((2 * Math.PI * p.markHz) / fs) + 0.01;
    let peak = 0;
    for (let n = 1; n < a.length; n++) {
      peak = Math.max(peak, Math.abs(a[n]!));
      expect(Math.abs(a[n]! - a[n - 1]!)).toBeLessThanOrEqual(maxStep);
    }
    expect(peak).toBeLessThanOrEqual(OUTPUT_AMPLITUDE);
    expect(peak).toBeGreaterThan(0.69);
  });
});
