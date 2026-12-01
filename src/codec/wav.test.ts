import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { parseWav, writeWav16 } from './wav';
import { TapeShiftError } from './errors';
import { decodeRecording, encodeFile, toHex } from './index';
import { seededBytes } from './prng';
import { resampleTo } from './impairments';
import { buildWav as buildMultiWav } from './__fixtures__/decode-corpus';

interface WavSpec {
  format: number;
  bits: number;
  channels: number;
  rate: number;
  extensible?: boolean;
  extraChunks?: Array<[string, Uint8Array]>;
}

/** Independent test writer for formats the app itself never produces. */
function buildWav(samples: Float32Array, spec: WavSpec): Uint8Array {
  const bps = spec.bits / 8;
  const block = bps * spec.channels;
  const data = new Uint8Array(samples.length * block);
  const dv = new DataView(data.buffer);
  for (let i = 0; i < samples.length; i++) {
    for (let c = 0; c < spec.channels; c++) {
      const s = Math.max(-1, Math.min(1, samples[i]!));
      const o = i * block + c * bps;
      if (spec.format === 3) {
        if (spec.bits === 32) dv.setFloat32(o, s, true);
        else dv.setFloat64(o, s, true);
      } else if (spec.bits === 8) data[o] = Math.round(s * 127) + 128;
      else if (spec.bits === 16) dv.setInt16(o, Math.round(s * 32767), true);
      else if (spec.bits === 24) {
        const v = Math.round(s * 8388607);
        data[o] = v & 0xff;
        data[o + 1] = (v >> 8) & 0xff;
        data[o + 2] = (v >> 16) & 0xff;
      } else dv.setInt32(o, Math.round(s * 2147483647), true);
    }
  }
  const fmtLen = spec.extensible ? 40 : 16;
  const extras = spec.extraChunks ?? [];
  const extraLen = extras.reduce((a, [, b]) => a + 8 + b.length + (b.length & 1), 0);
  const total = 12 + 8 + fmtLen + extraLen + 8 + data.length;
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  const ascii = (o: number, s: string) => [...s].forEach((ch, i) => (out[o + i] = ch.charCodeAt(0)));
  ascii(0, 'RIFF');
  v.setUint32(4, total - 8, true);
  ascii(8, 'WAVE');
  let o = 12;
  for (const [id, body] of extras) {
    ascii(o, id);
    v.setUint32(o + 4, body.length, true);
    out.set(body, o + 8);
    o += 8 + body.length + (body.length & 1);
  }
  ascii(o, 'fmt ');
  v.setUint32(o + 4, fmtLen, true);
  v.setUint16(o + 8, spec.extensible ? 0xfffe : spec.format, true);
  v.setUint16(o + 10, spec.channels, true);
  v.setUint32(o + 12, spec.rate, true);
  v.setUint32(o + 16, spec.rate * block, true);
  v.setUint16(o + 20, block, true);
  v.setUint16(o + 22, spec.bits, true);
  if (spec.extensible) {
    v.setUint16(o + 24, 22, true);
    v.setUint16(o + 26, spec.bits, true);
    v.setUint32(o + 28, 0, true);
    v.setUint16(o + 32, spec.format, true); // SubFormat GUID starts with the format tag
  }
  o += 8 + fmtLen;
  ascii(o, 'data');
  v.setUint32(o + 4, data.length, true);
  out.set(data, o + 8);
  return out;
}

