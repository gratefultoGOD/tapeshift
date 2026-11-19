/**
 * Container v1: the byte structure that the frames carry.
 *
 *   header: "TAPE" | version | flags | bodyLength | [encryption params] | CRC-32(header)
 *   body:   compression | originalSize | SHA-256 | name | MIME | stored data
 *
 * The body is AES-256-GCM encrypted (header = additional data) when flags bit 0 is set; see crypto.ts.
 */
import { deflateSync, inflateSync } from 'fflate';
import { ByteReader, ByteWriter, bytesEqual, sha256 } from './bytes';
import { crc32 } from './crc32';
import { TapeShiftError } from './errors';
import { sanitizeFilename, sanitizeMime } from './filename';
import { MAX_CONTAINER_BYTES, MAX_FILE_BYTES, MAX_MIME_BYTES, MAX_NAME_BYTES } from './profiles';
import { decryptBody, encryptBody, KDF_ARGON2ID, validateKdfParams, type KdfParams } from './crypto';

export const CONTAINER_MAGIC = Uint8Array.of(0x54, 0x41, 0x50, 0x45); // "TAPE"
export const CONTAINER_VERSION = 1;
export const FLAG_ENCRYPTED = 0x01;

export const COMPRESSION_NONE = 0;
export const COMPRESSION_DEFLATE = 1;

export interface FileInput {
  bytes: Uint8Array;
  name: string;
  mime?: string;
}

export interface ContainerInfo {
  bytes: Uint8Array;
  /** Original file SHA-256. */
  sha256: Uint8Array;
  compressed: boolean;
  encrypted: boolean;
  storedBytes: number;
  name: string;
  mime: string;
}

export interface ParsedContainerHeader {
  version: number;
  encrypted: boolean;
  bodyLength: number;
  headerBytes: Uint8Array;
  kdf?: KdfParams;
  nonce?: Uint8Array;
}

export interface RecoveredFile {
  name: string;
  mime: string;
  bytes: Uint8Array;
  sha256Expected: Uint8Array;
  sha256Actual: Uint8Array;
  compressed: boolean;
  encrypted: boolean;
}

const utf8 = new TextEncoder();
const utf8Decoder = new TextDecoder('utf-8', { fatal: false });

export function chooseStoredData(bytes: Uint8Array): { stored: Uint8Array; compression: number } {
  if (bytes.length === 0) return { stored: bytes, compression: COMPRESSION_NONE };
  const deflated = deflateSync(bytes, { level: 9, mem: 8 });
  return deflated.length < bytes.length
    ? { stored: deflated, compression: COMPRESSION_DEFLATE }
    : { stored: bytes, compression: COMPRESSION_NONE };
}

export interface BuildContainerOptions {
  password?: string;
  /** Override KDF cost (tests). Defaults to DEFAULT_KDF in crypto.ts. */
  kdf?: Omit<KdfParams, 'salt'>;
}

export async function buildContainer(input: FileInput, options: BuildContainerOptions = {}): Promise<ContainerInfo> {
  if (!(input.bytes instanceof Uint8Array)) throw new TapeShiftError('INVALID_INPUT', 'File bytes must be a Uint8Array.');
  if (input.bytes.length > MAX_FILE_BYTES) {
    throw new TapeShiftError('FILE_TOO_LARGE', `File is ${input.bytes.length} bytes; the limit is ${MAX_FILE_BYTES} bytes.`);
  }
  const name = sanitizeFilename(input.name);
  const mime = sanitizeMime(input.mime);
  const nameBytes = utf8.encode(name);
  const mimeBytes = utf8.encode(mime);
  const digest = await sha256(input.bytes);
  const { stored, compression } = chooseStoredData(input.bytes);

  const body = new ByteWriter(stored.length + 200)
    .u8(compression)
    .u32(input.bytes.length)
    .bytes(digest)
    .u8(nameBytes.length)
    .bytes(nameBytes)
    .u8(mimeBytes.length)
    .bytes(mimeBytes)
    .bytes(stored)
    .finish();

  const encrypted = options.password !== undefined;
  let bodyOut = body;
  let header: Uint8Array;
  if (encrypted) {
    const enc = await encryptBody(body, options.password!, (fields) => writeHeader(fields), options.kdf);
    header = enc.header;
    bodyOut = enc.ciphertext;
  } else {
    header = writeHeader({ encrypted: false, bodyLength: body.length });
  }

  const bytes = new Uint8Array(header.length + bodyOut.length);
  bytes.set(header);
  bytes.set(bodyOut, header.length);
  if (bytes.length > MAX_CONTAINER_BYTES) throw new TapeShiftError('FILE_TOO_LARGE', 'Container exceeds the size limit.');
  return {
    bytes,
    sha256: digest,
    compressed: compression === COMPRESSION_DEFLATE,
    encrypted,
    storedBytes: stored.length,
    name,
    mime,
  };
}

