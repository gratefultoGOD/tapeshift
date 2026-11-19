import { describe, expect, it } from 'vitest';
import { crc32 } from './crc32';
import { ByteReader, ByteWriter, toHex } from './bytes';
import { TapeShiftError } from './errors';

describe('crc32', () => {
  it('matches the CRC-32/IEEE check value', () => {
    expect(crc32(new TextEncoder().encode('123456789'))).toBe(0xcbf43926);
  });

  it('is 0 for empty input', () => {
    expect(crc32(new Uint8Array(0))).toBe(0);
  });

  it('supports sub-ranges', () => {
    const b = new TextEncoder().encode('xx123456789yy');
    expect(crc32(b, 2, 11)).toBe(0xcbf43926);
  });
});

describe('ByteReader / ByteWriter', () => {
  it('round-trips big-endian integers', () => {
    const w = new ByteWriter(1).u8(0xab).u16(0x1234).u32(0xdeadbeef).bytes(Uint8Array.of(1, 2, 3));
    const bytes = w.finish();
    expect(toHex(bytes)).toBe('ab1234deadbeef010203');
    const r = new ByteReader(bytes);
    expect(r.u8()).toBe(0xab);
    expect(r.u16()).toBe(0x1234);
    expect(r.u32()).toBe(0xdeadbeef);
    expect(Array.from(r.bytesCopy(3))).toEqual([1, 2, 3]);
    expect(r.remaining).toBe(0);
  });

  it('throws TapeShiftError on overrun instead of RangeError', () => {
    const r = new ByteReader(Uint8Array.of(1, 2), 'WAV_INVALID');
    expect(() => r.u32()).toThrow(TapeShiftError);
    try {
      r.u32();
    } catch (e) {
      expect((e as TapeShiftError).code).toBe('WAV_INVALID');
    }
    expect(() => r.bytesCopy(-1)).toThrow(TapeShiftError);
  });
});
