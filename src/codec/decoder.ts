/**
 * decodeRecording(): WAV bytes -> report (+ verified file). Uses nothing but the PCM samples.
 */
import { openContainer, type RecoveredFile } from './container';
import { ERROR_MESSAGES, isTapeShiftError, TapeShiftError, type TapeShiftErrorCode } from './errors';
import { decodeCodeword, encodeCodeword, reassemble, type DecodedCodeword } from './frames';
import {
  computeDiscriminator,
  estimateLeader,
  highPass,
  recoverSymbols,
  type Discriminator,
  type SymbolStream,
} from './demodulator';
import {
  CODEWORD_BYTES,
  FRAME_BITS,
  isProfileId,
  PREAMBLE_BITS,
  PROFILE_LIST,
  profileById,
  SYNC_MAX_ERRORS,
  SYNC_WORD,
  unknownProfileMessage,
  type Profile,
  type ProfileId,
} from './profiles';
import { parseWav, type WavInfo } from './wav';

export type DecodeStatus = 'recovered' | 'needs-password' | 'auth-failed' | 'failed';
export type FrameStatus = 'clean' | 'corrected' | 'rebuilt' | 'lost';
export type DecodeStage = 'parse' | 'demodulate' | 'frames' | 'container';
/** Where decoding stopped: the last stage entered, or 'complete' when the file was verified. */
export type DecodeStopPoint = DecodeStage | 'complete';

export interface FrameReport {
  index: number;
  kind: 'data' | 'parity';
  status: FrameStatus;
  startSample?: number;
  endSample?: number;
  syncErrors?: number;
  correctedBytes?: number;
  erasures?: number;
  rawBitErrors?: number;
  /** Estimated per-sample SNR in dB (estimate). */
  snrDb?: number;
  /** Found at the position predicted from neighbouring frames because its sync word was damaged. */
  viaPrediction?: boolean;
}

export interface DecodeTotals {
  framesDecoded: number;
  framesCorrected: number;
  framesRebuilt: number;
  framesLost: number;
  correctedBytes: number;
  rawBitErrors: number;
  bitsChecked: number;
  dataFramesAvailable: number;
  dataRecoveredPercent: number;
}

export interface DecodeReport {
  status: DecodeStatus;
  /** The stage in which decoding stopped ('complete' exactly when status is 'recovered'). */
  stoppedAt: DecodeStopPoint;
  error?: { code: TapeShiftErrorCode; message: string; detail?: string };
  warnings: string[];
  wav?: WavInfo;
  profile?: ProfileId;
  /**
   * Playback speed measured from the leader tone (1 = nominal). Absent when no leader was accepted:
   * demodulation then assumes nominal speed, which is not a measurement.
   */
  speedRatio?: number;
  /** Measured leader frequency; present exactly when speedRatio is. */
  leaderHz?: number;
  peakDbfs?: number;
  /** Median of per-frame SNR estimates (estimate). */
  snrDbEstimate?: number;
  dataFrames?: number;
  parityFrames?: number;
  containerLength?: number;
  streamCount: number;
  frames: FrameReport[];
  totals: DecodeTotals;
  file?: RecoveredFile;
  /** Recovered (still encrypted) container, kept only so the UI can retry a password without re-demodulating. */
  container?: Uint8Array;
  symbolPeriod?: number;
  /** Real samples and decided symbols around the first sync word found (for the "see the bits" view). */
  preview?: SymbolPreview;
  timings: { totalMs: number; parseMs: number; demodMs: number; framesMs: number; containerMs: number };
}

export interface SymbolPreview {
  startSample: number;
  samples: Float32Array;
  /** Sampling instants relative to startSample, with decided bit and discriminator value. */
  symbols: Array<{ pos: number; bit: number; soft: number }>;
  /** Index into `symbols` of the first sync-word bit. */
  syncStart: number;
  sampleRate: number;
  period: number;
}