export interface HeaderFields {
  encrypted: boolean;
  bodyLength: number;
  kdf?: KdfParams;
  nonce?: Uint8Array;
}

export function writeHeader(f: HeaderFields): Uint8Array {
  const w = new ByteWriter(64)
    .bytes(CONTAINER_MAGIC)
    .u8(CONTAINER_VERSION)
    .u8(f.encrypted ? FLAG_ENCRYPTED : 0)
    .u32(f.bodyLength);
  if (f.encrypted) {
    if (!f.kdf || !f.nonce) throw new Error('Encrypted header needs KDF params and nonce.');
    w.u8(f.kdf.id).u32(f.kdf.memoryKiB).u8(f.kdf.iterations).u8(f.kdf.parallelism).bytes(f.kdf.salt).bytes(f.nonce);
  }
  const partial = w.finish();
  return new ByteWriter(partial.length + 4).bytes(partial).u32(crc32(partial)).finish();
}

export function parseContainerHeader(bytes: Uint8Array): ParsedContainerHeader {
  const r = new ByteReader(bytes, 'CONTAINER_INVALID');
  const magic = r.bytesCopy(4, 'container magic');
  if (!bytesEqual(magic, CONTAINER_MAGIC)) throw new TapeShiftError('CONTAINER_INVALID', 'Container magic mismatch.');
  // Verify the header CRC before trusting any field (layout length depends only on the encrypted flag).
  const peekFlags = bytes[5] ?? 0;
  const expectedHeaderLen = 10 + (peekFlags & FLAG_ENCRYPTED ? 35 : 0);
  if (bytes.length < expectedHeaderLen + 4) throw new TapeShiftError('CONTAINER_INVALID', 'Container header is truncated.');
  const crcView = new DataView(bytes.buffer, bytes.byteOffset + expectedHeaderLen, 4);
  if (crc32(bytes, 0, expectedHeaderLen) !== crcView.getUint32(0, false)) {
    throw new TapeShiftError('CONTAINER_INVALID', 'Container header CRC mismatch.');
  }
  const version = r.u8('container version');
  if (version !== CONTAINER_VERSION) {
    throw new TapeShiftError('UNSUPPORTED_VERSION', `Container version ${version} is not supported.`);
  }
  const flags = r.u8('flags');
  if ((flags & ~FLAG_ENCRYPTED) !== 0) throw new TapeShiftError('UNSUPPORTED_VERSION', 'Unknown container flags.');
  const encrypted = (flags & FLAG_ENCRYPTED) !== 0;
  const bodyLength = r.u32('body length');
  if (bodyLength > MAX_CONTAINER_BYTES) throw new TapeShiftError('CONTAINER_INVALID', 'Body length exceeds the limit.');

  let kdf: KdfParams | undefined;
  let nonce: Uint8Array | undefined;
  if (encrypted) {
    const id = r.u8('kdf id');
    if (id !== KDF_ARGON2ID) throw new TapeShiftError('UNSUPPORTED_VERSION', 'Unknown key derivation function.');
    const memoryKiB = r.u32('kdf memory');
    const iterations = r.u8('kdf iterations');
    const parallelism = r.u8('kdf parallelism');
    const salt = r.bytesCopy(16, 'salt');
    nonce = r.bytesCopy(12, 'nonce');
    kdf = { id, memoryKiB, iterations, parallelism, salt };
    validateKdfParams(kdf);
  }
  const headerLen = r.position;
  r.u32('header CRC'); // verified above
  // Exact length: trailing bytes would sit outside both the GCM additional data and the ciphertext.
  if (r.remaining !== bodyLength) throw new TapeShiftError('CONTAINER_INVALID', 'Container body length does not match.');
  return { version, encrypted, bodyLength, headerBytes: bytes.slice(0, headerLen + 4), ...(kdf ? { kdf } : {}), ...(nonce ? { nonce } : {}) };
}