describe('parseWav', () => {
  const tone = new Float32Array(480).map((_, n) => 0.5 * Math.sin((2 * Math.PI * 1000 * n) / 48000));

  it('reads its own 16-bit output exactly (within quantisation)', () => {
    const p = parseWav(writeWav16(tone, 48000));
    expect(p.info).toMatchObject({ sampleRate: 48000, channels: 1, bitsPerSample: 16, format: 'pcm', frames: 480 });
    for (let i = 0; i < tone.length; i++) expect(Math.abs(p.samples[i]! - tone[i]!)).toBeLessThan(1 / 16000);
  });

  it.each([
    ['8-bit PCM', { format: 1, bits: 8, channels: 1, rate: 22050 }, 1 / 100],
    ['24-bit PCM', { format: 1, bits: 24, channels: 1, rate: 44100 }, 1e-6],
    ['32-bit PCM', { format: 1, bits: 32, channels: 1, rate: 96000 }, 1e-6],
    ['32-bit float', { format: 3, bits: 32, channels: 1, rate: 48000 }, 1e-7],
    ['64-bit float', { format: 3, bits: 64, channels: 1, rate: 48000 }, 1e-7],
    ['stereo 16-bit', { format: 1, bits: 16, channels: 2, rate: 44100 }, 1 / 16000],
    ['extensible float stereo', { format: 3, bits: 32, channels: 2, rate: 48000, extensible: true }, 1e-7],
  ] as const)('reads %s', (_l, spec, tol) => {
    const p = parseWav(buildWav(tone, spec));
    expect(p.info.sampleRate).toBe(spec.rate);
    expect(p.info.channels).toBe(spec.channels);
    for (let i = 0; i < tone.length; i++) expect(Math.abs(p.samples[i]! - tone[i]!)).toBeLessThan(tol);
  });

  it('skips unknown and odd-sized chunks before fmt', () => {
    const wav = buildWav(tone, {
      format: 1,
      bits: 16,
      channels: 1,
      rate: 48000,
      extraChunks: [
        ['LIST', new TextEncoder().encode('INFOISFT\x05\x00\x00\x00Audac')],
        ['junk', Uint8Array.of(1, 2, 3)],
      ],
    });
    const p = parseWav(wav);
    expect(p.info.chunks).toEqual(['LIST', 'junk', 'fmt ', 'data']);
    expect(p.info.frames).toBe(480);
  });

  it.each([
    ['empty', new Uint8Array(0), 'WAV_INVALID'],
    ['RIFF only', new TextEncoder().encode('RIFF\x00\x00\x00\x00WAVX'), 'WAV_INVALID'],
    ['no fmt', new TextEncoder().encode('RIFF\x0c\x00\x00\x00WAVEdata\x00\x00\x00\x00'), 'WAV_INVALID'],
  ] as const)('rejects %s', (_l, bytes, code) => {
    expect(() => parseWav(bytes)).toThrow(TapeShiftError);
    try {
      parseWav(bytes);
    } catch (e) {
      expect((e as TapeShiftError).code).toBe(code);
    }
  });

  it('rejects unsupported sample rates and channel counts', () => {
    expect(() => parseWav(buildWav(tone, { format: 1, bits: 16, channels: 1, rate: 4000 }))).toThrow(/sample rate/);
    expect(() => parseWav(buildWav(tone.slice(0, 10), { format: 1, bits: 16, channels: 9, rate: 48000 }))).toThrow(/channel/);
  });

  it('warns about a truncated data chunk and keeps the samples that exist', () => {
    const wav = writeWav16(tone, 48000);
    const p = parseWav(wav.slice(0, 44 + 200));
    expect(p.info.frames).toBe(100);
    expect(p.info.warnings.join(' ')).toMatch(/truncated/);
  });

  it('refuses audio longer than the duration cap before allocating samples', () => {
    const header = writeWav16(new Float32Array(0), 8000);
    const v = new DataView(header.buffer);
    v.setUint32(40, 0xfffffff0, true); // claims ~4 GiB of data
    v.setUint32(4, 0xfffffff8, true);
    const padded = new Uint8Array(8000 * 2 * 601 + 44);
    padded.set(header);
    const pv = new DataView(padded.buffer);
    pv.setUint32(40, padded.length - 44, true);
    expect(() => parseWav(padded)).toThrow(TapeShiftError);
  });

  it('Property 4: never throws anything but TapeShiftError on random or mutated input', () => {
    const valid = writeWav16(tone, 48000);
    fc.assert(
      fc.property(
        fc.oneof(
          fc.uint8Array({ maxLength: 200 }),
          fc.array(fc.tuple(fc.nat(valid.length - 1), fc.integer({ min: 0, max: 255 })), { maxLength: 12 }).map((muts) => {
            const b = valid.slice(0, 44 + 64);
            for (const [i, x] of muts) if (i < b.length) b[i] = x;
            return b;
          }),
        ),
        (bytes) => {
          try {
            parseWav(bytes);
          } catch (e) {
            expect(e).toBeInstanceOf(TapeShiftError);
          }
        },
      ),
      { numRuns: 2000, seed: 7 },
    );
  });
});

