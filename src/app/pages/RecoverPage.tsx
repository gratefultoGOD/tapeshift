import { useState } from 'react';
import { ERROR_MESSAGES, type DecodeReport, type RecoveredFile } from '../../codec/index';
import type { DecodeResponse } from '../../worker/protocol';
import { Cassette } from '../components/Cassette';
import { DecodeResult } from '../components/DecodeResult';
import { Dropzone } from '../components/Dropzone';
import { Button, Card, Icon, InlineNote, Lamp, Spinner } from '../components/ui';
import { callCodec, CodecError, type Progress } from '../lib/codecClient';
import { errorText, wavSizeProblem } from '../lib/failures';
import { cx, formatBytes } from '../lib/format';
import { fetchSample, SAMPLE_RECORDINGS } from '../lib/samples';
import { decodeStageStates, type StageState } from '../lib/stages';

/** Transport lamps: each state has its own lamp, icon and (screen-reader) text, not just a colour. */
const LOOK: Record<StageState, { lamp: 'amber' | 'red' | 'green'; on: boolean; blink?: boolean; icon: string; text: string }> = {
  done: { lamp: 'green', on: true, icon: 'check', text: 'text-silk' },
  active: { lamp: 'amber', on: true, blink: true, icon: '', text: 'text-lamp' },
  pending: { lamp: 'amber', on: false, icon: 'info', text: 'text-silk-dim' },
  failed: { lamp: 'red', on: true, icon: 'x', text: 'text-[#ff8d7a]' },
  waiting: { lamp: 'amber', on: true, icon: 'lock', text: 'text-lamp' },
  'not-reached': { lamp: 'amber', on: false, icon: 'minus', text: 'text-silk-dim/70' },
};

export function RecoverPage({ onRecovered, highlight }: { onRecovered: (report: DecodeReport) => void; highlight?: boolean }) {
  const [stage, setStage] = useState<Progress | null>(null);
  const [result, setResult] = useState<DecodeResponse | null>(null);
  const [input, setInput] = useState<{ name: string; size: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [unlocking, setUnlocking] = useState(false);

  const decode = async (wav: Uint8Array, name: string) => {
    setError(null);
    setResult(null);
    setInput({ name, size: wav.length });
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

  const onFile = async (f: File) => {
    const tooBig = wavSizeProblem(f.size);
    if (tooBig) {
      setError(tooBig);
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await f.arrayBuffer());
    } catch (e) {
      setError(`Could not read “${f.name}”: ${errorText(e, 'the browser refused to read it.')}`);
      return;
    }
    await decode(bytes, f.name);
  };

  const unlock = async (password: string) => {
    if (!result?.report.container) return;
    setUnlocking(true);
    try {
      const file = await callCodec<RecoveredFile>({ op: 'unlock', container: result.report.container, password });
      const report: DecodeReport = { ...result.report, status: 'recovered', stoppedAt: 'complete', file };
      delete report.error;
      delete report.container;
      setResult({ ...result, report });
      onRecovered(report);
    } catch (e) {
      const code = e instanceof CodecError ? e.code : 'AUTH_FAILED';
      const report: DecodeReport = {
        ...result.report,
        status: code === 'AUTH_FAILED' ? 'auth-failed' : 'failed',
        stoppedAt: 'container',
        error: { code: code as 'AUTH_FAILED', message: e instanceof CodecError ? e.message : ERROR_MESSAGES.AUTH_FAILED },
      };
      setResult({ ...result, report });
    } finally {
      setUnlocking(false);
    }
  };

  const busy = stage !== null;
  const stages = decodeStageStates(stage, result?.report ?? null);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Load a recording" className="min-w-0">
          <div className={cx('rounded-xl', highlight && 'ring-2 ring-lamp ring-offset-4 ring-offset-shell')}>
            <Dropzone
              onFile={(f) => void onFile(f)}
              accept=".wav,audio/wav,audio/x-wav,audio/wave"
              title="Drop a TapeShift WAV here"
              hint="PCM or float WAV, any common sample rate, mono or stereo. Edited exports are fine."
              disabled={busy}
            />
          </div>
          <div className="mt-5 space-y-2">
            <div className="silk">Sample recordings</div>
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
                className="keycap mb-1.5 flex w-full items-center justify-between gap-3 px-3.5 py-2.5 text-left"
              >
                <span className="flex min-w-0 items-center gap-3">
                  <Icon name="cassette" className="size-5 text-lamp" />
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-silk">{s.label}</span>
                    <span className="block text-xs text-silk-dim">{s.description}</span>
                  </span>
                </span>
                <Icon name="play" className="text-silk-dim" />
              </button>
            ))}
          </div>
          <p className="mt-4 text-xs leading-relaxed text-silk-dim">
            The decoder receives only the WAV bytes. Nothing from an earlier encode is kept in memory, storage or the file itself, so a reloaded page or a
            different browser decodes the same file.
          </p>
        </Card>

        <Card title="Decoder" className="min-w-0">
          {!busy && !result && !error && (
            <div className="flex flex-col items-center gap-4 py-4 text-center">
              <div className="w-full max-w-[230px] opacity-60">
                <Cassette label="No tape loaded" stripe="grey" />
              </div>
              <p className="text-sm text-silk-dim">Load a WAV to start. Decoding runs in a background worker on this device.</p>
            </div>
          )}
          {(busy || result) && (
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
              <div className="mx-auto w-full max-w-[190px] shrink-0">
                <Cassette label={input?.name ?? 'Tape'} sublabel="PLAYBACK" spinning={busy} stripe="amber" />
              </div>
              <div className="min-w-0 flex-1 space-y-3">
                {input && (
                  <div className="truncate font-mono text-xs text-silk-dim">
                    Input: {input.name} ({formatBytes(input.size)})
                  </div>
                )}
                <ol className="grid grid-cols-2 gap-2" aria-label="Decoding stages">
                  {stages.map((s) => {
                    const look = LOOK[s.state];
                    return (
                      <li
                        key={s.id}
                        data-state={s.state}
                        aria-current={s.state === 'active' ? 'step' : undefined}
                        className={cx('well flex items-center gap-2 px-3 py-2 text-xs', look.text)}
                      >
                        <Lamp color={look.lamp} on={look.on} {...(look.blink ? { blink: true } : {})} />
                        {s.state === 'active' ? <Spinner className="size-3.5" /> : <Icon name={look.icon} className="size-3.5" />}
                        <span>{s.label}</span>
                        <span className="sr-only">: {s.stateText}</span>
                      </li>
                    );
                  })}
                </ol>
              </div>
            </div>
          )}
          {error && (
            <div className="mt-3">
              <InlineNote tone="bad">{error}</InlineNote>
            </div>
          )}
          {result && (
            <div className="mt-4 flex items-center justify-between gap-3">
              <p className="text-sm text-silk-dim">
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
