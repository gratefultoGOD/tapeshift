import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { argon2idRaw, KDF_ARGON2ID, validateKdfParams } from './crypto';
import { buildContainer, openContainer, parseContainerHeader } from './container';
import { decodeRecording, encodeFile, toHex } from './index';
import { TapeShiftError } from './errors';

const fixture = JSON.parse(readFileSync(new URL('./__fixtures__/argon2id-vectors.json', import.meta.url), 'utf8')) as {
  generator: string;
  vectors: Array<{ password: string; salt: string; memoryKiB: number; iterations: number; parallelism: number; hash: string }>;
};
const hex = (s: string) => Uint8Array.from(s.match(/../g) ?? [], (h) => parseInt(h, 16));
const CHEAP = { id: KDF_ARGON2ID, memoryKiB: 8192, iterations: 1, parallelism: 1 };
const text = (s: string) => new TextEncoder().encode(s);

describe('Argon2id vs argon2-cffi (libargon2) oracle', () => {
  it('fixture comes from the reference implementation', () => {
    expect(fixture.generator).toMatch(/^argon2-cffi /);
  });

  it.each(fixture.vectors.map((v) => [`m=${v.memoryKiB} t=${v.iterations} p=${v.parallelism}`, v] as const))(
    '%s matches',
    async (_l, v) => {
      const out = await argon2idRaw(v.password, {
        id: KDF_ARGON2ID,
        memoryKiB: v.memoryKiB,
        iterations: v.iterations,
        parallelism: v.parallelism,
        salt: hex(v.salt),
      });
      expect(toHex(out)).toBe(v.hash);
    },
  );
});

describe('KDF parameter bounds (untrusted headers)', () => {
  const salt = new Uint8Array(16);
  it.each([
    ['256 MiB (4x default; KDF runs before authentication)', { ...CHEAP, memoryKiB: 256 * 1024 }],
    ['10 passes', { ...CHEAP, iterations: 10 }],
    ['huge memory', { ...CHEAP, memoryKiB: 4 * 1024 * 1024 }],
    ['tiny memory', { ...CHEAP, memoryKiB: 64 }],
    ['too many passes', { ...CHEAP, iterations: 200 }],
    ['zero passes', { ...CHEAP, iterations: 0 }],
    ['unknown kdf', { ...CHEAP, id: 9 }],
  ])('rejects %s', (_l, k) => {
    expect(() => validateKdfParams({ ...k, salt })).toThrow(TapeShiftError);
  });
});

describe('password-protected containers (AES-256-GCM)', () => {
  const file = { bytes: text('Meet at the old radio shack at 7.'), name: 'secret-note.txt', mime: 'text/plain' };

  it('round-trips with the right password and hides name and MIME', async () => {
    const c = await buildContainer(file, { password: 'tape-2026', kdf: CHEAP });
    expect(c.encrypted).toBe(true);
    const raw = new TextDecoder('latin1').decode(c.bytes);
    expect(raw).not.toContain('secret-note');
    expect(raw).not.toContain('text/plain');
    expect(raw).not.toContain('radio shack');
    const out = await openContainer(c.bytes, 'tape-2026');
    expect(new TextDecoder().decode(out.bytes)).toBe('Meet at the old radio shack at 7.');
    expect(out.name).toBe('secret-note.txt');
    expect(out.encrypted).toBe(true);
  });

  it('uses a fresh salt and nonce every time', async () => {
    const a = parseContainerHeader((await buildContainer(file, { password: 'x', kdf: CHEAP })).bytes);
    const b = parseContainerHeader((await buildContainer(file, { password: 'x', kdf: CHEAP })).bytes);
    expect(toHex(a.kdf!.salt)).not.toBe(toHex(b.kdf!.salt));
    expect(toHex(a.nonce!)).not.toBe(toHex(b.nonce!));
  });

  it('requires a password', async () => {
    const c = await buildContainer(file, { password: 'pw', kdf: CHEAP });
    await expect(openContainer(c.bytes)).rejects.toMatchObject({ code: 'PASSWORD_REQUIRED' });
  });

  it('fails authentication with a wrong password', async () => {
    const c = await buildContainer(file, { password: 'right', kdf: CHEAP });
    await expect(openContainer(c.bytes, 'wrong')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it('fails authentication when the ciphertext is altered', async () => {
    const c = await buildContainer(file, { password: 'pw', kdf: CHEAP });
    const bad = c.bytes.slice();
    bad[bad.length - 20]! ^= 0x01;
    await expect(openContainer(bad, 'pw')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it('fails authentication when header metadata is altered (header is GCM additional data)', async () => {
    const c = await buildContainer(file, { password: 'pw', kdf: CHEAP });
    const bad = c.bytes.slice();
    // Flip a salt byte and fix the header CRC so only GCM can catch it.
    bad[20]! ^= 0x01;
    const { crc32 } = await import('./crc32');
    const headerLen = 4 + 1 + 1 + 4 + 1 + 4 + 1 + 1 + 16 + 12;
    new DataView(bad.buffer).setUint32(headerLen, crc32(bad, 0, headerLen), false);
    await expect(openContainer(bad, 'pw')).rejects.toMatchObject({ code: 'AUTH_FAILED' });
  });

  it('accepts the default cost (the limit must not reject our own recordings)', () => {
    expect(() => validateKdfParams({ id: KDF_ARGON2ID, memoryKiB: 65536, iterations: 3, parallelism: 1, salt: new Uint8Array(16) })).not.toThrow();
  });

  it('rejects trailing bytes after the declared body', async () => {
    const c = await buildContainer(file, { password: 'pw', kdf: CHEAP });
    const extended = new Uint8Array(c.bytes.length + 3);
    extended.set(c.bytes);
    await expect(openContainer(extended, 'pw')).rejects.toMatchObject({ code: 'CONTAINER_INVALID' });
  });

  it('works end to end through audio, with a separate unlock step', async () => {
    const enc = await encodeFile(file, { password: 'cassette', kdf: CHEAP });
    expect(enc.stats.encrypted).toBe(true);
    const locked = await decodeRecording(enc.wav);
    expect(locked.status).toBe('needs-password');
    expect(locked.file).toBeUndefined();
    const wrong = await decodeRecording(enc.wav, { password: 'nope' });
    expect(wrong.status).toBe('auth-failed');
    expect(wrong.file).toBeUndefined();
    const ok = await decodeRecording(enc.wav, { password: 'cassette' });
    expect(ok.status).toBe('recovered');
    expect(new TextDecoder().decode(ok.file!.bytes)).toBe('Meet at the old radio shack at 7.');
  });
});
