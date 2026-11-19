/** Stable error codes. The UI maps these to user-facing copy; tests assert on them. */
export type TapeShiftErrorCode =
  | 'FILE_TOO_LARGE'
  | 'INVALID_INPUT'
  | 'WAV_INVALID'
  | 'WAV_UNSUPPORTED'
  | 'INPUT_TOO_LARGE'
  | 'NO_SIGNAL'
  | 'NO_FRAMES'
  | 'INSUFFICIENT_FRAMES'
  | 'CONTAINER_INVALID'
  | 'UNSUPPORTED_VERSION'
  | 'PASSWORD_REQUIRED'
  | 'AUTH_FAILED'
  | 'INTEGRITY_MISMATCH'
  | 'RS_UNCORRECTABLE'
  | 'CRYPTO_UNAVAILABLE';

export class TapeShiftError extends Error {
  readonly code: TapeShiftErrorCode;

  constructor(code: TapeShiftErrorCode, message: string) {
    super(message);
    this.name = 'TapeShiftError';
    this.code = code;
  }
}

export function isTapeShiftError(value: unknown): value is TapeShiftError {
  return value instanceof TapeShiftError;
}

/** Short, non-leaky messages suitable for display. */
export const ERROR_MESSAGES: Record<TapeShiftErrorCode, string> = {
  FILE_TOO_LARGE: 'This file is larger than the 16 KiB limit.',
  INVALID_INPUT: 'The input could not be processed.',
  WAV_INVALID: 'This is not a readable WAV file.',
  WAV_UNSUPPORTED: 'This WAV format is not supported.',
  INPUT_TOO_LARGE: 'The recording is too large or too long to decode.',
  NO_SIGNAL: 'No TapeShift signal was found in this recording.',
  NO_FRAMES: 'Tones were found, but no valid TapeShift frames could be decoded.',
  INSUFFICIENT_FRAMES: 'Too much of the recording is damaged to rebuild the file.',
  CONTAINER_INVALID: 'The recovered data is not a valid TapeShift container.',
  UNSUPPORTED_VERSION: 'This recording was made by a newer TapeShift format version.',
  PASSWORD_REQUIRED: 'This recording is password protected.',
  AUTH_FAILED: 'Wrong password, or the protected data was altered.',
  INTEGRITY_MISMATCH: 'The recovered bytes failed the SHA-256 integrity check.',
  RS_UNCORRECTABLE: 'Too many errors to correct.',
  CRYPTO_UNAVAILABLE: 'Secure cryptography is not available in this browser.',
};
