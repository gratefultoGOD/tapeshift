import { MAX_WAV_BYTES } from '../../codec/index';

export const WAV_TOO_LARGE_MESSAGE = 'This file is larger than 200 MiB, which is far longer than any TapeShift recording.';

/** Size check shared by Recover from Tape and Signal Lab, run before a file is read (Bug 8). */
export function wavSizeProblem(size: number): string | null {
  return size > MAX_WAV_BYTES ? WAV_TOO_LARGE_MESSAGE : null;
}

/** Readable text for any thrown value. */
export function errorText(e: unknown, fallback: string): string {
  if (typeof e === 'object' && e !== null && 'message' in e) {
    const m = (e as { message: unknown }).message;
    if (typeof m === 'string' && m.trim()) return m;
  }
  return fallback;
}

/** play() rejects with AbortError when the user's own pause (or a new source) interrupts it: not an error. */
export function isPlayInterruption(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { name?: unknown }).name === 'AbortError';
}
