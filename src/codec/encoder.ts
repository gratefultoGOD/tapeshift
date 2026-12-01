import { sha256 } from './bytes';
import { buildContainer, chooseStoredData, COMPRESSION_DEFLATE, type FileInput } from './container';
import { GCM_TAG_BYTES, NONCE_BYTES, SALT_BYTES, type KdfParams } from './crypto';
import { TapeShiftError } from './errors';
import { sanitizeFilename, sanitizeMime } from './filename';
import { planFrames } from './frames';
import { modulate, signalLayout, type FrameSpan } from './modulator';
import {
  CHUNK_BYTES,
  MAX_FILE_BYTES,
  OUTPUT_SAMPLE_RATE,
  parityFramesFor,
  PROFILE_LIST,
  profileById,
  unknownProfileMessage,
  type ProfileId,
} from './profiles';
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

export interface EncodingEstimate {
  profile: ProfileId;
  containerBytes: number;
  compressed: boolean;
  dataFrames: number;
  parityFrames: number;
  durationSec: number;
  wavBytes: number;
}

/**
 * Exact size and duration before encoding (no KDF run needed: encrypted sizes are fixed offsets).
 * Mirrors buildContainer() and modulate(); encoder.test.ts checks it against real encodes.
 */
export function estimateEncoding(input: FileInput, encrypted: boolean): EncodingEstimate[] {
  if (input.bytes.length > MAX_FILE_BYTES) throw new TapeShiftError('FILE_TOO_LARGE', 'File exceeds the size limit.');
  const enc = new TextEncoder();
  const nameLen = enc.encode(sanitizeFilename(input.name)).length;
  const mimeLen = enc.encode(sanitizeMime(input.mime)).length;
  const { stored, compression } = chooseStoredData(input.bytes);
  const body = 1 + 4 + 32 + 1 + nameLen + 1 + mimeLen + stored.length + (encrypted ? GCM_TAG_BYTES : 0);
  const header = 10 + (encrypted ? 1 + 4 + 1 + 1 + SALT_BYTES + NONCE_BYTES : 0) + 4;
  const containerBytes = header + body;
  const dataFrames = Math.ceil(containerBytes / CHUNK_BYTES);
  const parityFrames = parityFramesFor(dataFrames);
  return PROFILE_LIST.map((p) => {
    const layout = signalLayout(p, dataFrames + parityFrames, OUTPUT_SAMPLE_RATE);
    return {
      profile: p.id,
      containerBytes,
      compressed: compression === COMPRESSION_DEFLATE,
      dataFrames,
      parityFrames,
      durationSec: layout.totalSamples / OUTPUT_SAMPLE_RATE,
      wavBytes: 44 + layout.totalSamples * 2,
    };
  });
}

export async function encodeFile(input: FileInput, options: EncodeOptions = {}): Promise<EncodeResult> {
  const t0 = performance.now();
  // Validate before anything expensive (Argon2id, modulation). Only undefined/null mean the default profile.
  const requested: unknown = options.profile ?? 'reliable';
  const profile = profileById(requested);
  if (!profile) throw new TapeShiftError('INVALID_INPUT', unknownProfileMessage(requested));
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
