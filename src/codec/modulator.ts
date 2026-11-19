/** Phase-continuous binary FSK modulator: whitened codewords -> Float32 audio at OUTPUT_SAMPLE_RATE. */
import {
  FADE_S,
  FRAME_BITS,
  LEAD_SILENCE_S,
  LEADER_S,
  OUTPUT_AMPLITUDE,
  PREAMBLE_BITS,
  SYNC_WORD,
  TAIL_SILENCE_S,
  TRAILER_ALT_BITS,
  TRAILER_TONE_S,
  type Profile,
} from './profiles';

export interface FrameSpan {
  /** Frame index in transmission order (0..D+P-1). */
  index: number;
  startSample: number;
  /** Sample index where the codeword (after the sync word) starts. */
  payloadStartSample: number;
  endSample: number;
}

export interface ModulatedSignal {
  samples: Float32Array;
  sampleRate: number;
  frames: FrameSpan[];
  /** Total number of symbols (bits) sent, including leader and trailer. */
  symbolCount: number;
  leaderEndSample: number;
}

/** Bit sequence for one frame: alternating preamble (0101..01), sync word, codeword bytes MSB first. */
export function frameBits(codeword: Uint8Array): Uint8Array {
  const bits = new Uint8Array(PREAMBLE_BITS + 32 + codeword.length * 8);
  let k = 0;
  for (let i = 0; i < PREAMBLE_BITS; i++) bits[k++] = i & 1;
  for (let i = 31; i >= 0; i--) bits[k++] = (SYNC_WORD >>> i) & 1;
  for (const byte of codeword) for (let i = 7; i >= 0; i--) bits[k++] = (byte >>> i) & 1;
  return bits;
}

/** Exact output length for a given number of frames (used for pre-encode estimates). */
export function signalLayout(profile: Profile, frameCount: number, sampleRate: number) {
  const leaderSymbols = Math.round(LEADER_S * profile.baud);
  const trailerToneSymbols = Math.round(TRAILER_TONE_S * profile.baud);
  const symbolCount = leaderSymbols + frameCount * FRAME_BITS + TRAILER_ALT_BITS + trailerToneSymbols;
  const lead = Math.round(LEAD_SILENCE_S * sampleRate);
  const tail = Math.round(TAIL_SILENCE_S * sampleRate);
  const signalSamples = Math.round(symbolCount * (sampleRate / profile.baud));
  return { leaderSymbols, trailerToneSymbols, symbolCount, lead, tail, signalSamples, totalSamples: lead + signalSamples + tail };
}

export function modulate(codewords: readonly Uint8Array[], profile: Profile, sampleRate: number): ModulatedSignal {
  const sps = sampleRate / profile.baud;
  const perFrame = codewords.map(frameBits);
  const { leaderSymbols, trailerToneSymbols, symbolCount, lead, signalSamples, totalSamples } = signalLayout(
    profile,
    codewords.length,
    sampleRate,
  );
  const samples = new Float32Array(totalSamples);

  let phase = 0;
  let symbol = 0;
  const twoPiOverFs = (2 * Math.PI) / sampleRate;
  const emit = (bit: number) => {
    const start = lead + Math.round(symbol * sps);
    const end = lead + Math.round((symbol + 1) * sps);
    const step = (bit ? profile.markHz : profile.spaceHz) * twoPiOverFs;
    for (let n = start; n < end; n++) {
      samples[n] = OUTPUT_AMPLITUDE * Math.sin(phase);
      phase += step;
      if (phase > 2 * Math.PI) phase -= 2 * Math.PI;
    }
    symbol++;
  };

  for (let i = 0; i < leaderSymbols; i++) emit(1);
  const leaderEndSample = lead + Math.round(symbol * sps);
  const frames: FrameSpan[] = [];
  perFrame.forEach((bits, index) => {
    const startSample = lead + Math.round(symbol * sps);
    const payloadStartSample = lead + Math.round((symbol + PREAMBLE_BITS + 32) * sps);
    for (const b of bits) emit(b);
    frames.push({ index, startSample, payloadStartSample, endSample: lead + Math.round(symbol * sps) });
  });
  for (let i = 0; i < TRAILER_ALT_BITS; i++) emit(i & 1);
  for (let i = 0; i < trailerToneSymbols; i++) emit(1);

  // Raised-cosine fades at the edges of the tone block (no clicks).
  const fade = Math.round(FADE_S * sampleRate);
  for (let i = 0; i < fade; i++) {
    const g = 0.5 - 0.5 * Math.cos((Math.PI * i) / fade);
    samples[lead + i]! *= g;
    samples[lead + signalSamples - 1 - i]! *= g;
  }
  return { samples, sampleRate, frames, symbolCount, leaderEndSample };
}
