/**
 * Non-coherent 2-FSK demodulator.
 *
 * 1. High-pass (2nd-order Butterworth) removes DC and mains hum.
 * 2. Sliding one-symbol complex correlators at both tones give amplitudes a0, a1 and the gain-independent
 *    discriminator d = (a1^2 - a0^2) / (a1^2 + a0^2). d is stored every `stride` samples.
 * 3. A steady leader tone gives the playback speed (phase slope of the mark correlator).
 * 4. Gardner timing recovery with a PI loop samples d once per symbol (plus zero-crossing acquisition).
 */
export interface Discriminator {
  d: Float32Array;
  amp: Float32Array;
  stride: number;
  window: number;
  /** Signal-presence threshold on `amp`. */
  threshold: number;
  /** Number of audio samples analysed. */
  length: number;
  sampleRate: number;
  spaceHz: number;
  markHz: number;
}

export interface SymbolStream {
  bits: Uint8Array;
  soft: Float32Array;
  /**
   * Sample position of each symbol's sampling instant (end of its correlation window). When the audio ends less than
   * half a symbol before the loop's next sampling instant, the last symbol is read at the last analysed sample
   * (half-window rule), so a codeword that ends at the very end of the audio keeps its final bit.
   */
  pos: Float64Array;
  /** Combined tone amplitude at the sampling instant. */
  amp: Float32Array;
  count: number;
  /** Final symbol period estimate in samples. */
  period: number;
}

/** RBJ-cookbook 2nd-order high-pass, Q = 1/sqrt(2). Returns a new array. */
export function highPass(x: Float32Array, fs: number, fc: number): Float32Array {
  const w0 = (2 * Math.PI * fc) / fs;
  const cos = Math.cos(w0);
  const alpha = Math.sin(w0) / (2 * Math.SQRT1_2);
  const a0 = 1 + alpha;
  const b0 = (1 + cos) / 2 / a0;
  const b1 = -(1 + cos) / a0;
  const b2 = b0;
  const a1 = (-2 * cos) / a0;
  const a2 = (1 - alpha) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let n = 0; n < x.length; n++) {
    const xn = x[n]!;
    const yn = b0 * xn + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2;
    y[n] = yn;
    x2 = x1;
    x1 = xn;
    y2 = y1;
    y1 = yn;
  }
  return y;
}

export function computeDiscriminator(
  x: Float32Array,
  fs: number,
  spaceHz: number,
  markHz: number,
  window: number,
  stride: number,
): Discriminator {
  const N = x.length;
  const M = N === 0 ? 0 : Math.floor((N - 1) / stride) + 1;
  const d = new Float32Array(M);
  const amp = new Float32Array(M);
  const W = Math.max(2, window);
  const r0re = new Float64Array(W);
  const r0im = new Float64Array(W);
  const r1re = new Float64Array(W);
  const r1im = new Float64Array(W);
  let s0re = 0;
  let s0im = 0;
  let s1re = 0;
  let s1im = 0;
  const w0 = (2 * Math.PI * spaceHz) / fs;
  const w1 = (2 * Math.PI * markHz) / fs;
  const c0step = Math.cos(w0);
  const s0step = Math.sin(w0);
  const c1step = Math.cos(w1);
  const s1step = Math.sin(w1);
  let c0 = 1;
  let n0 = 0;
  let c1 = 1;
  let n1 = 0;
  const scale = 4 / (W * W);
  let idx = 0;
  let out = 0;
  for (let n = 0; n < N; n++) {
    if ((n & 1023) === 0) {
      // Re-anchor the rotating phasors exactly to stop numerical drift.
      const p0 = 2 * Math.PI * (((spaceHz * n) / fs) % 1);
      const p1 = 2 * Math.PI * (((markHz * n) / fs) % 1);
      c0 = Math.cos(p0);
      n0 = -Math.sin(p0);
      c1 = Math.cos(p1);
      n1 = -Math.sin(p1);
    }
    const xn = x[n]!;
    const z0re = xn * c0;
    const z0im = xn * n0;
    const z1re = xn * c1;
    const z1im = xn * n1;
    s0re += z0re - r0re[idx]!;
    s0im += z0im - r0im[idx]!;
    s1re += z1re - r1re[idx]!;
    s1im += z1im - r1im[idx]!;
    r0re[idx] = z0re;
    r0im[idx] = z0im;
    r1re[idx] = z1re;
    r1im[idx] = z1im;
    idx = idx + 1 === W ? 0 : idx + 1;
    // phasor *= e^{-j w}
    const c0n = c0 * c0step + n0 * s0step;
    n0 = n0 * c0step - c0 * s0step;
    c0 = c0n;
    const c1n = c1 * c1step + n1 * s1step;
    n1 = n1 * c1step - c1 * s1step;
    c1 = c1n;

    if (n % stride === 0) {
      const a0 = (s0re * s0re + s0im * s0im) * scale;
      const a1 = (s1re * s1re + s1im * s1im) * scale;
      const tot = a0 + a1;
      d[out] = tot > 1e-12 ? (a1 - a0) / tot : 0;
      amp[out] = Math.sqrt(tot);
      out++;
    }
  }
  return { d, amp, stride, window: W, threshold: presenceThreshold(amp), length: N, sampleRate: fs, spaceHz, markHz };
}

