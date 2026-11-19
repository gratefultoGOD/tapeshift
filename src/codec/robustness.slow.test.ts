/**
 * Seeded impairment suite (slow project). Asserts the outcome of every Signal Lab preset and the
 * core honesty invariant: a "recovered" status always means byte-identical output.
 */
import { describe, expect, it } from 'vitest';
import { decodeRecording, encodeFile, parseWav, toHex, writeWav16, type ProfileId } from './index';
import { applyImpairments } from './impairments';
import { PRESETS } from './presets';
import { seededBytes } from './prng';

const PAYLOAD = seededBytes(2048, 2026);
const SEEDS = [1, 2, 3];
const profiles: ProfileId[] = ['reliable', 'fast'];

const clean = new Map<ProfileId, Float32Array>();
async function cleanSamples(profile: ProfileId): Promise<Float32Array> {
  if (!clean.has(profile)) {
    const enc = await encodeFile({ bytes: PAYLOAD, name: 'payload.bin' }, { profile });
    clean.set(profile, parseWav(enc.wav).samples);
  }
  return clean.get(profile)!;
}

async function run(profile: ProfileId, settings: Parameters<typeof applyImpairments>[2]) {
  const imp = applyImpairments(await cleanSamples(profile), 48000, settings);
  const report = await decodeRecording(writeWav16(imp.samples, 48000));
  if (report.status === 'recovered') {
    // Honesty invariant: recovered means identical bytes, always.
    expect(toHex(report.file!.bytes)).toBe(toHex(PAYLOAD));
  } else {
    expect(report.file).toBeUndefined();
  }
  return report;
}

describe.each(profiles)('presets (%s profile)', (profile) => {
  for (const preset of PRESETS) {
    it(`${preset.id} -> ${preset.expected[profile]} for seeds ${SEEDS.join(',')}`, async () => {
      for (const seed of SEEDS) {
        const r = await run(profile, { ...preset.settings, seed });
        expect(r.status, `${preset.id} seed ${seed}: ${r.error?.code ?? ''}`).toBe(preset.expected[profile]);
      }
    });
  }
});

describe('specific recovery mechanisms', () => {
  it('rebuilds frames lost to a dropout from parity and reports them as rebuilt', async () => {
    const r = await run('reliable', { seed: 3, dropouts: { count: 2, lengthMs: 400 } });
    expect(r.status).toBe('recovered');
    expect(r.totals.framesRebuilt + r.frames.filter((f) => f.kind === 'parity' && f.status === 'lost').length).toBeGreaterThan(0);
  });

  it('corrects bit errors with Reed-Solomon under heavy noise and reports them', async () => {
    const r = await run('fast', { seed: 1, noiseSnrDb: 0 });
    expect(r.status).toBe('recovered');
    expect(r.totals.rawBitErrors).toBeGreaterThan(0);
    expect(r.totals.framesCorrected).toBeGreaterThan(0);
  });

  it('measures playback speed from the leader tone', async () => {
    const r = await run('reliable', { seed: 1, speed: 0.95 });
    expect(r.status).toBe('recovered');
    expect(r.speedRatio).toBeCloseTo(0.95, 3);
  });

  it.each(profiles)('recovers across the claimed +-10%% speed range (%s)', async (profile) => {
    for (const speed of [0.9, 1.1]) {
      const r = await run(profile, { seed: 1, speed });
      expect(r.status, `speed ${speed}`).toBe('recovered');
    }
    // and fails honestly just beyond it
    expect((await run(profile, { seed: 1, speed: 1.13 })).status).toBe('failed');
  });

  it('reports an SNR estimate within 1.5 dB of the simulated SNR', async () => {
    for (const snr of [3, 10, 20]) {
      const r = await run('reliable', { seed: 2, noiseSnrDb: snr });
      expect(Math.abs((r.snrDbEstimate ?? 99) - snr)).toBeLessThan(1.5);
    }
  });

  it('survives long silence padding, polarity inversion and clipping', async () => {
    const base = await cleanSamples('reliable');
    const padded = new Float32Array(base.length + 48000 * 7);
    padded.set(base.map((s) => -s * 2), 48000 * 4); // inverted, +6 dB => clipped by the WAV writer
    const r = await decodeRecording(writeWav16(padded, 48000));
    expect(r.status).toBe('recovered');
    expect(toHex(r.file!.bytes)).toBe(toHex(PAYLOAD));
  });

  it('never reports recovery across a noise sweep unless bytes match (honesty invariant)', async () => {
    let recovered = 0;
    let failed = 0;
    for (const profile of profiles) {
      for (let snr = 6; snr >= -8; snr -= 2) {
        const r = await run(profile, { seed: 10 + snr, noiseSnrDb: snr });
        if (r.status === 'recovered') recovered++;
        else failed++;
      }
    }
    expect(recovered).toBeGreaterThan(0);
    expect(failed).toBeGreaterThan(0);
  });
});
