/** Modulation profiles, on-air layout constants and resource caps (format v1). */

export type ProfileId = 'reliable' | 'fast';

export interface Profile {
  id: ProfileId;
  /** Numeric id carried in every frame header. */
  code: number;
  label: string;
  baud: number;
  /** Tone for bit 0. */
  spaceHz: number;
  /** Tone for bit 1. */
  markHz: number;
}

export const PROFILES: Record<ProfileId, Profile> = {
  reliable: { id: 'reliable', code: 1, label: 'Reliable', baud: 1200, spaceHz: 1200, markHz: 2400 },
  fast: { id: 'fast', code: 2, label: 'Fast', baud: 2400, spaceHz: 2400, markHz: 4800 },
};

export const PROFILE_LIST: readonly Profile[] = [PROFILES.reliable, PROFILES.fast];

export function profileByCode(code: number): Profile | undefined {
  return PROFILE_LIST.find((p) => p.code === code);
}

/** True only for the exact ids in PROFILE_LIST (no object indexing, so prototype keys such as "toString" never match). */
export function isProfileId(value: unknown): value is ProfileId {
  return PROFILE_LIST.some((p) => p.id === value);
}

export function profileById(value: unknown): Profile | undefined {
  return PROFILE_LIST.find((p) => p.id === value);
}

/** Quoted and length-capped, so a hostile value cannot inject control characters into a terminal or the UI. */
export function unknownProfileMessage(value: unknown): string {
  let text: string;
  try {
    text = String(value);
  } catch {
    text = typeof value;
  }
  return `Unknown profile ${JSON.stringify(text.slice(0, 40))}. Valid profiles: ${PROFILE_LIST.map((p) => p.id).join(', ')}.`;
}

// ---- Audio output ----
export const OUTPUT_SAMPLE_RATE = 48_000;
export const OUTPUT_AMPLITUDE = 0.7;
export const LEAD_SILENCE_S = 0.25;
export const LEADER_S = 1.0;
export const TRAILER_TONE_S = 0.2;
export const TAIL_SILENCE_S = 0.25;
export const FADE_S = 0.005;

// ---- Link layer ----
export const PREAMBLE_BITS = 48;
export const TRAILER_ALT_BITS = 16;
export const SYNC_WORD = 0x1acffc1d;
/** Bits matched during sync search: last 16 preamble bits + 32-bit sync word. */
export const SYNC_SEARCH_BITS = 48;
export const SYNC_MAX_ERRORS = 4;

// ---- Frame layout ----
export const FRAME_MAGIC_0 = 0x54; // 'T'
export const FRAME_MAGIC_1 = 0x53; // 'S'
export const FRAME_VERSION = 1;
export const FRAME_HEADER_BYTES = 18;
export const CHUNK_BYTES = 128;
export const FRAME_CRC_BYTES = 4;
export const FRAME_MESSAGE_BYTES = FRAME_HEADER_BYTES + CHUNK_BYTES + FRAME_CRC_BYTES; // 150
export const INNER_PARITY_BYTES = 32;
export const CODEWORD_BYTES = FRAME_MESSAGE_BYTES + INNER_PARITY_BYTES; // 182
export const FRAME_BITS = PREAMBLE_BITS + 32 + CODEWORD_BYTES * 8; // 1536

// ---- Caps (untrusted input bounds) ----
export const MAX_FILE_BYTES = 16 * 1024;
export const MAX_NAME_BYTES = 128;
export const MAX_MIME_BYTES = 100;
/** Body = 38 + name + 1 + mime + data (+16 GCM tag). Generous upper bound. */
export const MAX_CONTAINER_BYTES = MAX_FILE_BYTES + 512;
export const MAX_DATA_FRAMES = 200;
export const MAX_TOTAL_FRAMES = 255;
export const MAX_WAV_BYTES = 200 * 1024 * 1024;
export const MAX_AUDIO_SECONDS = 600;
/** 10 minutes at 48 kHz; caps the Float32 sample buffer at ~110 MiB whatever the sample rate. */
export const MAX_AUDIO_FRAMES = 600 * 48_000;
export const MIN_SAMPLE_RATE = 8_000;
export const MAX_SAMPLE_RATE = 192_000;

export function parityFramesFor(dataFrames: number): number {
  return Math.max(2, Math.ceil(dataFrames / 8));
}
