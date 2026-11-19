/**
 * Codec worker. Holds no state between requests: every decode starts from the WAV bytes it is given.
 */
import {
  applyImpairments,
  decodeRecording,
  encodeFile,
  ERROR_MESSAGES,
  parseWav,
  spectrogram,
  TapeShiftError,
  toHex,
  unlockContainer,
  waveformPeaks,
  writeWav16,
} from '../codec/index';
import type { SignalView, WorkerMessage, WorkerRequest } from './protocol';

// The app tsconfig uses the DOM lib; describe just the worker scope we need.
interface WorkerScope {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
}
const ctx = self as unknown as WorkerScope;

function view(samples: Float32Array, sampleRate: number): SignalView {
  return {
    sampleRate,
    totalSamples: samples.length,
    durationSec: samples.length / sampleRate,
    peaks: waveformPeaks(samples, 1600),
    spectrogram: spectrogram(samples, sampleRate, 800, Math.min(6000, sampleRate / 2)),
  };
}

function post(msg: WorkerMessage, transfer: Transferable[] = []) {
  ctx.postMessage(msg, transfer);
}

ctx.onmessage = async (ev: MessageEvent<WorkerRequest>) => {
  const req = ev.data;
  const progress = (stage: Extract<WorkerMessage, { kind: 'progress' }>['stage']) => post({ id: req.id, kind: 'progress', stage });
  try {
    switch (req.op) {
      case 'encode': {
        progress(req.password ? 'kdf' : 'encode');
        const r = await encodeFile(
          { bytes: req.bytes, name: req.name, mime: req.mime },
          { profile: req.profile, ...(req.password ? { password: req.password } : {}) },
        );
        progress('analyse');
        const result = {
          wav: r.wav,
          name: r.name,
          mime: r.mime,
          sha256Hex: toHex(r.sha256),
          stats: r.stats,
          frames: r.frames,
          view: view(r.samples, r.sampleRate),
        };
        post({ id: req.id, kind: 'result', result }, [r.wav.buffer]);
        return;
      }
      case 'decode': {
        const report = await decodeRecording(req.wav, {
          ...(req.password ? { password: req.password } : {}),
          onProgress: (stage) => progress(stage),
        });
        let v: SignalView | null = null;
        try {
          const parsed = parseWav(req.wav);
          v = view(parsed.samples, parsed.info.sampleRate);
        } catch {
          v = null;
        }
        post({ id: req.id, kind: 'result', result: { report, view: v } });
        return;
      }
      case 'unlock': {
        progress('kdf');
        const file = await unlockContainer(req.container, req.password);
        post({ id: req.id, kind: 'result', result: file });
        return;
      }
      case 'impair': {
        progress('impair');
        const parsed = parseWav(req.wav);
        const imp = applyImpairments(parsed.samples, parsed.info.sampleRate, req.settings);
        const wav = writeWav16(imp.samples, parsed.info.sampleRate);
        const report = await decodeRecording(wav, { onProgress: (stage) => progress(stage) });
        progress('analyse');
        const result = {
          wav,
          applied: imp.applied,
          dropoutSpans: imp.dropoutSpans,
          clippedSamples: imp.clippedSamples,
          report,
          view: view(imp.samples, parsed.info.sampleRate),
        };
        post({ id: req.id, kind: 'result', result }, [wav.buffer]);
        return;
      }
    }
  } catch (e) {
    if (e instanceof TapeShiftError) post({ id: req.id, kind: 'error', code: e.code, message: ERROR_MESSAGES[e.code] });
    else post({ id: req.id, kind: 'error', code: 'INTERNAL', message: e instanceof Error ? e.message : 'Unexpected error.' });
  }
};
