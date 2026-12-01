import { describe, expect, it } from 'vitest';
import { fft, spectrogram, waveformPeaks } from './analysis';
import { mulberry32 } from './prng';

describe('waveformPeaks', () => {
  it('returns min and max per column', () => {
    const { peaks, columns } = waveformPeaks(Float32Array.of(0, 0.5, -0.25, 1, -1, 0.1), 3);
    expect(columns).toBe(3);
    expect(Array.from(peaks)).toEqual([0, 0.5, -0.25, 1, -1, Math.fround(0.1)]);
  });

  it('never asks for more columns than samples, and survives empty input', () => {
    expect(waveformPeaks(new Float32Array(5), 100).columns).toBe(5);
    expect(waveformPeaks(new Float32Array(0), 100).columns).toBe(1);
  });
});

describe('fft', () => {
  it('matches a direct DFT on seeded input', () => {
    const n = 64;
    const r = mulberry32(9);
    const x = Float64Array.from({ length: n }, () => r() - 0.5);
    const re = x.slice();
    const im = new Float64Array(n);
    fft(re, im);
    for (let k = 0; k < n; k++) {
      let sr = 0;
      let si = 0;
      for (let t = 0; t < n; t++) {
        sr += x[t]! * Math.cos((-2 * Math.PI * k * t) / n);
        si += x[t]! * Math.sin((-2 * Math.PI * k * t) / n);
      }
      expect(re[k]).toBeCloseTo(sr, 9);
      expect(im[k]).toBeCloseTo(si, 9);
    }
  });
});

describe('spectrogram', () => {
  it('reads a full-scale sine as 0 dBFS in its bin and quiet far away', () => {
    const fs = 48000;
    const x = new Float32Array(fs).map((_, n) => Math.sin((2 * Math.PI * 1500 * n) / fs)); // bin 32 of 1024
    const s = spectrogram(x, fs, 20, 6000);
    expect(s.binHz).toBe(46.875);
    for (let c = 0; c < s.columns; c++) {
      expect(s.data[c * s.bins + 32]).toBeGreaterThanOrEqual(250);
      expect(s.data[c * s.bins + 100]).toBeLessThan(30);
    }
  });

  it('handles input shorter than one FFT', () => {
    const s = spectrogram(new Float32Array(100), 48000);
    expect(s.columns).toBe(1);
    expect(s.data.length).toBe(s.bins);
  });
});
