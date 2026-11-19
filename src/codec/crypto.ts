/**
 * Optional password protection: Argon2id (hash-wasm, RFC 9106) -> 256-bit key -> AES-256-GCM (Web Crypto).
 * The container header (including KDF parameters, salt and nonce) is GCM additional data, so any change
 * to it fails authentication. Salt (16 B) and nonce (12 B) are fresh random values for every encode.
 */
import { argon2id } from 'hash-wasm';
import { TapeShiftError } from './errors';

export const KDF_ARGON2ID = 1;
export const SALT_BYTES = 16;
export const NONCE_BYTES = 12;
export const GCM_TAG_BYTES = 16;

export interface KdfParams {
  id: number;
  memoryKiB: number;
  iterations: number;
  parallelism: number;
  salt: Uint8Array;
}

/** RFC 9106 second recommended option uses 64 MiB; t = 3, p = 1 suits single-threaded WASM. */
export const DEFAULT_KDF: Omit<KdfParams, 'salt'> = { id: KDF_ARGON2ID, memoryKiB: 64 * 1024, iterations: 3, parallelism: 1 };

/**
 * Bounds applied to untrusted headers. The KDF runs before authentication, so a crafted file must not be able
 * to request more than ~1.3x the default work (review finding: 256 MiB x 10 passes was ~14x the default time).
 */
export const KDF_LIMITS = { minMemoryKiB: 8 * 1024, maxMemoryKiB: 64 * 1024, maxIterations: 4, maxParallelism: 4 } as const;

export function validateKdfParams(k: KdfParams): void {
  const ok =
    k.id === KDF_ARGON2ID &&
    Number.isInteger(k.memoryKiB) &&
    k.memoryKiB >= KDF_LIMITS.minMemoryKiB &&
    k.memoryKiB <= KDF_LIMITS.maxMemoryKiB &&
    k.iterations >= 1 &&
    k.iterations <= KDF_LIMITS.maxIterations &&
    k.parallelism >= 1 &&
    k.parallelism <= KDF_LIMITS.maxParallelism &&
    k.salt.length === SALT_BYTES;
  if (!ok) throw new TapeShiftError('CONTAINER_INVALID', 'Key derivation parameters are out of range.');
}

function subtle(): SubtleCrypto {
  const s = globalThis.crypto?.subtle;
  if (!s) throw new TapeShiftError('CRYPTO_UNAVAILABLE', 'Web Crypto is not available (a secure context is required).');
  return s;
}

function randomBytes(n: number): Uint8Array {
  const out = new Uint8Array(n);
  globalThis.crypto.getRandomValues(out);
  return out;
}

/** Raw 32-byte Argon2id output. Exported for oracle tests; production code uses deriveKey(). */
export async function argon2idRaw(password: string, kdf: KdfParams): Promise<Uint8Array> {
  validateKdfParams(kdf);
  try {
    return await argon2id({
      password: new TextEncoder().encode(password.normalize('NFC')),
      salt: kdf.salt,
      parallelism: kdf.parallelism,
      iterations: kdf.iterations,
      memorySize: kdf.memoryKiB,
      hashLength: 32,
      outputType: 'binary',
    });
  } catch {
    // e.g. the browser refuses to grow WebAssembly memory; never leak a raw RangeError.
    throw new TapeShiftError('CRYPTO_UNAVAILABLE', 'Key derivation could not run in this browser (not enough memory).');
  }
}

export async function deriveKey(password: string, kdf: KdfParams): Promise<CryptoKey> {
  const raw = await argon2idRaw(password, kdf);
  try {
    return await subtle().importKey('raw', raw as Uint8Array<ArrayBuffer>, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt']);
  } finally {
    raw.fill(0);
  }
}

export interface EncryptHeaderFields {
  encrypted: true;
  bodyLength: number;
  kdf: KdfParams;
  nonce: Uint8Array;
}

export async function encryptBody(
  body: Uint8Array,
  password: string,
  writeHeader: (f: EncryptHeaderFields) => Uint8Array,
  kdfOverride?: Omit<KdfParams, 'salt'>,
): Promise<{ header: Uint8Array; ciphertext: Uint8Array }> {
  if (password.length === 0) throw new TapeShiftError('INVALID_INPUT', 'Password must not be empty.');
  const kdf: KdfParams = { ...(kdfOverride ?? DEFAULT_KDF), salt: randomBytes(SALT_BYTES) };
  const nonce = randomBytes(NONCE_BYTES);
  const header = writeHeader({ encrypted: true, bodyLength: body.length + GCM_TAG_BYTES, kdf, nonce });
  const key = await deriveKey(password, kdf);
  const ct = await subtle().encrypt(
    { name: 'AES-GCM', iv: nonce as Uint8Array<ArrayBuffer>, additionalData: header as Uint8Array<ArrayBuffer>, tagLength: 128 },
    key,
    body as Uint8Array<ArrayBuffer>,
  );
  return { header, ciphertext: new Uint8Array(ct) };
}

/** Throws AUTH_FAILED for a wrong password or any modification of header or ciphertext. */
export async function decryptBody(
  ciphertext: Uint8Array,
  password: string,
  kdf: KdfParams,
  nonce: Uint8Array,
  header: Uint8Array,
): Promise<Uint8Array> {
  // Reject impossible ciphertexts before paying for the KDF.
  if (ciphertext.length < GCM_TAG_BYTES) throw new TapeShiftError('CONTAINER_INVALID', 'Encrypted body is shorter than its tag.');
  const key = await deriveKey(password, kdf);
  try {
    const pt = await subtle().decrypt(
      { name: 'AES-GCM', iv: nonce as Uint8Array<ArrayBuffer>, additionalData: header as Uint8Array<ArrayBuffer>, tagLength: 128 },
      key,
      ciphertext as Uint8Array<ArrayBuffer>,
    );
    return new Uint8Array(pt);
  } catch {
    throw new TapeShiftError('AUTH_FAILED', 'Wrong password, or the protected data was altered.');
  }
}
