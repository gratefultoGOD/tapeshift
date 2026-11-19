import { sha256 } from './bytes';
import { buildContainer, type FileInput } from './container';
import type { KdfParams } from './crypto';
import { planFrames } from './frames';
import { modulate, type FrameSpan } from './modulator';
import { OUTPUT_SAMPLE_RATE, PROFILES, type ProfileId } from './profiles';
import { writeWav16 } from './wav';

export interface EncodeOptions {
  profile?: ProfileId;
  password?: string;
  /** Test hook: cheaper Argon2id cost. */
  kdf?: Omit<KdfParams, 'salt'>;
}

export interface EncodeStats {
  profile: ProfileId;
  sampleRate: number;
  baud: number;
  durationSec: number;
  originalBytes: number;
  containerBytes: number;
  storedBytes: number;
  compressed: boolean;
  encrypted: boolean;
  dataFrames: number;
  parityFrames: number;
  /** All symbols sent, including leader, preambles, sync words, parity and trailer. */
  onAirBits: number;
  /** Original file bits per second of audio. */
  netBitsPerSecond: number;
  /** onAirBits / (originalBytes * 8). Infinity for an empty file. */
  overheadRatio: number;
  wavBytes: number;
  encodeMs: number;
}

export interface EncodeResult {
  wav: Uint8Array;
  samples: Float32Array;
  sampleRate: number;
  frames: FrameSpan[];
  name: string;
  mime: string;
  sha256: Uint8Array;
  stats: EncodeStats;
}

export async function encodeFile(input: FileInput, options: EncodeOptions = {}): Promise<EncodeResult> {
  const t0 = performance.now();
  const profile = PROFILES[options.profile ?? 'reliable'];
  const container = await buildContainer(input, {
    ...(options.password !== undefined ? { password: options.password } : {}),
    ...(options.kdf ? { kdf: options.kdf } : {}),
  });
  const digest = await sha256(container.bytes);
  const streamId = ((digest[0]! << 24) | (digest[1]! << 16) | (digest[2]! << 8) | digest[3]!) >>> 0;
  const plan = planFrames(container.bytes, profile.code, streamId);
  const signal = modulate(plan.codewords, profile, OUTPUT_SAMPLE_RATE);
  const wav = writeWav16(signal.samples, OUTPUT_SAMPLE_RATE);
  const durationSec = signal.samples.length / OUTPUT_SAMPLE_RATE;
  const originalBytes = input.bytes.length;
  return {
    wav,
    samples: signal.samples,
    sampleRate: OUTPUT_SAMPLE_RATE,
    frames: signal.frames,
    name: container.name,
    mime: container.mime,
    sha256: container.sha256,
    stats: {
      profile: profile.id,
      sampleRate: OUTPUT_SAMPLE_RATE,
      baud: profile.baud,
      durationSec,
      originalBytes,
      containerBytes: container.bytes.length,
      storedBytes: container.storedBytes,
      compressed: container.compressed,
      encrypted: container.encrypted,
      dataFrames: plan.dataFrames,
      parityFrames: plan.parityFrames,
      onAirBits: signal.symbolCount,
      netBitsPerSecond: (originalBytes * 8) / durationSec,
      overheadRatio: originalBytes > 0 ? signal.symbolCount / (originalBytes * 8) : Infinity,
      wavBytes: wav.length,
      encodeMs: performance.now() - t0,
    },
  };
}
