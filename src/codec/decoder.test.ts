import { describe, expect, it } from 'vitest';
import { KDF_ARGON2ID } from './crypto';
import { decodeRecording, decodeRecordingWithAudio, encodeFile, parseWav, toHex, writeWav16, type DecodeStage, type ProfileId } from './index';
import { seededBytes } from './prng';

const CHEAP = { id: KDF_ARGON2ID, memoryKiB: 8192, iterations: 1, parallelism: 1 };
const PAYLOAD = seededBytes(300, 21);
const cache = new Map<ProfileId, Awaited<ReturnType<typeof encodeFile>>>();
async function encoded(profile: ProfileId = 'reliable') {
  if (!cache.has(profile)) cache.set(profile, await encodeFile({ bytes: PAYLOAD, name: 'd.bin' }, { profile }));
  return cache.get(profile)!;
}

async function decodeTracked(wav: Uint8Array, options: Parameters<typeof decodeRecording>[1] = {}) {
  const stages: DecodeStage[] = [];
  const report = await decodeRecording(wav, { ...options, onProgress: (s) => stages.push(s) });
  return { report, stages };
}

describe('decode report: where decoding stopped (Bug 2)', () => {
  it.each([
    ['recovered', async () => (await encoded()).wav, 'complete', 'recovered', undefined],
    ['not a WAV', async () => new TextEncoder().encode('not audio'), 'parse', 'failed', 'WAV_INVALID'],
    ['silence', async () => writeWav16(new Float32Array(48000), 48000), 'demodulate', 'failed', 'NO_SIGNAL'],
    ['zero samples', async () => writeWav16(new Float32Array(0), 48000), 'demodulate', 'failed', 'NO_SIGNAL'],
    [
      'a plain tone',
      async () => writeWav16(new Float32Array(96000).map((_, n) => 0.5 * Math.sin((2 * Math.PI * 1800 * n) / 48000)), 48000),
      'demodulate',
      'failed',
      'NO_FRAMES',
    ],
    [
      'too many frames cut off',
      async () => {
        const enc = await encoded();
        return writeWav16(parseWav(enc.wav).samples.slice(0, enc.frames[2]!.startSample), 48000);
      },
      'frames',
      'failed',
      'INSUFFICIENT_FRAMES',
    ],
    [
      'password protected',
      async () => (await encodeFile({ bytes: PAYLOAD, name: 'p.bin' }, { password: 'pw', kdf: CHEAP })).wav,
      'container',
      'needs-password',
      'PASSWORD_REQUIRED',
    ],
  ] as const)('%s -> stoppedAt %s', async (_label, make, stoppedAt, status, code) => {
    const wav = await make();
    const { report, stages } = await decodeTracked(wav);
    expect(report.status).toBe(status);
    expect(report.error?.code).toBe(code);
    expect(report.stoppedAt).toBe(stoppedAt);
    // The stop point is always the last stage reported, or 'complete' right after 'container'.
    expect(stages.at(-1)).toBe(stoppedAt === 'complete' ? 'container' : stoppedAt);
    expect((await decodeRecording(wav)).stoppedAt).toBe(stoppedAt);
  });
});

describe('zero-sample WAV (Bug 1)', () => {
  it('says the WAV has no samples instead of calling it silent, and measures no peak', async () => {
    const r = await decodeRecording(writeWav16(new Float32Array(0), 48000));
    expect(r.error).toMatchObject({ code: 'NO_SIGNAL', detail: 'The WAV contains no audio samples.' });
    expect(r.peakDbfs).toBeUndefined();
    expect(r.file).toBeUndefined();
  });

  it('keeps the silence detail when samples exist', async () => {
    const r = await decodeRecording(writeWav16(new Float32Array(4800), 48000));
    expect(r.error?.detail).toBe('The recording is silent.');
    expect(r.peakDbfs).toBe(-Infinity);
  });
});