export interface DecodeOptions {
  password?: string;
  /** Restrict to one profile (default: auto-detect). */
  profile?: ProfileId;
  onProgress?: (stage: DecodeStage) => void;
}

interface FoundFrame {
  bitStart: number; // index of the first codeword bit in the symbol stream
  decoded: DecodedCodeword;
  received: Uint8Array;
  syncErrors: number;
  viaPrediction: boolean;
}

interface ProfileAttempt {
  profile: Profile;
  disc: Discriminator;
  stream: SymbolStream;
  speed: number;
  leaderHz?: number;
  found: FoundFrame[];
}

const SYNC_HI = 0x5555; // last 16 preamble bits: 0101...01
/** Speed corrections beyond this are treated as a misdetection (the leader estimator is unambiguous to +-12.5%). */
export const MAX_SPEED_DEVIATION = 0.12;
const popcount32 = (v: number): number => {
  v = v - ((v >>> 1) & 0x55555555);
  v = (v & 0x33333333) + ((v >>> 2) & 0x33333333);
  return (Math.imul((v + (v >>> 4)) & 0x0f0f0f0f, 0x01010101) >>> 24) & 0xff;
};

function emptyTotals(): DecodeTotals {
  return {
    framesDecoded: 0,
    framesCorrected: 0,
    framesRebuilt: 0,
    framesLost: 0,
    correctedBytes: 0,
    rawBitErrors: 0,
    bitsChecked: 0,
    dataFramesAvailable: 0,
    dataRecoveredPercent: 0,
  };
}

function bytesAt(stream: SymbolStream, bitStart: number): { bytes: Uint8Array; reliability: Float32Array } | null {
  if (bitStart < 0 || bitStart + CODEWORD_BYTES * 8 > stream.count) return null;
  const bytes = new Uint8Array(CODEWORD_BYTES);
  const reliability = new Float32Array(CODEWORD_BYTES);
  for (let j = 0; j < CODEWORD_BYTES; j++) {
    let v = 0;
    let rel = 1;
    for (let b = 0; b < 8; b++) {
      const k = bitStart + j * 8 + b;
      v = (v << 1) | stream.bits[k]!;
      const r = Math.abs(stream.soft[k]!);
      if (r < rel) rel = r;
    }
    bytes[j] = v;
    reliability[j] = rel;
  }
  return { bytes, reliability };
}

function tryFrameAt(stream: SymbolStream, bitStart: number): { decoded: DecodedCodeword; received: Uint8Array } | null {
  const got = bytesAt(stream, bitStart);
  if (!got) return null;
  const decoded = decodeCodeword(got.bytes, got.reliability);
  return decoded ? { decoded, received: got.bytes } : null;
}

/** Sync search: last 16 preamble bits + 32-bit sync word, Hamming distance <= SYNC_MAX_ERRORS. */
function findFrames(stream: SymbolStream): FoundFrame[] {
  const found: FoundFrame[] = [];
  let lo = 0;
  let hi = 0;
  let k = 0;
  while (k < stream.count) {
    const b = stream.bits[k]!;
    hi = ((hi << 1) | (lo >>> 31)) & 0xffff;
    lo = ((lo << 1) | b) >>> 0;
    if (k >= 47) {
      const dist = popcount32(lo ^ SYNC_WORD) + popcount32((hi ^ SYNC_HI) & 0xffff);
      if (dist <= SYNC_MAX_ERRORS) {
        const bitStart = k + 1;
        const hit = tryFrameAt(stream, bitStart);
        if (hit) {
          found.push({ bitStart, ...hit, syncErrors: dist, viaPrediction: false });
          // Skip to the end of this codeword; the next sync search restarts cleanly.
          k = bitStart + CODEWORD_BYTES * 8 - 1;
          lo = 0;
          hi = 0;
          const restart = Math.max(0, k - 47);
          for (let j = restart; j <= k && j < stream.count; j++) {
            hi = ((hi << 1) | (lo >>> 31)) & 0xffff;
            lo = ((lo << 1) | stream.bits[j]!) >>> 0;
          }
        }
      }
    }
    k++;
  }
  return found;
}