describe('decoding WAVs exported by other tools', () => {
  it('recovers after 44.1 kHz float stereo export with extra chunks', async () => {
    const bytes = seededBytes(1200, 3);
    const enc = await encodeFile({ bytes, name: 'e.bin' });
    const at44 = resampleTo(parseWav(enc.wav).samples, 48000, 44100);
    const wav = buildWav(at44, {
      format: 3,
      bits: 32,
      channels: 2,
      rate: 44100,
      extensible: true,
      extraChunks: [['LIST', new Uint8Array(33)]],
    });
    const r = await decodeRecording(wav);
    expect(r.status).toBe('recovered');
    expect(toHex(r.file!.bytes)).toBe(toHex(bytes));
  });

  it('recovers from 8-bit 22.05 kHz (reliable profile)', async () => {
    const bytes = seededBytes(600, 4);
    const enc = await encodeFile({ bytes, name: 'lofi.bin' });
    const lofi = resampleTo(parseWav(enc.wav).samples, 48000, 22050);
    const r = await decodeRecording(buildWav(lofi, { format: 1, bits: 8, channels: 1, rate: 22050 }));
    expect(r.status).toBe('recovered');
    expect(toHex(r.file!.bytes)).toBe(toHex(bytes));
  });
});

describe('channels that cancel when mixed (Bug 3)', () => {
  const clean = async () => {
    const bytes = seededBytes(500, 12);
    const enc = await encodeFile({ bytes, name: 'p.bin' });
    return { bytes, x: parseWav(enc.wav).samples };
  };

  it('decodes the strongest channel of an opposite-polarity stereo WAV and says why', async () => {
    const { bytes, x } = await clean();
    const wav = buildMultiWav([x, x.map((s) => -s)], 48000, 'pcm16');
    const p = parseWav(wav);
    expect(p.info.decodedChannel).toBe(0);
    expect(p.info.warnings.join(' ')).toMatch(/cancel/i);
    expect(p.info.warnings.join(' ')).toContain('channel 1 of 2');
    for (let i = 0; i < x.length; i += 97) expect(Math.abs(p.samples[i]! - x[i]!)).toBeLessThan(1 / 16000);
    const r = await decodeRecording(wav);
    expect(r.status).toBe('recovered');
    expect(toHex(r.file!.bytes)).toBe(toHex(bytes));
  });

  it('keeps the plain average for identical, silent-partner and many-channel recordings', async () => {
    const { x } = await clean();
    const zeros = new Float32Array(x.length);
    for (const chans of [[x, x], [x, zeros], [zeros, x], [x, zeros, zeros, zeros, zeros, zeros, zeros, zeros]]) {
      const p = parseWav(buildMultiWav(chans, 48000, 'pcm16'));
      expect(p.info.decodedChannel).toBeUndefined();
      expect(p.info.warnings).toEqual([]);
    }
    expect(parseWav(buildMultiWav([zeros, zeros], 48000, 'pcm16')).info.decodedChannel).toBeUndefined();
  });

  it('still reports a quiet anti-correlated recording as silent, with the warning', async () => {
    const { x } = await clean();
    const quiet = x.map((s) => s * 1e-3);
    const r = await decodeRecording(buildMultiWav([quiet, quiet.map((s) => -s)], 48000, 'float32'));
    expect(r.error).toMatchObject({ code: 'NO_SIGNAL', detail: 'The recording is silent.' });
    expect(r.warnings.join(' ')).toMatch(/cancel/i);
  });

  it('switches only when the mix is far below the strongest channel (right = g x left)', () => {
    const noise = Float32Array.from({ length: 4000 }, (_, i) => 0.5 * Math.sin(i * 0.37) * Math.cos(i * 0.011));
    fc.assert(
      fc.property(fc.double({ min: -1, max: 1, noNaN: true }), (g) => {
        fc.pre(Math.abs(g + 0.5) > 0.05);
        const p = parseWav(buildMultiWav([noise, noise.map((s) => s * g)], 48000, 'float32'));
        expect(p.info.decodedChannel).toBe(g < -0.5 ? 0 : undefined);
      }),
      { numRuns: 150, seed: 21 },
    );
  });
});