describe('profile option (Bug 7)', () => {
  it.each(['turbo', 'toString', '__proto__', 'constructor', 'hasOwnProperty', '', 'Reliable'])(
    'rejects %j with INVALID_INPUT before reading the WAV',
    async (id) => {
      const r = await decodeRecording((await encoded()).wav, { profile: id as ProfileId });
      expect(r.status).toBe('failed');
      expect(r.error?.code).toBe('INVALID_INPUT');
      expect(r.error?.detail).toContain(JSON.stringify(id));
      expect(r.error?.detail).toContain('reliable, fast');
      expect(r.stoppedAt).toBe('parse');
      expect(r.wav).toBeUndefined();
    },
  );

  it('treats null like no profile and restricts the search to a valid profile', async () => {
    const fast = (await encoded('fast')).wav;
    expect((await decodeRecording(fast, { profile: null as unknown as ProfileId })).profile).toBe('fast');
    expect((await decodeRecording(fast, { profile: 'fast' })).status).toBe('recovered');
    expect((await decodeRecording(fast, { profile: 'reliable' })).status).toBe('failed');
  });
});

describe('speed is reported only when measured (Bug 5)', () => {
  it('reports the leader measurement for a normal recording', async () => {
    const r = await decodeRecording((await encoded()).wav);
    expect(r.speedRatio).toBe(1);
    expect(r.leaderHz).toBeCloseTo(2400, 0);
  });

  it('leaves speed unset when the leader was trimmed, and still recovers', async () => {
    const enc = await encoded();
    const x = parseWav(enc.wav).samples;
    const r = await decodeRecording(writeWav16(x.slice(Math.round(1.3 * 48000), enc.frames.at(-1)!.endSample + 4800), 48000));
    expect(r.status).toBe('recovered');
    expect(r.speedRatio).toBeUndefined();
    expect(r.leaderHz).toBeUndefined();
  });
});

describe('final symbol at the very end of the audio (Bug 10)', () => {
  it.each([
    ['reliable', [0, 1, 2, 3]],
    ['fast', [0, 1, 2]],
  ] as const)('decodes the last frame of a %s recording cut right after it', async (profile, cuts) => {
    const enc = await encoded(profile);
    const x = parseWav(enc.wav).samples;
    const E = enc.frames.at(-1)!.endSample;
    for (const c of cuts) {
      const r = await decodeRecording(writeWav16(x.slice(0, E + c), 48000));
      expect(r.status, `cut E+${c}`).toBe('recovered');
      expect(r.frames.at(-1), `cut E+${c}`).toMatchObject({ status: 'clean', rawBitErrors: 0 });
      expect(r.totals.framesLost, `cut E+${c}`).toBe(0);
    }
  });
});

describe('report consistency', () => {
  it('rebuilds a destroyed data frame from parity and keeps the totals consistent', async () => {
    const enc = await encoded();
    const x = parseWav(enc.wav).samples.slice();
    const f = enc.frames[1]!;
    x.fill(0, f.payloadStartSample, f.endSample);
    const r = await decodeRecording(writeWav16(x, 48000));
    expect(r.status).toBe('recovered');
    expect(toHex(r.file!.bytes)).toBe(toHex(PAYLOAD));
    expect(r.frames[1]).toMatchObject({ index: 1, kind: 'data', status: 'rebuilt' });
    const t = r.totals;
    expect(t.framesDecoded + t.framesRebuilt + t.framesLost).toBe(r.dataFrames! + r.parityFrames!);
    expect(t.dataRecoveredPercent).toBe(100);
    expect(t.bitsChecked).toBe(t.framesDecoded * 182 * 8);
  });
});

describe('decodeRecordingWithAudio (I3)', () => {
  it('returns the same report as decodeRecording plus the samples it decoded', async () => {
    const wav = (await encoded()).wav;
    const { report, audio } = await decodeRecordingWithAudio(wav);
    const plain = await decodeRecording(wav);
    const strip = (r: typeof plain) => ({ ...r, timings: null });
    expect(strip(report)).toEqual(strip(plain));
    expect(audio!.sampleRate).toBe(48000);
    expect(audio!.samples).toEqual(parseWav(wav).samples);
  });

  it('returns no audio when the WAV cannot be parsed or the profile is unknown', async () => {
    expect((await decodeRecordingWithAudio(new Uint8Array(10))).audio).toBeNull();
    expect((await decodeRecordingWithAudio((await encoded()).wav, { profile: 'x' as ProfileId })).audio).toBeNull();
  });
});
