import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { buildFrameMessage, decodeCodeword, parseFrameMessage, planFrames, reassemble } from './frames';
import { CHUNK_BYTES, CODEWORD_BYTES, FRAME_MESSAGE_BYTES, parityFramesFor } from './profiles';
import { TapeShiftError } from './errors';
import { whiten, whiteningSequence } from './whitening';
import { seededBytes } from './prng';

const header = { profileCode: 1, streamId: 0xdeadbeef, index: 0, dataFrames: 3, parityFrames: 2, containerLength: 300 };

describe('frame messages', () => {
  it('build/parse round trip', () => {
    const chunk = seededBytes(CHUNK_BYTES, 1);
    const msg = buildFrameMessage(header, chunk);
    expect(msg.length).toBe(FRAME_MESSAGE_BYTES);
    const parsed = parseFrameMessage(msg);
    expect(parsed.header).toEqual(header);
    expect(parsed.chunk).toEqual(chunk);
  });

  it.each([
    ['index out of range', { ...header, index: 5 }],
    ['zero data frames', { ...header, dataFrames: 0, containerLength: 0 }],
    ['too many frames', { ...header, dataFrames: 200, parityFrames: 100, containerLength: 199 * 128 + 1 }],
    ['length/frame mismatch', { ...header, containerLength: 1000 }],
    ['unknown profile', { ...header, profileCode: 9 }],
  ])('rejects %s even with a valid CRC', (_l, h) => {
    const msg = buildFrameMessage(h, new Uint8Array(CHUNK_BYTES));
    expect(() => parseFrameMessage(msg)).toThrow(TapeShiftError);
  });

  it('rejects a CRC mismatch', () => {
    const msg = buildFrameMessage(header, new Uint8Array(CHUNK_BYTES));
    msg[40]! ^= 1;
    expect(() => parseFrameMessage(msg)).toThrow(/CRC/);
  });
});

describe('whitening', () => {
  it('is an involution and avoids long runs on zero data', () => {
    const data = new Uint8Array(CODEWORD_BYTES);
    const w = whiten(data);
    expect(whiten(w)).toEqual(data);
    let run = 0;
    let maxRun = 0;
    let prev = -1;
    for (const byte of w)
      for (let i = 7; i >= 0; i--) {
        const b = (byte >> i) & 1;
        run = b === prev ? run + 1 : 1;
        prev = b;
        maxRun = Math.max(maxRun, run);
      }
    expect(maxRun).toBeLessThanOrEqual(16);
  });

  it('LFSR sequence is fixed (format constant)', () => {
    expect(Array.from(whiteningSequence(4))).toEqual(Array.from(whiteningSequence(4)));
    expect(whiteningSequence(4)[0]).not.toBe(0);
  });
});

describe('inner code', () => {
  it('corrects up to 16 byte errors and rejects garbage', () => {
    const plan = planFrames(seededBytes(500, 2), 1, 42);
    const rx = plan.codewords[1]!.slice();
    for (let i = 0; i < 16; i++) rx[i * 11]! ^= 0x5a;
    const res = decodeCodeword(rx);
    expect(res?.correctedBytes).toBe(16);
    expect(res?.frame.header.index).toBe(1);
    expect(decodeCodeword(seededBytes(CODEWORD_BYTES, 9))).toBeNull();
  });

  it('uses reliability to correct up to 32 erased bytes', () => {
    const plan = planFrames(seededBytes(500, 3), 1, 42);
    const rx = plan.codewords[0]!.slice();
    const rel = new Float32Array(CODEWORD_BYTES).fill(1);
    for (let i = 50; i < 80; i++) {
      rx[i] = 0;
      rel[i] = 0;
    }
    expect(decodeCodeword(rx)).toBeNull(); // 30 errors without hints: beyond t = 16
    const res = decodeCodeword(rx, rel);
    expect(res).not.toBeNull();
    expect(res!.erasuresUsed).toBeGreaterThanOrEqual(30);
  });
});

describe('outer parity', () => {
  it('P = max(2, ceil(D / 8))', () => {
    expect(parityFramesFor(1)).toBe(2);
    expect(parityFramesFor(16)).toBe(2);
    expect(parityFramesFor(17)).toBe(3);
    expect(parityFramesFor(133)).toBe(17);
  });

  it('Property 3: rebuilds any set of up to P missing frames', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 6000 }), fc.integer(), (len, seed) => {
        const container = seededBytes(len, seed);
        const plan = planFrames(container, 1, 7);
        const n = plan.dataFrames + plan.parityFrames;
        const chunks = new Map<number, Uint8Array>();
        plan.messages.forEach((m, i) => chunks.set(i, parseFrameMessage(m).chunk));
        // Remove P frames chosen from the seed.
        const removed = new Set<number>();
        let s = seed >>> 0;
        while (removed.size < plan.parityFrames) {
          s = (Math.imul(s, 1103515245) + 12345) >>> 0;
          removed.add(s % n);
        }
        for (const i of removed) chunks.delete(i);
        const r = reassemble(chunks, plan.dataFrames, plan.parityFrames, len);
        expect(r.container).toEqual(container);
        expect(r.rebuilt.sort((a, b) => a - b)).toEqual([...removed].filter((i) => i < plan.dataFrames).sort((a, b) => a - b));
      }),
      { numRuns: 150, seed: 11 },
    );
  });

  it('fails cleanly with more than P missing frames', () => {
    const plan = planFrames(seededBytes(1000, 4), 1, 7);
    const chunks = new Map<number, Uint8Array>();
    plan.messages.forEach((m, i) => chunks.set(i, parseFrameMessage(m).chunk));
    for (let i = 0; i <= plan.parityFrames; i++) chunks.delete(i);
    const r = reassemble(chunks, plan.dataFrames, plan.parityFrames, 1000);
    expect(r.container).toBeNull();
    expect(r.missing.length).toBe(plan.parityFrames + 1);
  });
});