/**
 * Parse, decrypt (if needed), decompress with a hard bound and verify SHA-256.
 * Throws PASSWORD_REQUIRED, AUTH_FAILED, CONTAINER_INVALID or INTEGRITY_MISMATCH.
 */
export async function openContainer(bytes: Uint8Array, password?: string): Promise<RecoveredFile> {
  const header = parseContainerHeader(bytes);
  let body: Uint8Array = bytes.slice(header.headerBytes.length, header.headerBytes.length + header.bodyLength);
  if (header.encrypted) {
    if (password === undefined || password.length === 0) {
      throw new TapeShiftError('PASSWORD_REQUIRED', 'This recording is password protected.');
    }
    body = await decryptBody(body, password, header.kdf!, header.nonce!, header.headerBytes);
  }

  const r = new ByteReader(body, 'CONTAINER_INVALID');
  const compression = r.u8('compression');
  if (compression !== COMPRESSION_NONE && compression !== COMPRESSION_DEFLATE) {
    throw new TapeShiftError('CONTAINER_INVALID', 'Unknown compression method.');
  }
  const originalSize = r.u32('original size');
  if (originalSize > MAX_FILE_BYTES) throw new TapeShiftError('CONTAINER_INVALID', 'Declared file size exceeds the limit.');
  const sha256Expected = r.bytesCopy(32, 'sha256');
  const nameLen = r.u8('name length');
  if (nameLen > MAX_NAME_BYTES) throw new TapeShiftError('CONTAINER_INVALID', 'Filename too long.');
  const rawName = utf8Decoder.decode(r.bytesCopy(nameLen, 'name'));
  const mimeLen = r.u8('mime length');
  if (mimeLen > MAX_MIME_BYTES) throw new TapeShiftError('CONTAINER_INVALID', 'MIME type too long.');
  const rawMime = utf8Decoder.decode(r.bytesCopy(mimeLen, 'mime'));
  const stored = r.rest();

  let data: Uint8Array;
  if (compression === COMPRESSION_NONE) {
    if (stored.length !== originalSize) throw new TapeShiftError('CONTAINER_INVALID', 'Stored size does not match declared size.');
    data = stored;
  } else {
    data = boundedInflate(stored, originalSize);
  }

  const sha256Actual = await sha256(data);
  if (!bytesEqual(sha256Actual, sha256Expected)) {
    throw new TapeShiftError('INTEGRITY_MISMATCH', 'Recovered bytes do not match the stored SHA-256.');
  }
  return {
    name: sanitizeFilename(rawName),
    mime: sanitizeMime(rawMime),
    bytes: data,
    sha256Expected,
    sha256Actual,
    compressed: compression === COMPRESSION_DEFLATE,
    encrypted: header.encrypted,
  };
}

/** Inflate into a buffer of exactly expected+1 bytes so an oversized stream is detected, never allocated. */
export function boundedInflate(stored: Uint8Array, expected: number): Uint8Array {
  let out: Uint8Array;
  try {
    out = inflateSync(stored, { out: new Uint8Array(expected + 1) });
  } catch {
    throw new TapeShiftError('CONTAINER_INVALID', 'Compressed data is corrupt or larger than declared.');
  }
  if (out.length !== expected) {
    throw new TapeShiftError('CONTAINER_INVALID', 'Decompressed size does not match the declared size.');
  }
  return out.slice();
}
