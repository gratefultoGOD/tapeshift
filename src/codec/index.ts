export { encodeFile, type EncodeOptions, type EncodeResult, type EncodeStats } from './encoder';
export {
  decodeRecording,
  unlockContainer,
  type DecodeOptions,
  type DecodeReport,
  type DecodeStatus,
  type FrameReport,
  type FrameStatus,
  type DecodeStage,
} from './decoder';
export type { RecoveredFile, FileInput } from './container';
export type { FrameSpan } from './modulator';
export type { WavInfo } from './wav';
export { parseWav, writeWav16 } from './wav';
export { PROFILES, PROFILE_LIST, MAX_FILE_BYTES, OUTPUT_SAMPLE_RATE, type ProfileId, type Profile } from './profiles';
export { TapeShiftError, ERROR_MESSAGES, type TapeShiftErrorCode } from './errors';
export { sha256, toHex } from './bytes';
export { sanitizeFilename } from './filename';