function attemptProfile(samples: Float32Array, fs: number, profile: Profile): ProfileAttempt {
  const filtered = highPass(samples, fs, 0.15 * profile.spaceHz);
  const nominalPeriod = fs / profile.baud;
  const stride = Math.max(1, Math.floor(Math.round(nominalPeriod) / 20));
  let disc = computeDiscriminator(filtered, fs, profile.spaceHz, profile.markHz, Math.round(nominalPeriod), stride);
  const leader = estimateLeader(filtered, disc);
  let speed = 1;
  let leaderHz: number | undefined;
  if (leader && Math.abs(leader.speed - 1) <= MAX_SPEED_DEVIATION) {
    leaderHz = leader.measuredHz;
    if (Math.abs(leader.speed - 1) > 0.001) {
      speed = leader.speed;
      disc = computeDiscriminator(
        filtered,
        fs,
        profile.spaceHz * speed,
        profile.markHz * speed,
        Math.round(nominalPeriod / speed),
        stride,
      );
    }
  }
  const stream = recoverSymbols(disc, nominalPeriod / speed);
  const found = findFrames(stream);
  return { profile, disc, stream, speed, ...(leaderHz !== undefined ? { leaderHz } : {}), found };
}

/** Order profiles by how strongly their mark tone appears in the loudest early audio. */
function rankProfiles(samples: Float32Array, fs: number): Profile[] {
  const usable = PROFILE_LIST.filter((p) => p.markHz < 0.45 * fs);
  let start = 0;
  while (start < samples.length && Math.abs(samples[start]!) < 0.01) start++;
  const end = Math.min(samples.length, start + Math.round(2 * fs));
  const power = (f: number) => {
    const w = (2 * Math.PI * f) / fs;
    let re = 0;
    let im = 0;
    for (let n = start; n < end; n++) {
      re += samples[n]! * Math.cos(w * n);
      im += samples[n]! * Math.sin(w * n);
    }
    return re * re + im * im;
  };
  return usable
    .map((p) => ({ p, score: power(p.markHz) }))
    .sort((a, b) => b.score - a.score)
    .map((x) => x.p);
}

/**
 * Per-sample SNR estimate. Uses only symbols whose neighbours carry the same bit: with phase-continuous FSK
 * the window then sees a single tone even if timing is slightly off, so the losing-tone energy is noise only.
 * a_win^2 ~ A^2 + 4s^2/W and a_lose^2 ~ 4s^2/W, hence SNR = (A^2/2)/s^2 = 2(win - lose)/(W * lose).
 */
function frameSnrDb(stream: SymbolStream, bitStart: number, window: number): number | undefined {
  let win = 0;
  let lose = 0;
  let n = 0;
  const end = Math.min(stream.count - 1, bitStart + CODEWORD_BYTES * 8);
  for (let k = Math.max(1, bitStart); k < end; k++) {
    const y = Math.abs(stream.soft[k]!);
    if (y === 0 || stream.soft[k - 1] === 0 || stream.soft[k + 1] === 0) continue;
    if (stream.bits[k - 1] !== stream.bits[k] || stream.bits[k + 1] !== stream.bits[k]) continue;
    const a2 = stream.amp[k]! * stream.amp[k]!;
    win += (a2 * (1 + y)) / 2;
    lose += (a2 * (1 - y)) / 2;
    n++;
  }
  if (n < 32 || win <= lose) return undefined;
  win /= n;
  lose /= n;
  if (lose <= 1e-15) return 60;
  const snr = (2 * (win - lose)) / (window * lose);
  return Math.min(60, 10 * Math.log10(snr));
}

function countBitErrors(a: Uint8Array, b: Uint8Array): number {
  let e = 0;
  for (let i = 0; i < a.length; i++) {
    let x = a[i]! ^ b[i]!;
    while (x) {
      e += x & 1;
      x >>>= 1;
    }
  }
  return e;
}

