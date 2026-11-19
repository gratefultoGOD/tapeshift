import { describe, expect, it } from 'vitest';
import { decodeRecording, encodeFile, parseWav, toHex, sha256, writeWav16 } from './index';
import { seededBytes } from './prng';
import { MAX_FILE_BYTES } from './profiles';

const text = (s: string) => new TextEncoder().encode(s);

async function roundTrip(bytes: Uint8Array, name: string, profile: 'reliable' | 'fast' = 'reliable', mime?: string) {
  const enc = await encodeFile({ bytes, name, ...(mime ? { mime } : {}) }, { profile });
  // Copy the WAV bytes so nothing but the standalone file reaches the decoder.
  const wavCopy = new Uint8Array(enc.wav);
  const report = await decodeRecording(wavCopy);
  return { enc, report };
}

describe('Milestone A: clean round trip (WAV only -> identical bytes)', () => {
  const cases: Array<[string, Uint8Array, string]> = [
    ['empty file', new Uint8Array(0), 'empty.txt'],
    ['small text', text('Hello from 1976. This file travelled as sound.\n'), 'hello.txt'],
    ['random binary 3 KiB', seededBytes(3 * 1024, 7), 'random.bin'],
    ['null bytes', new Uint8Array(700), 'zeros.bin'],
    ['all byte values', Uint8Array.from({ length: 256 }, (_, i) => i), 'bytes.bin'],
    ['Unicode filename', text('naïve café — データ'), 'Ünïcødé ファイル 📼.txt'],
  ];

  it.each(cases)('%s', async (_label, bytes, name) => {
    const { enc, report } = await roundTrip(bytes, name);
    expect(report.status).toBe('recovered');
    expect(report.file).toBeDefined();
    const file = report.file!;
    expect(toHex(file.bytes)).toBe(toHex(bytes));
    expect(toHex(await sha256(file.bytes))).toBe(toHex(await sha256(bytes)));
    expect(toHex(file.sha256Actual)).toBe(toHex(file.sha256Expected));
    expect(file.name).toBe(enc.name);
    expect(report.totals.framesLost).toBe(0);
    expect(report.totals.rawBitErrors).toBe(0);
    expect(report.profile).toBe('reliable');
  });

  it('round-trips with the fast profile and auto-detects it', async () => {
    const bytes = seededBytes(2000, 99);
    const { report } = await roundTrip(bytes, 'fast.bin', 'fast');
    expect(report.status).toBe('recovered');
    expect(report.profile).toBe('fast');
    expect(toHex(report.file!.bytes)).toBe(toHex(bytes));
  });

  it('round-trips the maximum supported size (16 KiB incompressible)', async () => {
    const bytes = seededBytes(MAX_FILE_BYTES, 1234);
    const { enc, report } = await roundTrip(bytes, 'max.bin', 'fast');
    expect(report.status).toBe('recovered');
    expect(toHex(report.file!.bytes)).toBe(toHex(bytes));
    expect(enc.stats.dataFrames + enc.stats.parityFrames).toBeLessThanOrEqual(255);
  });

  it('rejects files beyond the cap with FILE_TOO_LARGE', async () => {
    await expect(encodeFile({ bytes: new Uint8Array(MAX_FILE_BYTES + 1), name: 'big.bin' })).rejects.toMatchObject({
      code: 'FILE_TOO_LARGE',
    });
  });

  it('keeps the MIME type and compresses text', async () => {
    const bytes = text('TapeShift '.repeat(200));
    const { enc, report } = await roundTrip(bytes, 'notes.txt', 'reliable', 'text/plain');
    expect(enc.stats.compressed).toBe(true);
    expect(report.file!.mime).toBe('text/plain');
    expect(report.file!.compressed).toBe(true);
    expect(toHex(report.file!.bytes)).toBe(toHex(bytes));
  });

  it('is deterministic without a password', async () => {
    const bytes = seededBytes(900, 5);
    const a = await encodeFile({ bytes, name: 'a.bin' });
    const b = await encodeFile({ bytes, name: 'a.bin' });
    expect(toHex(await sha256(a.wav))).toBe(toHex(await sha256(b.wav)));
  });
});

