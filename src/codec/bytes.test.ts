import { describe, expect, it } from 'vitest';
import { ByteReader, ByteWriter, bytesEqual, concatBytes, sha256, toHex } from './bytes';
import { TapeShiftError } from './errors';

describe('ByteReader', () => {
  it('reads big-endian fields and tracks its position', () => {
    const r = new ByteReader(Uint8Array.of(0x01, 0x02, 0x03, 0xde, 0xad, 0xbe, 0xef, 9, 8, 7));
    expect(r.u8()).toBe(1);
    expect(r.u16()).toBe(0x0203);
    expect(r.u32()).toBe(0xdeadbeef);
    expect(r.position).toBe(7);
    expect(r.remaining).toBe(3);
    expect(Array.from(r.rest())).toEqual([9, 8, 7]);
    expect(r.remaining).toBe(0);
  });

  it('throws a TapeShiftError with the configured code when data runs out', () => {
    const r = new ByteReader(Uint8Array.of(1, 2), 'WAV_INVALID');
    r.u8();
    try {
      r.u16('frame size');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(TapeShiftError);
      expect((e as TapeShiftError).code).toBe('WAV_INVALID');
      expect((e as TapeShiftError).message).toContain('frame size');
    }
    expect(() => r.bytesCopy(-1)).toThrow(TapeShiftError);
    expect(() => new ByteReader(new Uint8Array(0)).u32()).toThrow(TapeShiftError);
  });

  it('returns copies that do not follow later changes to the source', () => {
    const src = Uint8Array.of(1, 2, 3, 4);
    const copy = new ByteReader(src).bytesCopy(3);
    src[0] = 99;
    expect(Array.from(copy)).toEqual([1, 2, 3]);
  });

  it('respects the byte offset of a subarray', () => {
    const big = Uint8Array.of(0xff, 0xff, 0x12, 0x34);
    expect(new ByteReader(big.subarray(2)).u16()).toBe(0x1234);
  });
});

describe('ByteWriter', () => {
  it('grows past its initial capacity and writes big-endian', () => {
    const w = new ByteWriter(1);
    for (let i = 0; i < 100; i++) w.u32(0x01020304 + i);
    w.u16(0xabcd).u8(0x1ff).bytes(Uint8Array.of(7, 7));
    const out = w.finish();
    expect(out.length).toBe(405);
    expect(w.length).toBe(405);
    const v = new DataView(out.buffer);
    for (let i = 0; i < 100; i++) expect(v.getUint32(i * 4, false)).toBe(0x01020304 + i);
    expect(v.getUint16(400, false)).toBe(0xabcd);
    expect(out[402]).toBe(0xff);
    expect(Array.from(out.subarray(403))).toEqual([7, 7]);
  });
});

describe('byte helpers', () => {
  it('concatBytes, bytesEqual and toHex', () => {
    expect(Array.from(concatBytes([Uint8Array.of(1), new Uint8Array(0), Uint8Array.of(2, 3)]))).toEqual([1, 2, 3]);
    expect(bytesEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 2))).toBe(true);
    expect(bytesEqual(Uint8Array.of(1, 2), Uint8Array.of(1, 3))).toBe(false);
    expect(bytesEqual(Uint8Array.of(1), Uint8Array.of(1, 0))).toBe(false);
    expect(toHex(Uint8Array.of(0, 15, 16, 255))).toBe('000f10ff');
  });

  it('sha256 matches the FIPS 180-2 "abc" vector', async () => {
    expect(toHex(await sha256(new TextEncoder().encode('abc')))).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });
});
