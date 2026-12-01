export {
  encodeFile,
  estimateEncoding,
  type EncodeOptions,
  type EncodeResult,
  type EncodeStats,
  type EncodingEstimate,
} from './encoder';
export { applyImpairments, type ImpairmentSettings, type ImpairmentResult } from './impairments';
export { PRESETS, type ImpairmentPreset } from './presets';
export { waveformPeaks, spectrogram, type WaveformPeaks, type Spectrogram } from './analysis';
export { DEFAULT_KDF } from './crypto';
export {
  decodeRecording,
  decodeRecordingWithAudio,
  unlockContainer,
  type DecodedAudio,
  type DecodeOptions,
  type DecodeReport,
  type DecodeStatus,
  type DecodeStopPoint,
  type FrameReport,
  type FrameStatus,
  type DecodeStage,
  type SymbolPreview,
} from './decoder';
export type { RecoveredFile, FileInput } from './container';
export type { FrameSpan } from './modulator';
export type { WavInfo } from './wav';
export { parseWav, writeWav16 } from './wav';
export {
  PROFILES,
  PROFILE_LIST,
  MAX_FILE_BYTES,
  MAX_WAV_BYTES,
  OUTPUT_SAMPLE_RATE,
  isProfileId,
  unknownProfileMessage,
  type ProfileId,
  type Profile,
} from './profiles';
export { TapeShiftError, ERROR_MESSAGES, type TapeShiftErrorCode } from './errors';
export { sha256, toHex } from './bytes';
export { sanitizeFilename } from './filename';