/** 5% of the 99th-percentile tone amplitude (about -26 dB), but never below -60 dBFS. */
export function presenceThreshold(amp: Float32Array): number {
  if (amp.length === 0) return Infinity;
  const step = Math.max(1, Math.floor(amp.length / 50_000));
  const sample: number[] = [];
  for (let i = 0; i < amp.length; i += step) sample.push(amp[i]!);
  sample.sort((a, b) => a - b);
  const p99 = sample[Math.min(sample.length - 1, Math.floor(sample.length * 0.99))]!;
  return Math.max(0.05 * p99, 0.001);
}

function interp(arr: Float32Array, x: number): number {
  const i = Math.floor(x);
  if (i < 0 || i + 1 >= arr.length) return 0;
  const f = x - i;
  return arr[i]! * (1 - f) + arr[i + 1]! * f;
}

export interface LeaderEstimate {
  startSample: number;
  endSample: number;
  /** Measured mark frequency / nominal mark frequency. */
  speed: number;
  measuredHz: number;
}

/**
 * Find the first long run of mark tone (the leader) and measure its frequency from the phase advance
 * of the mark correlator between blocks. Blocks are 4 mark cycles long, so +-12.5% is unambiguous.
 */
export function estimateLeader(x: Float32Array, disc: Discriminator, minSeconds = 0.15): LeaderEstimate | null {
  const { d, amp, stride, threshold, sampleRate: fs, markHz } = disc;
  let i = 0;
  while (i < d.length) {
    while (i < d.length && !(amp[i]! >= threshold && d[i]! > 0.6)) i++;
    const start = i;
    let gap = 0;
    while (i < d.length && gap < 4) {
      if (amp[i]! >= threshold && d[i]! > 0.6) gap = 0;
      else gap++;
      i++;
    }
    const end = i - gap;
    if ((end - start) * stride >= minSeconds * fs) {
      const margin = Math.round(0.02 * fs);
      const s0 = start * stride + margin;
      const s1 = end * stride - margin;
      const B = Math.max(8, Math.round((4 * fs) / markHz));
      const w = (2 * Math.PI * markHz) / fs;
      let accRe = 0;
      let accIm = 0;
      let prevRe = 0;
      let prevIm = 0;
      let have = false;
      for (let b = s0; b + B <= s1; b += B) {
        let re = 0;
        let im = 0;
        for (let n = b; n < b + B; n++) {
          const ph = w * n;
          re += x[n]! * Math.cos(ph);
          im -= x[n]! * Math.sin(ph);
        }
        if (have) {
          accRe += re * prevRe + im * prevIm;
          accIm += im * prevRe - re * prevIm;
        }
        prevRe = re;
        prevIm = im;
        have = true;
      }
      if (accRe === 0 && accIm === 0) return null;
      const dPhi = Math.atan2(accIm, accRe);
      const measuredHz = markHz + (dPhi * fs) / (2 * Math.PI * B);
      return { startSample: start * stride, endSample: end * stride, speed: measuredHz / markHz, measuredHz };
    }
  }
  return null;
}

export interface TimingOptions {
  kp?: number;
  ki?: number;
  /** Allowed deviation of the symbol period from nominal. */
  periodTolerance?: number;
}

