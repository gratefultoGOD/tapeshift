import { useState } from 'react';
import { ERROR_MESSAGES, type DecodeReport, type RecoveredFile } from '../../codec/index';
import type { DecodeResponse } from '../../worker/protocol';
import { DecodeResult } from '../components/DecodeResult';
import { Dropzone } from '../components/Dropzone';
import { Button, Card, Icon, InlineNote, Spinner } from '../components/ui';
import { callCodec, CodecError, type Progress } from '../lib/codecClient';
import { cx, formatBytes } from '../lib/format';
import { fetchSample, SAMPLE_RECORDINGS } from '../lib/samples';

const STAGES: Array<{ id: Progress; label: string }> = [
  { id: 'parse', label: 'Read WAV' },
  { id: 'demodulate', label: 'Demodulate tones' },
  { id: 'frames', label: 'Frames + Reed-Solomon' },
  { id: 'container', label: 'Verify SHA-256' },
];
const MAX_WAV = 200 * 1024 * 1024;

export function RecoverPage({ onRecovered, highlight }: { onRecovered: (report: DecodeReport) => void; highlight?: boolean }) {
  const [stage, setStage] = useState<Progress | null>(null);
  const [result, setResult] = useState<DecodeResponse | null>(null);
  const [inputName, setInputName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const decode = async (wav: Uint8Array, name: string) => {
    setError(null);
    setResult(null);
    setInputName(`${name} (${formatBytes(wav.length)})`);
    setStage('parse');
    try {
      const r = await callCodec<DecodeResponse>({ op: 'decode', wav }, setStage);
      setResult(r);
      if (r.report.status === 'recovered') onRecovered(r.report);
    } catch (e) {
      setError(e instanceof CodecError ? e.message : 'Decoding failed unexpectedly.');
    } finally {
      setStage(null);
    }
  };

  const unlock = async (password: string) => {
    if (!result?.report.container) return;
    setUnlocking(true);
    try {
      const file = await callCodec<RecoveredFile>({ op: 'unlock', container: result.report.container, password });
      const report: DecodeReport = { ...result.report, status: 'recovered', file };
      delete report.error;
      delete report.container;
      setResult({ ...result, report });
      onRecovered(report);
    } catch (e) {
      const code = e instanceof CodecError ? e.code : 'AUTH_FAILED';
      const report: DecodeReport = {
        ...result.report,
        status: code === 'AUTH_FAILED' ? 'auth-failed' : 'failed',
        error: { code: code as 'AUTH_FAILED', message: e instanceof CodecError ? e.message : ERROR_MESSAGES.AUTH_FAILED },
      };
      setResult({ ...result, report });
    } finally {
      setUnlocking(false);
    }
  };

  const busy = stage !== null;
  const stageIndex = stage ? STAGES.findIndex((s) => s.id === stage) : -1;

  return (
    <div className="space-y-5">
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Load a recording">
          <div className={cx('rounded-2xl', highlight && 'ring-2 ring-amber-400 ring-offset-2 ring-offset-stone-900')}>
            <Dropzone
              onFile={async (f) => {
                if (f.size > MAX_WAV) {
                  setError('This file is larger than 200 MiB, which is far longer than any TapeShift recording.');
                  return;
                }
                await decode(new Uint8Array(await f.arrayBuffer()), f.name);
              }}
              accept=".wav,audio/wav,audio/x-wav,audio/wave"
              title="Drop a TapeShift WAV here"
              hint="PCM or float WAV, any common sample rate, mono or stereo. Edited exports are fine."
              disabled={busy}
            />
          </div>
          <div className="mt-4 space-y-2">
            <div className="label-caps">Sample recordings</div>
            {SAMPLE_RECORDINGS.map((s) => (
              <button
                key={s.id}
                type="button"
                disabled={busy}
                onClick={async () => {
                  try {
                    await decode(await fetchSample(s.path), s.path.split('/').pop()!);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : 'Could not load the sample.');
                  }
                }}
                className="flex w-full items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/40 px-3.5 py-2.5 text-left hover:border-stone-700 disabled:opacity-50"
              >
                <span>
                  <span className="block text-sm font-medium text-stone-100">{s.label}</span>
                  <span className="block text-xs text-stone-500">{s.description}</span>
                </span>
                <Icon name="arrow" className="text-stone-500" />
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-stone-500">
            The decoder receives only the WAV bytes. Nothing from an earlier encode is kept in memory, storage or the file itself, so a reloaded page or a
            different browser decodes the same file.
          </p>
        </Card>

        <Card title="Decoder">
          {!busy && !result && !error && (
            <div className="py-10 text-center text-sm text-stone-500">Load a WAV to start. Decoding runs in a background worker on this device.</div>
          )}
          {inputName && (busy || result) && <div className="mb-3 truncate text-xs text-stone-500">Input: {inputName}</div>}
          {(busy || result) && (
            <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Decoding stages">
              {STAGES.map((s, i) => {
                const doneStage = result ? true : i < stageIndex;
                const active = i === stageIndex;
                return (
                  <li
                    key={s.id}
                    className={cx(
                      'flex items-center gap-2 rounded-xl border px-3 py-2 text-xs',
                      active ? 'border-amber-400/60 text-amber-200' : doneStage ? 'border-stone-700 text-stone-300' : 'border-stone-800 text-stone-600',
                    )}
                  >
                    {active ? <Spinner className="size-3.5" /> : <Icon name={doneStage ? 'check' : 'info'} className="size-3.5" />}
                    {s.label}
                  </li>
                );
              })}
            </ol>
          )}
          {error && (
            <div className="mt-3">
              <InlineNote tone="bad">{error}</InlineNote>
            </div>
          )}
          {result && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-stone-400">
                {result.report.status === 'recovered' ? 'Done. Details below.' : 'Finished with problems. Details below.'}
              </p>
              <Button size="sm" variant="ghost" onClick={() => setResult(null)}>
                Clear
              </Button>
            </div>
          )}
        </Card>
      </div>

      {result && <DecodeResult report={result.report} view={result.view} onUnlock={unlock} unlocking={unlocking} />}
    </div>
  );
}
