/**
 * Test-only. The decode corpus behind the golden preservation baseline (`decode-baseline.json`), plus a small
 * multi-format WAV writer for tests. Every input is deterministic (no passwords: encryption uses fresh random salts),
 * and nothing here uses Node APIs, so the module type-checks under both tsconfigs.
 */
import { decodeRecording, encodeFile, parseWav, toHex, writeWav16, type DecodeReport, type ProfileId } from '../index';
import { applyImpairments, resampleTo } from '../impairments';
import { PRESETS } from '../presets';
import { seededBytes } from '../prng';

export type WavKind = 'pcm8' | 'pcm16' | 'float32';

/** Independent writer for formats the encoder never produces (stereo, float, 8-bit, extra chunks). */
export function buildWav(
  channels: readonly Float32Array[],
  rate: number,
  kind: WavKind,
  opts: { extensible?: boolean; extraChunks?: Array<[string, Uint8Array]> } = {},
): Uint8Array {
  const n = channels[0]?.length ?? 0;
  const ch = channels.length;
  const bps = kind === 'pcm8' ? 1 : kind === 'pcm16' ? 2 : 4;
  const block = bps * ch;
  const fmtLen = opts.extensible ? 40 : 16;
  const extras = opts.extraChunks ?? [];
  const extraLen = extras.reduce((a, [, b]) => a + 8 + b.length + (b.length & 1), 0);
  const dataLen = n * block;
  const total = 12 + extraLen + 8 + fmtLen + 8 + dataLen;
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  const ascii = (o: number, s: string) => {
    for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i);
  };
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
  const format = kind === 'float32' ? 3 : 1;
  ascii(o, 'fmt ');
  v.setUint32(o + 4, fmtLen, true);
  v.setUint16(o + 8, opts.extensible ? 0xfffe : format, true);
  v.setUint16(o + 10, ch, true);
  v.setUint32(o + 12, rate, true);
  v.setUint32(o + 16, rate * block, true);
  v.setUint16(o + 20, block, true);
  v.setUint16(o + 22, bps * 8, true);
  if (opts.extensible) {
    v.setUint16(o + 24, 22, true);
    v.setUint16(o + 26, bps * 8, true);
    v.setUint32(o + 28, 0, true);
    v.setUint16(o + 32, format, true); // SubFormat GUID starts with the format tag
  }
  o += 8 + fmtLen;
  ascii(o, 'data');
  v.setUint32(o + 4, dataLen, true);
  o += 8;
  for (let i = 0; i < n; i++) {
    for (let c = 0; c < ch; c++) {
      const s = Math.max(-1, Math.min(1, channels[c]![i]!));
      const p = o + i * block + c * bps;
      if (kind === 'float32') v.setFloat32(p, s, true);
      else if (kind === 'pcm8') out[p] = Math.round(s * 127) + 128;
      else v.setInt16(p, Math.round(s * 32767), true);
    }
  }
  return out;
}

export interface CorpusEntry {
  id: string;
  wav: Uint8Array;
}

const PROFILES: ProfileId[] = ['reliable', 'fast'];

