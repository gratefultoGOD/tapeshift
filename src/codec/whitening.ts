/**
 * Data whitening: XOR with the output of a 16-bit Galois LFSR (x^16 + x^14 + x^13 + x^11 + 1, mask 0xB400,
 * maximal length 65535), seed 0xACE1, restarted for every frame. Output bits are packed MSB first.
 * XOR whitening is its own inverse and does not spread bit errors.
 */
export const WHITENING_SEED = 0xace1;
export const WHITENING_TAPS = 0xb400;

export function whiteningSequence(length: number, seed = WHITENING_SEED): Uint8Array {
  const out = new Uint8Array(length);
  let lfsr = seed;
  for (let i = 0; i < length; i++) {
    let byte = 0;
    for (let b = 0; b < 8; b++) {
      const bit = lfsr & 1;
      lfsr >>>= 1;
      if (bit) lfsr ^= WHITENING_TAPS;
      byte = (byte << 1) | bit;
    }
    out[i] = byte;
  }
  return out;
}

const cache = new Map<number, Uint8Array>();

export function whiten(bytes: Uint8Array): Uint8Array {
  let seq = cache.get(bytes.length);
  if (!seq) {
    seq = whiteningSequence(bytes.length);
    cache.set(bytes.length, seq);
  }
  const out = new Uint8Array(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i]! ^ seq[i]!;
  return out;
}
