/**
 * Deterministic impairment simulator. Same input + settings + seed => identical output.
 * Order: speed -> low-pass -> gain (+ ramp) -> hum -> dropouts -> noise -> clip to [-1, 1].
 */
import { gaussian, mulberry32 } from './prng';

export interface ImpairmentSettings {
  seed: number;
  /** Additive white Gaussian noise, SNR in dB relative to the signal power of the active (non-silent) audio. */
  noiseSnrDb?: number | null;
  /** Constant gain in dB. */
  gainDb?: number;
  /** Extra gain change reached linearly by the end of the recording (level drift), in dB. */
  gainRampDb?: number;
  /** Silent gaps inside the active audio at seeded positions. */
  dropouts?: { count: number; lengthMs: number } | null;
  /** Playback speed ratio (1.02 = 2% fast: shorter and higher-pitched). */
  speed?: number;
  /** 2nd-order low-pass cutoff (tape high-frequency loss). */
  lowpassHz?: number | null;
  /** Mains hum frequency and level. */
  hum?: { hz: number; dbfs: number } | null;
}

export interface ImpairmentResult {
  samples: Float32Array;
  /** Human-readable list of what was applied. */
  applied: string[];
  dropoutSpans: Array<[number, number]>;
  clippedSamples: number;
}

function cubicAt(x: Float32Array, t: number): number {
  const i = Math.floor(t);
  const f = t - i;
  const p0 = x[i - 1] ?? 0;
  const p1 = x[i] ?? 0;
  const p2 = x[i + 1] ?? 0;
  const p3 = x[i + 2] ?? 0;
  return p1 + 0.5 * f * (p2 - p0 + f * (2 * p0 - 5 * p1 + 4 * p2 - p3 + f * (3 * (p1 - p2) + p3 - p0)));
}

/** Catmull-Rom resampling by ratio: output sample m = input at m * ratio. */
export function resampleByRatio(x: Float32Array, ratio: number): Float32Array {
  const n = Math.max(0, Math.floor((x.length - 1) / ratio));
  const out = new Float32Array(n);
  for (let m = 0; m < n; m++) out[m] = cubicAt(x, m * ratio);
  return out;
}

export function resampleTo(x: Float32Array, fromRate: number, toRate: number): Float32Array {
  return resampleByRatio(x, fromRate / toRate);
}

function lowPass(x: Float32Array, fs: number, fc: number): Float32Array {
  const w0 = (2 * Math.PI * Math.min(fc, fs * 0.45)) / fs;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 - cos) / 2 / a0;
  const b1 = (1 - cos) / a0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let n = 0; n < x.length; n++) {
    const xn = x[n]!;
    const yn = b0 * xn + b1 * x1 + b0 * x2 - a1 * y1 - a2 * y2;
    y[n] = yn;
    x2 = x1;
    x1 = xn;
    y2 = y1;
    y1 = yn;
  }
  return y;
}

/** First and last sample above -60 dBFS. */
export function activeRegion(x: Float32Array): [number, number] {
  let a = 0;
  while (a < x.length && Math.abs(x[a]!) < 0.001) a++;
  let b = x.length - 1;
  while (b > a && Math.abs(x[b]!) < 0.001) b--;
  return [a, b + 1];
}

export function applyImpairments(input: Float32Array, fs: number, s: ImpairmentSettings): ImpairmentResult {
  const applied: string[] = [];
  const rand = mulberry32(s.seed);
  let x = input;

  if (s.speed && s.speed !== 1) {
    x = resampleByRatio(x, s.speed);
    applied.push(`speed x${s.speed}`);
  } else {
    x = x.slice();
  }
  if (s.lowpassHz) {
    x = lowPass(x, fs, s.lowpassHz);
    applied.push(`low-pass ${s.lowpassHz} Hz`);
  }

  const gain = Math.pow(10, (s.gainDb ?? 0) / 20);
  const ramp = s.gainRampDb ?? 0;
  if (gain !== 1 || ramp !== 0) {
    for (let n = 0; n < x.length; n++) x[n]! *= gain * Math.pow(10, (ramp * (n / x.length)) / 20);
    applied.push(`gain ${s.gainDb ?? 0} dB${ramp ? `, drifting ${ramp} dB` : ''}`);
  }

  const [a, b] = activeRegion(x);
  let power = 0;
  for (let n = a; n < b; n++) power += x[n]! * x[n]!;
  power = b > a ? power / (b - a) : 0;

  if (s.hum) {
    const amp = Math.pow(10, s.hum.dbfs / 20);
    for (let n = 0; n < x.length; n++) x[n]! += amp * Math.sin((2 * Math.PI * s.hum.hz * n) / fs);
    applied.push(`hum ${s.hum.hz} Hz at ${s.hum.dbfs} dBFS`);
  }

  const dropoutSpans: Array<[number, number]> = [];
  if (s.dropouts && s.dropouts.count > 0 && b > a) {
    // Stratified placement: one dropout at a seeded position inside each of `count` equal segments,
    // so dropouts spread across the recording like real tape defects instead of clustering.
    const len = Math.round((s.dropouts.lengthMs / 1000) * fs);
    const seg = (b - a) / s.dropouts.count;
    for (let i = 0; i < s.dropouts.count; i++) {
      const lo = a + i * seg;
      const start = Math.floor(lo + rand() * Math.max(1, seg - len));
      dropoutSpans.push([start, start + len]);
      x.fill(0, start, Math.min(x.length, start + len));
    }
    dropoutSpans.sort((p, q) => p[0] - q[0]);
    applied.push(`${s.dropouts.count} dropout(s) of ${s.dropouts.lengthMs} ms`);
  }

  if (s.noiseSnrDb !== undefined && s.noiseSnrDb !== null && power > 0) {
    const sigma = Math.sqrt(power / Math.pow(10, s.noiseSnrDb / 10));
    const g = gaussian(rand);
    for (let n = 0; n < x.length; n++) x[n]! += sigma * g();
    applied.push(`white noise at ${s.noiseSnrDb} dB SNR`);
  }

  let clippedSamples = 0;
  for (let n = 0; n < x.length; n++) {
    const v = x[n]!;
    if (v > 1) {
      x[n] = 1;
      clippedSamples++;
    } else if (v < -1) {
      x[n] = -1;
      clippedSamples++;
    }
  }
  return { samples: x, applied, dropoutSpans, clippedSamples };
}