function median(xs: number[]): number | undefined {
  if (xs.length === 0) return undefined;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

function fail(report: DecodeReport, code: TapeShiftErrorCode, detail?: string): DecodeReport {
  report.status = 'failed';
  report.error = { code, message: ERROR_MESSAGES[code], ...(detail ? { detail } : {}) };
  return report;
}

/** The mono samples the decoder actually decoded (after the WAV parser's channel rules). */
export interface DecodedAudio {
  samples: Float32Array;
  sampleRate: number;
}

/** Public contract: WAV bytes (+ options) in, report out. Nothing but the audio is used. */
export async function decodeRecording(wavBytes: Uint8Array, options: DecodeOptions = {}): Promise<DecodeReport> {
  return (await decodeRecordingWithAudio(wavBytes, options)).report;
}

/**
 * Same as decodeRecording(), and also returns the samples it parsed so a caller that draws the audio (the worker)
 * does not parse the WAV a second time. `audio` is null when the WAV could not be parsed. The samples are not modified.
 */
export async function decodeRecordingWithAudio(
  wavBytes: Uint8Array,
  options: DecodeOptions = {},
): Promise<{ report: DecodeReport; audio: DecodedAudio | null }> {
  const t0 = performance.now();
  const report: DecodeReport = {
    status: 'failed',
    stoppedAt: 'parse',
    warnings: [],
    streamCount: 0,
    frames: [],
    totals: emptyTotals(),
    timings: { totalMs: 0, parseMs: 0, demodMs: 0, framesMs: 0, containerMs: 0 },
  };
  let audio: DecodedAudio | null = null;
  const done = (r: DecodeReport) => {
    r.timings.totalMs = performance.now() - t0;
    return { report: r, audio };
  };
  const enter = (stage: DecodeStage) => {
    report.stoppedAt = stage;
    options.onProgress?.(stage);
  };

  enter('parse');
  // Only undefined/null mean auto-detect; '' and prototype keys such as "toString" are unknown ids.
  const requested: unknown = options.profile;
  if (requested !== undefined && requested !== null && !isProfileId(requested)) {
    return done(fail(report, 'INVALID_INPUT', unknownProfileMessage(requested)));
  }
  let parsed;
  try {
    parsed = parseWav(wavBytes);
  } catch (e) {
    if (isTapeShiftError(e)) return done(fail(report, e.code, e.message));
    throw e;
  }
  const { samples, info } = parsed;
  audio = { samples, sampleRate: info.sampleRate };
  report.wav = info;
  report.warnings.push(...info.warnings);
  let peak = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]!));
  if (samples.length > 0) report.peakDbfs = peak > 0 ? 20 * Math.log10(peak) : -Infinity;
  report.timings.parseMs = performance.now() - t0;

  enter('demodulate');
  if (samples.length === 0) return done(fail(report, 'NO_SIGNAL', 'The WAV contains no audio samples.'));
  if (peak < 0.001) return done(fail(report, 'NO_SIGNAL', 'The recording is silent.'));
  const tDemod = performance.now();
  const chosen = profileById(requested);
  const order = chosen ? [chosen] : rankProfiles(samples, info.sampleRate);
  let best: ProfileAttempt | null = null;
  for (const profile of order) {
    const attempt = attemptProfile(samples, info.sampleRate, profile);
    if (!best || attempt.found.length > best.found.length) best = attempt;
    if (attempt.found.length > 0) break;
  }
  report.timings.demodMs = performance.now() - tDemod;
  if (!best || best.found.length === 0) {
    return done(fail(report, best && best.stream.count > 0 ? 'NO_FRAMES' : 'NO_SIGNAL'));
  }

  enter('frames');
  const tFrames = performance.now();
  const { stream, profile, disc } = best;
  report.profile = profile.id;
  if (best.leaderHz !== undefined) {
    report.speedRatio = best.speed;
    report.leaderHz = best.leaderHz;
  }
  report.symbolPeriod = stream.period;

  // Choose the stream id seen most often (a WAV could contain two recordings).
  const byStream = new Map<number, FoundFrame[]>();
  for (const f of best.found) {
    const id = f.decoded.frame.header.streamId;
    byStream.set(id, [...(byStream.get(id) ?? []), f]);
  }
  report.streamCount = byStream.size;
  if (byStream.size > 1) report.warnings.push(`Found frames from ${byStream.size} different recordings; using the most complete one.`);
  const frames = [...byStream.values()].sort((a, b) => b.length - a.length)[0]!;
  const ref = frames[0]!.decoded.frame.header;
  const consistent = frames.filter((f) => {
    const h = f.decoded.frame.header;
    return h.dataFrames === ref.dataFrames && h.parityFrames === ref.parityFrames && h.containerLength === ref.containerLength;
  });
  const D = ref.dataFrames;
  const P = ref.parityFrames;
  const total = D + P;
  report.dataFrames = D;
  report.parityFrames = P;
  report.containerLength = ref.containerLength;

  const byIndex = new Map<number, FoundFrame>();
  for (const f of consistent) if (!byIndex.has(f.decoded.frame.header.index)) byIndex.set(f.decoded.frame.header.index, f);

  // Predicted-position retry for frames whose sync word was damaged.
  // Predictions come from the nearest decoded frame before and after the gap (a dropout between an anchor and the
  // missing frame can slip the symbol count by a few bits), tried at +-6 bits. RS + CRC + header checks make a
  // false accept negligible.
  const anchors = [...byIndex.values()].sort((a, b) => a.bitStart - b.bitStart);
  const OFFSETS = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5, -6, 6];
  for (let idx = 0; idx < total; idx++) {
    if (byIndex.has(idx) || anchors.length === 0) continue;
    const before = anchors.filter((a) => a.decoded.frame.header.index < idx).pop();
    const after = anchors.find((a) => a.decoded.frame.header.index > idx);
    const near = [before, after]
      .filter((a): a is FoundFrame => a !== undefined)
      .sort((a, b) => Math.abs(a.decoded.frame.header.index - idx) - Math.abs(b.decoded.frame.header.index - idx));
    search: for (const anchor of near) {
      const predicted = anchor.bitStart + (idx - anchor.decoded.frame.header.index) * FRAME_BITS;
      for (const off of OFFSETS) {
        const hit = tryFrameAt(stream, predicted + off);
        if (!hit) continue;
        const h = hit.decoded.frame.header;
        if (h.index === idx && h.streamId === ref.streamId && h.dataFrames === D && h.parityFrames === P) {
          byIndex.set(idx, { bitStart: predicted + off, ...hit, syncErrors: -1, viaPrediction: true });
          break search;
        }
      }
    }
  }

  const chunks = new Map<number, Uint8Array>();
  for (const [i, f] of byIndex) chunks.set(i, f.decoded.frame.chunk);
  const assembly = reassemble(chunks, D, P, ref.containerLength);

  const snrs: number[] = [];
  const totals = emptyTotals();
  for (let idx = 0; idx < total; idx++) {
    const kind = idx < D ? 'data' : 'parity';
    const f = byIndex.get(idx);
    if (f) {
      const expected = encodeCodeword(f.decoded.message);
      const rawBitErrors = countBitErrors(expected, f.received);
      const snrDb = frameSnrDb(stream, f.bitStart, disc.window);
      if (snrDb !== undefined) snrs.push(snrDb);
      const preambleStartBit = Math.max(0, f.bitStart - 32 - PREAMBLE_BITS);
      const fr: FrameReport = {
        index: idx,
        kind,
        status: f.decoded.correctedBytes > 0 ? 'corrected' : 'clean',
        startSample: Math.max(0, Math.round(stream.pos[preambleStartBit]! - stream.period)),
        endSample: Math.round(stream.pos[Math.min(stream.count - 1, f.bitStart + CODEWORD_BYTES * 8 - 1)]!),
        correctedBytes: f.decoded.correctedBytes,
        erasures: f.decoded.erasuresUsed,
        rawBitErrors,
        ...(f.syncErrors >= 0 ? { syncErrors: f.syncErrors } : {}),
        ...(snrDb !== undefined ? { snrDb } : {}),
        ...(f.viaPrediction ? { viaPrediction: true } : {}),
      };
      report.frames.push(fr);
      totals.framesDecoded++;
      if (fr.status === 'corrected') totals.framesCorrected++;
      totals.correctedBytes += f.decoded.correctedBytes;
      totals.rawBitErrors += rawBitErrors;
      totals.bitsChecked += CODEWORD_BYTES * 8;
    } else {
      const rebuilt = assembly.rebuilt.includes(idx);
      report.frames.push({ index: idx, kind, status: rebuilt ? 'rebuilt' : 'lost' });
      if (rebuilt) totals.framesRebuilt++;
      else totals.framesLost++;
    }
  }
  let dataOk = 0;
  for (let i = 0; i < D; i++) if (byIndex.has(i) || assembly.rebuilt.includes(i)) dataOk++;
  totals.dataFramesAvailable = dataOk;
  totals.dataRecoveredPercent = (100 * dataOk) / D;
  report.totals = totals;
  const snrMedian = median(snrs);
  if (snrMedian !== undefined) report.snrDbEstimate = snrMedian;
  const firstFound = [...byIndex.values()].filter((f) => !f.viaPrediction).sort((a, b) => a.bitStart - b.bitStart)[0];
  if (firstFound) report.preview = buildPreview(samples, info.sampleRate, stream, firstFound.bitStart - 32);
  report.timings.framesMs = performance.now() - tFrames;

  if (!assembly.container) {
    return done(
      fail(report, 'INSUFFICIENT_FRAMES', `${assembly.missing.length} of ${total} frames missing; parity can rebuild at most ${P}.`),
    );
  }

  enter('container');
  const tContainer = performance.now();
  try {
    report.file = await openContainer(assembly.container, options.password);
    report.status = 'recovered';
    report.stoppedAt = 'complete';
  } catch (e) {
    if (!(e instanceof TapeShiftError)) throw e;
    if (e.code === 'PASSWORD_REQUIRED') {
      report.status = 'needs-password';
      report.container = assembly.container;
      report.error = { code: e.code, message: ERROR_MESSAGES[e.code] };
    } else if (e.code === 'AUTH_FAILED') {
      report.status = 'auth-failed';
      report.container = assembly.container;
      report.error = { code: e.code, message: ERROR_MESSAGES[e.code] };
    } else {
      fail(report, e.code, e.message);
    }
  }
  report.timings.containerMs = performance.now() - tContainer;
  return done(report);
}

function buildPreview(samples: Float32Array, fs: number, stream: SymbolStream, syncBit: number): SymbolPreview | undefined {
  const first = Math.max(0, syncBit - 6);
  const last = Math.min(stream.count - 1, syncBit + 32 + 6);
  if (last <= first) return undefined;
  const T = stream.period;
  const startSample = Math.max(0, Math.floor(stream.pos[first]! - T));
  const endSample = Math.min(samples.length, Math.ceil(stream.pos[last]!));
  const symbols: SymbolPreview['symbols'] = [];
  for (let k = first; k <= last; k++) symbols.push({ pos: stream.pos[k]! - startSample, bit: stream.bits[k]!, soft: stream.soft[k]! });
  return { startSample, samples: samples.slice(startSample, endSample), symbols, syncStart: syncBit - first, sampleRate: fs, period: T };
}

/** Second step for password-protected recordings: decrypt an already recovered container. */
export async function unlockContainer(container: Uint8Array, password: string): Promise<RecoveredFile> {
  return openContainer(container, password);
}
