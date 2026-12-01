/**
 * Codec worker. Holds no state between requests: every decode starts from the WAV bytes it is given.
 */
import {
  applyImpairments,
  decodeRecording,
  decodeRecordingWithAudio,
  encodeFile,
  ERROR_MESSAGES,
  parseWav,
  TapeShiftError,
  toHex,
  unlockContainer,
  writeWav16,
} from '../codec/index';
import type { WorkerMessage, WorkerRequest } from './protocol';
import { view } from './view';

// The app tsconfig uses the DOM lib; describe just the worker scope we need.
interface WorkerScope {
  postMessage(message: unknown, transfer: Transferable[]): void;
  onmessage: ((ev: MessageEvent<WorkerRequest>) => void) | null;
}
const ctx = self as unknown as WorkerScope;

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
        // One parse per request: the view is drawn from exactly the samples the decoder decoded.
        const { report, audio } = await decodeRecordingWithAudio(req.wav, {
          ...(req.password ? { password: req.password } : {}),
          onProgress: (stage) => progress(stage),
        });
        post({ id: req.id, kind: 'result', result: { report, view: audio ? view(audio.samples, audio.sampleRate) : null } });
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
