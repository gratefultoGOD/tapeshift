/** Visualisation data computed from real samples: waveform min/max columns and an STFT spectrogram. */

export interface WaveformPeaks {
  /** Interleaved [min0, max0, min1, max1, ...]. */
  peaks: Float32Array;
  columns: number;
}

export function waveformPeaks(samples: Float32Array, columns: number, start = 0, end = samples.length): WaveformPeaks {
  const cols = Math.max(1, Math.min(columns, end - start));
  const peaks = new Float32Array(cols * 2);
  const per = (end - start) / cols;
  for (let c = 0; c < cols; c++) {
    const a = Math.floor(start + c * per);
    const b = Math.max(a + 1, Math.floor(start + (c + 1) * per));
    let lo = 0;
    let hi = 0;
    for (let n = a; n < b && n < end; n++) {
      const s = samples[n]!;
      if (s < lo) lo = s;
      if (s > hi) hi = s;
    }
    peaks[2 * c] = lo;
    peaks[2 * c + 1] = hi;
  }
  return { peaks, columns: cols };
}

/** In-place iterative radix-2 FFT. */
export function fft(re: Float64Array, im: Float64Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      [re[i], re[j]] = [re[j]!, re[i]!];
      [im[i], im[j]] = [im[j]!, im[i]!];
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = re[i + k]!;
        const ai = im[i + k]!;
        const br = re[i + k + len / 2]! * cr - im[i + k + len / 2]! * ci;
        const bi = re[i + k + len / 2]! * ci + im[i + k + len / 2]! * cr;
        re[i + k] = ar + br;
        im[i + k] = ai + bi;
        re[i + k + len / 2] = ar - br;
        im[i + k + len / 2] = ai - bi;
        const nr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = nr;
      }
    }
  }
}

export interface Spectrogram {
  /** Row-major [column][bin], 0..255 mapping minDb..0 dBFS. */
  data: Uint8Array;
  columns: number;
  bins: number;
  binHz: number;
  maxHz: number;
  minDb: number;
  fftSize: number;
  /** Seconds between columns. */
  hopSec: number;
}

/**
 * Hann-windowed STFT. A full-scale sine reads 0 dBFS. Each column averages the power of up to 4 FFTs
 * spread across its time span so long recordings are summarised rather than sparsely sampled.
 */
export function spectrogram(samples: Float32Array, fs: number, columns = 900, maxHz = 6000, fftSize = 1024, minDb = -90): Spectrogram {
  const bins = Math.min(fftSize / 2, Math.ceil(maxHz / (fs / fftSize)));
  const usable = Math.max(0, samples.length - fftSize);
  const cols = Math.max(1, Math.min(columns, Math.floor(usable / (fftSize / 4)) || 1));
  const span = usable / cols;
  const data = new Uint8Array(cols * bins);
  const win = new Float64Array(fftSize);
  let winSum = 0;
  for (let i = 0; i < fftSize; i++) {
    win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (fftSize - 1));
    winSum += win[i]!;
  }
  const norm = 2 / winSum;
  const re = new Float64Array(fftSize);
  const im = new Float64Array(fftSize);
  const acc = new Float64Array(bins);
  const sub = Math.max(1, Math.min(4, Math.floor(span / fftSize)));
  for (let c = 0; c < cols; c++) {
    acc.fill(0);
    for (let s = 0; s < sub; s++) {
      const off = Math.floor(c * span + (s * span) / sub);
      for (let i = 0; i < fftSize; i++) {
        re[i] = (samples[off + i] ?? 0) * win[i]!;
        im[i] = 0;
      }
      fft(re, im);
      for (let b = 0; b < bins; b++) acc[b]! += (re[b]! * re[b]! + im[b]! * im[b]!) * norm * norm;
    }
    for (let b = 0; b < bins; b++) {
      const db = 10 * Math.log10(acc[b]! / sub + 1e-20);
      data[c * bins + b] = Math.round(255 * Math.max(0, Math.min(1, (db - minDb) / -minDb)));
    }
  }
  return { data, columns: cols, bins, binHz: fs / fftSize, maxHz: bins * (fs / fftSize), minDb, fftSize, hopSec: span / fs };
}
