import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { deflateSync } from 'fflate';
import { boundedInflate, buildContainer, openContainer, parseContainerHeader, writeHeader } from './container';
import { ByteWriter, sha256 } from './bytes';
import { crc32 } from './crc32';
import { TapeShiftError } from './errors';
import { seededBytes } from './prng';

const text = (s: string) => new TextEncoder().encode(s);

describe('container v1', () => {
  it('round-trips and stores incompressible data uncompressed', async () => {
    const bytes = seededBytes(2048, 1);
    const c = await buildContainer({ bytes, name: 'r.bin' });
    expect(c.compressed).toBe(false);
    const out = await openContainer(c.bytes);
    expect(out.bytes).toEqual(bytes);
  });

  it('detects header corruption via CRC', async () => {
    const c = await buildContainer({ bytes: text('x'), name: 'x' });
    const bad = c.bytes.slice();
    bad[7]! ^= 0x40;
    await expect(openContainer(bad)).rejects.toMatchObject({ code: 'CONTAINER_INVALID' });
  });

  it('rejects unknown versions with UNSUPPORTED_VERSION (when the header CRC is valid)', async () => {
    const c = await buildContainer({ bytes: text('x'), name: 'x' });
    const bad = c.bytes.slice();
    bad[4] = 2;
    new DataView(bad.buffer).setUint32(10, crc32(bad, 0, 10), false);
    await expect(openContainer(bad)).rejects.toMatchObject({ code: 'UNSUPPORTED_VERSION' });
  });

  it('reports a corrupted version byte as corruption, not as a newer version', async () => {
    const c = await buildContainer({ bytes: text('x'), name: 'x' });
    const bad = c.bytes.slice();
    bad[4] = 2;
    await expect(openContainer(bad)).rejects.toMatchObject({ code: 'CONTAINER_INVALID' });
  });

  it('reports INTEGRITY_MISMATCH when stored data does not match its SHA-256', async () => {
    const c = await buildContainer({ bytes: seededBytes(100, 2), name: 'x' });
    const bad = c.bytes.slice();
    bad[bad.length - 1]! ^= 1;
    await expect(openContainer(bad)).rejects.toMatchObject({ code: 'INTEGRITY_MISMATCH' });
  });

  it('refuses a decompression bomb larger than the declared size', async () => {
    const bomb = deflateSync(new Uint8Array(10_000_000));
    expect(bomb.length).toBeLessThan(20_000);
    expect(() => boundedInflate(bomb, 1000)).toThrow(TapeShiftError);

    // A crafted container declaring 100 bytes but carrying the bomb.
    const body = new ByteWriter()
      .u8(1)
      .u32(100)
      .bytes(await sha256(new Uint8Array(100)))
      .u8(1)
      .bytes(text('b'))
      .u8(0)
      .bytes(bomb)
      .finish();
    const header = writeHeader({ encrypted: false, bodyLength: body.length });
    const crafted = new Uint8Array(header.length + body.length);
    crafted.set(header);
    crafted.set(body, header.length);
    await expect(openContainer(crafted)).rejects.toMatchObject({ code: 'CONTAINER_INVALID' });
  });

  it('rejects oversized declared lengths before allocating', () => {
    const header = writeHeader({ encrypted: false, bodyLength: 0x7fffffff });
    expect(() => parseContainerHeader(header)).toThrow(TapeShiftError);
  });

  it('sanitizes a hostile filename on the way in and on the way out', async () => {
    const c = await buildContainer({ bytes: text('x'), name: '../../etc/passwd' });
    expect(c.name).toBe('passwd');
    const out = await openContainer(c.bytes);
    expect(out.name).toBe('passwd');
  });

  it('Property 4: openContainer only throws TapeShiftError on garbage', async () => {
    await fc.assert(
      fc.asyncProperty(fc.uint8Array({ maxLength: 300 }), async (bytes) => {
        try {
          await openContainer(bytes);
        } catch (e) {
          expect(e).toBeInstanceOf(TapeShiftError);
        }
      }),
      { numRuns: 500, seed: 3 },
    );
  });
});
