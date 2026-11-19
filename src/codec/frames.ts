/**
 * Frames: 150-byte messages (header + 128-byte chunk + CRC-32), protected by RS(182,150) and whitened.
 * Outer parity: P parity chunks computed column-wise over the D data chunks with RS(D+P, D).
 */
import { ByteReader, ByteWriter } from './bytes';
import { crc32 } from './crc32';
import { TapeShiftError } from './errors';
import { rsDecode, rsEncode } from './reed-solomon';
import { whiten } from './whitening';
import {
  CHUNK_BYTES,
  CODEWORD_BYTES,
  FRAME_HEADER_BYTES,
  FRAME_MAGIC_0,
  FRAME_MAGIC_1,
  FRAME_MESSAGE_BYTES,
  FRAME_VERSION,
  INNER_PARITY_BYTES,
  MAX_CONTAINER_BYTES,
  MAX_DATA_FRAMES,
  MAX_TOTAL_FRAMES,
  parityFramesFor,
  profileByCode,
} from './profiles';

export interface FrameHeader {
  profileCode: number;
  streamId: number;
  index: number;
  dataFrames: number;
  parityFrames: number;
  containerLength: number;
}

export interface FrameMessage {
  header: FrameHeader;
  chunk: Uint8Array;
}

export function buildFrameMessage(h: FrameHeader, chunk: Uint8Array): Uint8Array {
  if (chunk.length !== CHUNK_BYTES) throw new RangeError('Chunk must be exactly CHUNK_BYTES long.');
  const w = new ByteWriter(FRAME_MESSAGE_BYTES)
    .u8(FRAME_MAGIC_0)
    .u8(FRAME_MAGIC_1)
    .u8(FRAME_VERSION)
    .u8(h.profileCode & 0x0f)
    .u32(h.streamId >>> 0)
    .u16(h.index)
    .u16(h.dataFrames)
    .u16(h.parityFrames)
    .u32(h.containerLength)
    .bytes(chunk);
  const partial = w.finish();
  return new ByteWriter(FRAME_MESSAGE_BYTES).bytes(partial).u32(crc32(partial)).finish();
}

/** Validates CRC and every header field; throws CONTAINER_INVALID / UNSUPPORTED_VERSION. */
export function parseFrameMessage(msg: Uint8Array): FrameMessage {
  if (msg.length !== FRAME_MESSAGE_BYTES) throw new TapeShiftError('CONTAINER_INVALID', 'Wrong frame length.');
  const crcOffset = FRAME_HEADER_BYTES + CHUNK_BYTES;
  const r = new ByteReader(msg);
  if (r.u8() !== FRAME_MAGIC_0 || r.u8() !== FRAME_MAGIC_1) throw new TapeShiftError('CONTAINER_INVALID', 'Frame magic mismatch.');
  const stored = new DataView(msg.buffer, msg.byteOffset + crcOffset, 4).getUint32(0, false);
  if (crc32(msg, 0, crcOffset) !== stored) throw new TapeShiftError('CONTAINER_INVALID', 'Frame CRC mismatch.');
  const version = r.u8();
  if (version !== FRAME_VERSION) throw new TapeShiftError('UNSUPPORTED_VERSION', `Frame version ${version} is not supported.`);
  const profileByte = r.u8();
  const profileCode = profileByte & 0x0f;
  if ((profileByte & 0xf0) !== 0 || !profileByCode(profileCode)) throw new TapeShiftError('CONTAINER_INVALID', 'Unknown profile.');
  const streamId = r.u32();
  const index = r.u16();
  const dataFrames = r.u16();
  const parityFrames = r.u16();
  const containerLength = r.u32();
  const valid =
    dataFrames >= 1 &&
    dataFrames <= MAX_DATA_FRAMES &&
    parityFrames >= 1 &&
    dataFrames + parityFrames <= MAX_TOTAL_FRAMES &&
    index < dataFrames + parityFrames &&
    containerLength <= MAX_CONTAINER_BYTES &&
    containerLength > (dataFrames - 1) * CHUNK_BYTES &&
    containerLength <= dataFrames * CHUNK_BYTES;
  if (!valid) throw new TapeShiftError('CONTAINER_INVALID', 'Frame header fields out of range.');
  const chunk = r.bytesCopy(CHUNK_BYTES);
  return { header: { profileCode, streamId, index, dataFrames, parityFrames, containerLength }, chunk };
}

/** Message -> RS codeword -> whitened bytes ready for modulation. */
export function encodeCodeword(message: Uint8Array): Uint8Array {
  return whiten(rsEncode(message, INNER_PARITY_BYTES));
}

export interface PlannedFrames {
  dataFrames: number;
  parityFrames: number;
  messages: Uint8Array[];
  codewords: Uint8Array[];
}