describe('unfinalized header sizes (Bug 4)', () => {
  const recording = async () => {
    const bytes = seededBytes(400, 13);
    return { bytes, wav: (await encodeFile({ bytes, name: 'h.bin' })).wav };
  };

  it('reads the rest of the file when the data size field is 0', async () => {
    const { bytes, wav } = await recording();
    const broken = wav.slice();
    new DataView(broken.buffer).setUint32(40, 0, true);
    const p = parseWav(broken);
    expect(p.info.frames).toBe((wav.length - 44) / 2);
    expect(p.info.warnings.join(' ')).toMatch(/data chunk size field is 0/);
    const r = await decodeRecording(broken);
    expect(r.status).toBe('recovered');
    expect(toHex(r.file!.bytes)).toBe(toHex(bytes));
  });

  it('treats data size 0 as empty when a real chunk follows', async () => {
    const { wav } = await recording();
    const head = wav.slice(0, 44);
    new DataView(head.buffer).setUint32(40, 0, true);
    const list = new Uint8Array(12);
    list.set([0x4c, 0x49, 0x53, 0x54, 4, 0, 0, 0, 0x61, 0x62, 0x63, 0x64]); // "LIST", 4, "abcd"
    const wav2 = new Uint8Array(56);
    wav2.set(head);
    wav2.set(list, 44);
    new DataView(wav2.buffer).setUint32(4, 48, true);
    const r = await decodeRecording(wav2);
    expect(r.wav?.frames).toBe(0);
    expect(r.error).toMatchObject({ code: 'NO_SIGNAL', detail: 'The WAV contains no audio samples.' });
  });

  it.each([0, 4, 4 + 8 + 16])('scans to the end of the file when the RIFF size is %i', async (riffSize) => {
    const { bytes, wav } = await recording();
    const broken = wav.slice();
    new DataView(broken.buffer).setUint32(4, riffSize, true);
    const p = parseWav(broken);
    expect(p.info.chunks).toEqual(['fmt ', 'data']);
    expect(p.info.warnings.join(' ')).toContain(`RIFF size field (${riffSize} bytes) is smaller than the file`);
    const r = await decodeRecording(broken);
    expect(r.status).toBe('recovered');
    expect(toHex(r.file!.bytes)).toBe(toHex(bytes));
  });

  it('keeps today’s result when the declared sizes are right', async () => {
    const { wav } = await recording();
    expect(parseWav(wav).info.warnings).toEqual([]);
  });

  it('Property 4 (header sizes): any RIFF/data size field gives a value or a TapeShiftError, never more samples than bytes', () => {
    const base = writeWav16(new Float32Array(300).map((_, i) => 0.3 * Math.sin(i)), 48000);
    fc.assert(
      fc.property(fc.nat(), fc.oneof(fc.constant(0), fc.nat()), fc.uint8Array({ maxLength: 40 }), (riff, data, tail) => {
        const b = new Uint8Array(base.length + tail.length);
        b.set(base);
        b.set(tail, base.length);
        const v = new DataView(b.buffer);
        v.setUint32(4, riff >>> 0, true);
        v.setUint32(40, data >>> 0, true);
        try {
          const p = parseWav(b);
          expect(p.info.frames * 2).toBeLessThanOrEqual(b.length - 44);
        } catch (e) {
          expect(e).toBeInstanceOf(TapeShiftError);
        }
      }),
      { numRuns: 400, seed: 8 },
    );
  });
});