/** Gardner timing recovery over the discriminator. Returns one soft symbol per symbol period. */
export function recoverSymbols(disc: Discriminator, nominalPeriod: number, opts: TimingOptions = {}): SymbolStream {
  const kp = opts.kp ?? 0.1;
  const ki = opts.ki ?? 0.004;
  const tol = opts.periodTolerance ?? 0.08;
  const { d, amp, stride, threshold, length: N, window: W } = disc;
  const Tmin = nominalPeriod * (1 - tol);
  const Tmax = nominalPeriod * (1 + tol);

  const val = (t: number): number => {
    const x = t / stride;
    return interp(amp, x) >= threshold ? interp(d, x) : 0;
  };

  // Loop-freeze level: half the median tone amplitude of the active audio. Noise inside a dropout passes the
  // presence threshold at moderate SNR; without this the PI loop would integrate noise into T (review finding:
  // up to 6 symbols of slip across a 400 ms dropout at 12 dB SNR).
  const active: number[] = [];
  const pick = Math.max(1, Math.floor(amp.length / 20_000));
  for (let i = 0; i < amp.length; i += pick) if (amp[i]! >= threshold) active.push(amp[i]!);
  active.sort((a, b) => a - b);
  const freezeBelow = active.length > 0 ? 0.5 * active[Math.floor(active.length / 2)]! : Infinity;

  let first = 0;
  while (first < amp.length && amp[first]! < threshold) first++;
  const empty: SymbolStream = {
    bits: new Uint8Array(0),
    soft: new Float32Array(0),
    pos: new Float64Array(0),
    amp: new Float32Array(0),
    count: 0,
    period: nominalPeriod,
  };
  if (first >= amp.length) return empty;

  const cap = Math.ceil(N / Tmin) + 4;
  const bits = new Uint8Array(cap);
  const soft = new Float32Array(cap);
  const pos = new Float64Array(cap);
  const ampOut = new Float32Array(cap);

  let T = nominalPeriod;
  let t = first * stride + W;
  let yPrev = 0;
  let k = 0;
  let acquire = true;
  let sinceTransition = 0;
  let silent = 0;

  while (t < N - 1 && k < cap) {
    let y = val(t);
    let correction = 0;
    if (acquire && y !== 0 && yPrev !== 0 && Math.sign(y) !== Math.sign(yPrev) && Math.abs(y) > 0.3 && Math.abs(yPrev) > 0.3) {
      // Zero-crossing acquisition: locate d = 0 between the two sampling points, then sample T/2 later.
      const z = findZeroCrossing(val, t - T, t, stride);
      if (z !== null) {
        t = z + T / 2;
        y = val(t);
        acquire = false;
      }
    } else if (y !== 0 && yPrev !== 0 && interp(amp, t / stride) >= freezeBelow) {
      const yMid = val(t - T / 2);
      let err = yMid * (y - yPrev) * (W / 8); // ~ timing error in samples, positive = late
      if (err > T / 4) err = T / 4;
      else if (err < -T / 4) err = -T / 4;
      T = Math.min(Tmax, Math.max(Tmin, T - ki * err));
      correction = -kp * err;
    }

    bits[k] = y > 0 ? 1 : 0;
    soft[k] = y;
    pos[k] = t;
    ampOut[k] = interp(amp, t / stride);
    k++;
    t += correction;

    if (y === 0) silent++;
    else silent = 0;
    if (y !== 0 && yPrev !== 0 && Math.sign(y) !== Math.sign(yPrev)) sinceTransition = 0;
    else sinceTransition++;
    if (silent > 8 || sinceTransition > 100) acquire = true;

    yPrev = y;
    t += T;
  }
  // Half-window rule: the next instant lies past the last sample, but at least half of that symbol's window is audio.
  // Read it at the last analysed sample instead of dropping it. Earlier symbols and the period are untouched.
  if (k >= 1 && k < cap && t >= N - 1 && t < N - 1 + T / 2 && d.length > 0) {
    const j = d.length - 1;
    const y = amp[j]! >= threshold ? d[j]! : 0;
    bits[k] = y > 0 ? 1 : 0;
    soft[k] = y;
    pos[k] = j * stride;
    ampOut[k] = amp[j]!;
    k++;
  }
  return { bits, soft, pos, amp: ampOut, count: k, period: T };
}

function findZeroCrossing(val: (t: number) => number, a: number, b: number, stride: number): number | null {
  const step = Math.max(0.5, stride / 2);
  let prevT = a;
  let prev = val(a);
  for (let t = a + step; t <= b + 1e-9; t += step) {
    const v = val(t);
    if (prev !== 0 && v !== 0 && Math.sign(v) !== Math.sign(prev)) {
      return prevT + (step * prev) / (prev - v);
    }
    prevT = t;
    prev = v;
  }
  return null;
}