export function planFrames(container: Uint8Array, profileCode: number, streamId: number): PlannedFrames {
  if (container.length === 0 || container.length > MAX_CONTAINER_BYTES) throw new RangeError('Container size out of range.');
  const D = Math.ceil(container.length / CHUNK_BYTES);
  const P = parityFramesFor(D);
  if (D > MAX_DATA_FRAMES || D + P > MAX_TOTAL_FRAMES) throw new RangeError('Too many frames.');

  const chunks: Uint8Array[] = [];
  for (let i = 0; i < D; i++) {
    const c = new Uint8Array(CHUNK_BYTES);
    c.set(container.subarray(i * CHUNK_BYTES, Math.min(container.length, (i + 1) * CHUNK_BYTES)));
    chunks.push(c);
  }
  const parity: Uint8Array[] = Array.from({ length: P }, () => new Uint8Array(CHUNK_BYTES));
  const column = new Uint8Array(D);
  for (let col = 0; col < CHUNK_BYTES; col++) {
    for (let i = 0; i < D; i++) column[i] = chunks[i]![col]!;
    const cw = rsEncode(column, P);
    for (let p = 0; p < P; p++) parity[p]![col] = cw[D + p]!;
  }

  const messages = [...chunks, ...parity].map((chunk, index) =>
    buildFrameMessage({ profileCode, streamId, index, dataFrames: D, parityFrames: P, containerLength: container.length }, chunk),
  );
  return { dataFrames: D, parityFrames: P, messages, codewords: messages.map(encodeCodeword) };
}

export interface DecodedCodeword {
  frame: FrameMessage;
  message: Uint8Array;
  correctedBytes: number;
  erasuresUsed: number;
}

/**
 * Decode one received (still whitened) codeword. `reliability[j]` is the confidence of byte j (0..1).
 * Strategy: errors-only, then erase low-confidence bytes, then GMD-style erase k least reliable bytes.
 * Accepts only when RS succeeds AND the CRC/header validate. Returns null otherwise.
 */
export function decodeCodeword(received: Uint8Array, reliability?: Float32Array): DecodedCodeword | null {
  if (received.length !== CODEWORD_BYTES) return null;
  const cw = whiten(received);
  const attempts: number[][] = [[]];
  if (reliability) {
    const order = Array.from({ length: CODEWORD_BYTES }, (_, i) => i).sort((a, b) => reliability[a]! - reliability[b]!);
    const weak = order.filter((i) => reliability[i]! < 0.1).slice(0, INNER_PARITY_BYTES);
    if (weak.length > 0) attempts.push(weak);
    for (let k = 4; k <= INNER_PARITY_BYTES; k += 4) attempts.push(order.slice(0, k));
  }
  for (const erasures of attempts) {
    let res;
    try {
      res = rsDecode(cw, INNER_PARITY_BYTES, erasures);
    } catch {
      continue;
    }
    try {
      const frame = parseFrameMessage(res.message);
      return { frame, message: res.message, correctedBytes: res.correctedCount, erasuresUsed: erasures.length };
    } catch {
      continue;
    }
  }
  return null;
}

export interface Reassembly {
  container: Uint8Array | null;
  rebuilt: number[];
  missing: number[];
}

/** Combine verified frames; rebuild up to P missing data chunks with the outer code. */
export function reassemble(chunks: Map<number, Uint8Array>, D: number, P: number, containerLength: number): Reassembly {
  const n = D + P;
  const missing: number[] = [];
  for (let i = 0; i < n; i++) if (!chunks.has(i)) missing.push(i);
  const missingData = missing.filter((i) => i < D);

  if (missingData.length === 0) return { container: joinChunks(chunks, D, containerLength), rebuilt: [], missing };
  if (missing.length > P) return { container: null, rebuilt: [], missing };

  const rebuiltChunks = new Map<number, Uint8Array>();
  for (const i of missingData) rebuiltChunks.set(i, new Uint8Array(CHUNK_BYTES));
  const column = new Uint8Array(n);
  for (let col = 0; col < CHUNK_BYTES; col++) {
    for (let i = 0; i < n; i++) column[i] = chunks.get(i)?.[col] ?? 0;
    let res;
    try {
      res = rsDecode(column, P, missing, true);
    } catch {
      return { container: null, rebuilt: [], missing };
    }
    for (const i of missingData) rebuiltChunks.get(i)![col] = res.message[i]!;
  }
  const all = new Map(chunks);
  for (const [i, c] of rebuiltChunks) all.set(i, c);
  return { container: joinChunks(all, D, containerLength), rebuilt: missingData, missing };
}

function joinChunks(chunks: Map<number, Uint8Array>, D: number, containerLength: number): Uint8Array {
  const out = new Uint8Array(D * CHUNK_BYTES);
  for (let i = 0; i < D; i++) out.set(chunks.get(i)!, i * CHUNK_BYTES);
  return out.slice(0, containerLength);
}
