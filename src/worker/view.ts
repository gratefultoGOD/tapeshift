import { spectrogram, waveformPeaks } from '../codec/index';
import type { SignalView } from './protocol';

/** Waveform and spectrogram data for the UI, computed from the samples the decoder (or encoder) used. */
export function view(samples: Float32Array, sampleRate: number): SignalView {
  return {
    sampleRate,
    totalSamples: samples.length,
    durationSec: samples.length / sampleRate,
    peaks: waveformPeaks(samples, 1600),
    spectrogram: spectrogram(samples, sampleRate, 800, Math.min(6000, sampleRate / 2)),
  };
}