/** `fieldNotes` = bytes of public/samples/field-notes.txt (passed in so this module needs no file system). */
export async function buildCorpus(fieldNotes: Uint8Array): Promise<CorpusEntry[]> {
  const out: CorpusEntry[] = [];
  const add = (id: string, wav: Uint8Array) => out.push({ id, wav });
  const fs = 48000;
  const payload = seededBytes(2048, 2026);

  for (const p of PROFILES) {
    const text = await encodeFile({ bytes: new TextEncoder().encode('Hello from 1976. This file travelled as sound.\n'), name: 'hello.txt' }, { profile: p });
    add(`clean-${p}-text`, text.wav);
    const base = await encodeFile({ bytes: payload, name: 'payload.bin' }, { profile: p });
    add(`clean-${p}-random2048`, base.wav);
    const samples = parseWav(base.wav).samples;
    for (const preset of PRESETS) {
      for (const seed of [1, 2, 3]) {
        add(`preset-${p}-${preset.id}-s${seed}`, writeWav16(applyImpairments(samples, fs, { ...preset.settings, seed }).samples, fs));
      }
    }
    add(`stereo-identical-${p}`, buildWav([samples, samples], fs, 'pcm16'));
    const at44 = resampleTo(samples, fs, 44100);
    add(`float44-stereo-list-${p}`, buildWav([at44, at44], 44100, 'float32', { extensible: true, extraChunks: [['LIST', new Uint8Array(33)]] }));
    // At least one symbol of audio after the last codeword: outside the Bug 10 condition.
    const last = base.frames[base.frames.length - 1]!;
    const sps = fs / (p === 'fast' ? 2400 : 1200);
    add(`cut-after-last-plus-2sym-${p}`, writeWav16(samples.slice(0, last.endSample + Math.round(2 * sps)), fs));
  }

  const small = await encodeFile({ bytes: seededBytes(600, 4), name: 'lofi.bin' });
  add('lofi-8bit-22050', buildWav([resampleTo(parseWav(small.wav).samples, fs, 22050)], 22050, 'pcm8'));

  const sample = await encodeFile({ bytes: fieldNotes, name: 'field-notes.txt', mime: 'text/plain' }, { profile: 'reliable' });
  add('sample-clean', sample.wav);
  const worn = PRESETS.find((x) => x.id === 'worn-tape')!;
  add('sample-worn', writeWav16(applyImpairments(parseWav(sample.wav).samples, fs, { ...worn.settings, seed: 7 }).samples, fs));

  const big = await encodeFile({ bytes: payload, name: 'payload.bin' }, { profile: 'reliable' });
  const bigSamples = parseWav(big.wav).samples;
  const padded = new Float32Array(bigSamples.length + fs * 7);
  padded.set(bigSamples.map((s) => -s * 2), fs * 4);
  add('padded-inverted-clipped', writeWav16(padded, fs));

  const four = await encodeFile({ bytes: seededBytes(4000, 77), name: 't.bin' });
  add('truncated-45pct', four.wav.slice(0, Math.floor(four.wav.length * 0.45)));
  // Leader and trailer trimmed: decodes without a measured speed (a Bug 5 input, compared with that rule).
  add('leaderless', writeWav16(bigSamples.slice(Math.round(1.3 * fs), big.frames[big.frames.length - 1]!.endSample + 4800), fs));
  add('tone-1800hz', writeWav16(new Float32Array(fs * 2).map((_, n) => 0.5 * Math.sin((2 * Math.PI * 1800 * n) / fs)), fs));
  add('silence-same-length', writeWav16(new Float32Array(bigSamples.length), fs));
  add('not-a-wav', new TextEncoder().encode('this is not audio at all'));
  return out;
}

const round = (x: number | undefined, digits: number) => (x === undefined ? null : Number.isFinite(x) ? Number(x.toFixed(digits)) : String(x));

/** Everything a user or test can observe in a report, except timings (and fields added after the baseline). */
export function summarize(r: DecodeReport) {
  return {
    status: r.status,
    error: r.error ? { code: r.error.code, message: r.error.message, detail: r.error.detail ?? null } : null,
    warnings: r.warnings,
    profile: r.profile ?? null,
    speedRatio: round(r.speedRatio, 9),
    leaderHz: round(r.leaderHz, 6),
    peakDbfs: round(r.peakDbfs, 6),
    snrDbEstimate: round(r.snrDbEstimate, 6),
    dataFrames: r.dataFrames ?? null,
    parityFrames: r.parityFrames ?? null,
    containerLength: r.containerLength ?? null,
    streamCount: r.streamCount,
    symbolPeriod: round(r.symbolPeriod, 9),
    totals: r.totals,
    frames: r.frames.map((f) =>
      [
        f.index,
        f.kind,
        f.status,
        f.startSample ?? '',
        f.endSample ?? '',
        f.syncErrors ?? '',
        f.correctedBytes ?? '',
        f.erasures ?? '',
        f.rawBitErrors ?? '',
        f.snrDb === undefined ? '' : f.snrDb.toFixed(6),
        f.viaPrediction ? 'P' : '',
      ].join(':'),
    ),
    file: r.file ? { name: r.file.name, mime: r.file.mime, size: r.file.bytes.length, sha256: toHex(r.file.sha256Actual) } : null,
    preview: r.preview ? { startSample: r.preview.startSample, symbols: r.preview.symbols.length, syncStart: r.preview.syncStart } : null,
  };
}

export type DecodeSummary = ReturnType<typeof summarize>;

export async function decodeCorpus(entries: CorpusEntry[]): Promise<Record<string, DecodeSummary>> {
  const result: Record<string, DecodeSummary> = {};
  for (const e of entries) result[e.id] = summarize(await decodeRecording(e.wav));
  return result;
}