describe('the WAV carries data only as audio', () => {
  it('contains exactly fmt and data chunks', async () => {
    const enc = await encodeFile({ bytes: text('secret-ish words'), name: 'x.txt' });
    const parsed = parseWav(enc.wav);
    expect(parsed.info.chunks).toEqual(['fmt ', 'data']);
    expect(parsed.info.sampleRate).toBe(48000);
    expect(parsed.info.channels).toBe(1);
    expect(parsed.info.bitsPerSample).toBe(16);
  });

  it('decodes after re-quantising the samples through a different writer (no hidden bytes survive)', async () => {
    const bytes = seededBytes(1500, 31);
    const enc = await encodeFile({ bytes, name: 'r.bin' });
    const parsed = parseWav(enc.wav);
    // Lose the least significant bits of every sample and write a brand-new WAV.
    const coarse = parsed.samples.map((s) => Math.round(s * 2048) / 2048);
    const report = await decodeRecording(writeWav16(coarse, 48000));
    expect(report.status).toBe('recovered');
    expect(toHex(report.file!.bytes)).toBe(toHex(bytes));
  });

  it('fails honestly when the audio is replaced by silence of the same length', async () => {
    const enc = await encodeFile({ bytes: text('gone'), name: 'g.txt' });
    const silent = writeWav16(new Float32Array(parseWav(enc.wav).samples.length), 48000);
    const report = await decodeRecording(silent);
    expect(report.status).toBe('failed');
    expect(report.error?.code).toBe('NO_SIGNAL');
    expect(report.file).toBeUndefined();
  });
});

describe('malformed and foreign input', () => {
  it('rejects non-WAV bytes', async () => {
    const r = await decodeRecording(text('this is not audio at all'));
    expect(r.status).toBe('failed');
    expect(r.error?.code).toBe('WAV_INVALID');
  });

  it('rejects a truncated header', async () => {
    const enc = await encodeFile({ bytes: text('hi'), name: 'hi.txt' });
    const r = await decodeRecording(enc.wav.slice(0, 30));
    expect(r.status).toBe('failed');
    expect(r.error?.code).toBe('WAV_INVALID');
  });

  it('reports a truncated recording without fabricating data', async () => {
    const bytes = seededBytes(4000, 77);
    const enc = await encodeFile({ bytes, name: 't.bin' });
    const r = await decodeRecording(enc.wav.slice(0, Math.floor(enc.wav.length * 0.45)));
    expect(r.warnings.some((w) => w.includes('truncated'))).toBe(true);
    expect(r.status).toBe('failed');
    expect(r.error?.code).toBe('INSUFFICIENT_FRAMES');
    expect(r.file).toBeUndefined();
    expect(r.totals.dataRecoveredPercent).toBeGreaterThan(0);
    expect(r.totals.dataRecoveredPercent).toBeLessThan(100);
  });

  it('finds no frames in an ordinary tone that is not TapeShift data', async () => {
    const fs = 48000;
    const tone = new Float32Array(fs * 2).map((_, n) => 0.5 * Math.sin((2 * Math.PI * 1800 * n) / fs));
    const r = await decodeRecording(writeWav16(tone, fs));
    expect(r.status).toBe('failed');
    expect(['NO_FRAMES', 'NO_SIGNAL']).toContain(r.error?.code);
  });

  it('rejects unsupported formats (A-law) with WAV_UNSUPPORTED', async () => {
    const enc = await encodeFile({ bytes: text('x'), name: 'x.txt' });
    const alaw = enc.wav.slice();
    new DataView(alaw.buffer).setUint16(20, 6, true);
    const r = await decodeRecording(alaw);
    expect(r.error?.code).toBe('WAV_UNSUPPORTED');
  });
});
