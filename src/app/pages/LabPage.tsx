import { useEffect, useState, type ReactNode } from 'react';
import { PRESETS, type DecodeReport, type ImpairmentSettings, type ProfileId } from '../../codec/index';
import type { DecodeResponse, EncodeResponse, ImpairResponse } from '../../worker/protocol';
import { DecodeResult } from '../components/DecodeResult';
import { Badge, Button, Card, Icon, InlineNote, Lamp, Spinner, Stat } from '../components/ui';
import { WaveformView } from '../components/WaveformView';
import { callCodec, CodecError } from '../lib/codecClient';
import { errorText, wavSizeProblem } from '../lib/failures';
import { cx, downloadBytes, formatMs } from '../lib/format';
import { fetchSample, SAMPLE_FILES } from '../lib/samples';

export interface LabSource {
  wav: Uint8Array;
  label: string;
  originalSha?: string;
  profile?: ProfileId;
}

type Controls = {
  noiseOn: boolean;
  noiseSnrDb: number;
  gainDb: number;
  gainRampDb: number;
  dropCount: number;
  dropMs: number;
  speedPct: number;
  lowpassOn: boolean;
  lowpassHz: number;
  humOn: boolean;
  humHz: 50 | 60;
  humDbfs: number;
};

const DEFAULTS: Controls = {
  noiseOn: false,
  noiseSnrDb: 12,
  gainDb: 0,
  gainRampDb: 0,
  dropCount: 0,
  dropMs: 200,
  speedPct: 100,
  lowpassOn: false,
  lowpassHz: 3500,
  humOn: false,
  humHz: 50,
  humDbfs: -30,
};

function fromSettings(s: Omit<ImpairmentSettings, 'seed'>): Controls {
  return {
    ...DEFAULTS,
    noiseOn: s.noiseSnrDb !== undefined && s.noiseSnrDb !== null,
    noiseSnrDb: s.noiseSnrDb ?? DEFAULTS.noiseSnrDb,
    gainDb: s.gainDb ?? 0,
    gainRampDb: s.gainRampDb ?? 0,
    dropCount: s.dropouts?.count ?? 0,
    dropMs: s.dropouts?.lengthMs ?? DEFAULTS.dropMs,
    speedPct: Math.round((s.speed ?? 1) * 1000) / 10,
    lowpassOn: !!s.lowpassHz,
    lowpassHz: s.lowpassHz ?? DEFAULTS.lowpassHz,
    humOn: !!s.hum,
    humHz: (s.hum?.hz as 50 | 60) ?? 50,
    humDbfs: s.hum?.dbfs ?? DEFAULTS.humDbfs,
  };
}

function toSettings(c: Controls, seed: number): ImpairmentSettings {
  return {
    seed,
    ...(c.noiseOn ? { noiseSnrDb: c.noiseSnrDb } : {}),
    ...(c.gainDb ? { gainDb: c.gainDb } : {}),
    ...(c.gainRampDb ? { gainRampDb: c.gainRampDb } : {}),
    ...(c.dropCount > 0 ? { dropouts: { count: c.dropCount, lengthMs: c.dropMs } } : {}),
    ...(c.speedPct !== 100 ? { speed: c.speedPct / 100 } : {}),
    ...(c.lowpassOn ? { lowpassHz: c.lowpassHz } : {}),
    ...(c.humOn ? { hum: { hz: c.humHz, dbfs: c.humDbfs } } : {}),
  };
}

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  onChange,
  disabled,
  left,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit: string;
  onChange: (v: number) => void;
  disabled?: boolean;
  left?: ReactNode;
}) {
  return (
    <label className={cx('block', disabled && 'opacity-60')}>
      <span className="flex items-center justify-between gap-2 text-xs text-silk-dim">
        <span className="flex items-center gap-2">
          {left}
          {label}
        </span>
        <span className="well px-1.5 py-0.5 font-mono text-[11px] text-lamp">
          {value}
          {unit}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        className="fader mt-2"
      />
    </label>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <input type="checkbox" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} className="size-3.5 accent-lamp" />;
}

function Summary({ title, report }: { title: string; report: DecodeReport }) {
  const t = report.totals;
  const ok = report.status === 'recovered';
  const rows: Array<[string, string]> = [
    ['Frames decoded', `${t.framesDecoded}/${(report.dataFrames ?? 0) + (report.parityFrames ?? 0)}`],
    ['Bytes corrected (RS)', `${t.correctedBytes}`],
    ['Frames rebuilt', `${t.framesRebuilt}`],
    ['Frames lost', `${t.framesLost}`],
    ['Raw bit errors', `${t.rawBitErrors}`],
    ['SNR (estimate)', report.snrDbEstimate !== undefined ? `${report.snrDbEstimate.toFixed(1)} dB` : '-'],
    ['Data usable', `${t.dataRecoveredPercent.toFixed(0)}%`],
    ['Decode time', formatMs(report.timings.totalMs)],
  ];
  return (
    <div className="well p-3.5">
      <div className="mb-2 flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold text-silk">
          <Lamp color={ok ? 'green' : 'red'} />
          {title}
        </span>
        <Badge tone={ok ? 'good' : 'bad'}>{ok ? 'verified' : (report.error?.code ?? report.status).toLowerCase().replace(/[_-]/g, ' ')}</Badge>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-silk-dim">{k}</dt>
            <dd className="text-right font-mono text-silk">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** Mounted fresh each time the tab opens, so `initialSource` is simply the starting state. */
export function LabPage({ initialSource }: { initialSource: LabSource | null }) {
  const [source, setSource] = useState<LabSource | null>(initialSource);
  // Results are keyed by the source they came from, so switching sources never shows stale numbers.
  const [cleanFor, setCleanFor] = useState<{ src: LabSource; r?: DecodeResponse; error?: string } | null>(null);
  // The run record keeps the seed and settings that produced the damaged audio (Bug 6).
  const [damagedFor, setDamagedFor] = useState<{ src: LabSource; r: ImpairResponse; seed: number; settings: ImpairmentSettings } | null>(null);
  const cleanRun = cleanFor && cleanFor.src === source ? cleanFor : null;
  const clean = cleanRun?.r ?? null;
  const cleanError = cleanRun?.error ?? null;
  const damagedRun = damagedFor && damagedFor.src === source ? damagedFor : null;
  const damaged = damagedRun?.r ?? null;
  const [controls, setControls] = useState<Controls>(fromSettings(PRESETS[1]!.settings));
  const [presetId, setPresetId] = useState<string | null>(PRESETS[1]!.id);
  const [seed, setSeed] = useState(7);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    if (!source) return;
    let live = true;
    callCodec<DecodeResponse>({ op: 'decode', wav: source.wav }).then(
      (r) => {
        if (live) setCleanFor({ src: source, r });
      },
      (e: unknown) => {
        if (live) setCleanFor({ src: source, error: errorText(e, 'the decoder did not answer.') });
      },
    );
    return () => {
      live = false;
    };
  }, [source]);

  const set = (patch: Partial<Controls>) => {
    setControls((c) => ({ ...c, ...patch }));
    setPresetId(null);
  };

  const makeSample = async () => {
    setBusy('Encoding sample…');
    setError(null);
    setLoadError(null);
    try {
      const s = SAMPLE_FILES[0]!;
      const bytes = await fetchSample(s.path);
      const r = await callCodec<EncodeResponse>({ op: 'encode', bytes, name: s.name, mime: s.mime, profile: 'reliable' });
      setSource({ wav: r.wav, label: `${s.name} (Reliable, generated now)`, originalSha: r.sha256Hex, profile: 'reliable' });
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Could not prepare the sample.');
    } finally {
      setBusy(null);
    }
  };

  const loadWav = async (f: File) => {
    const tooBig = wavSizeProblem(f.size);
    if (tooBig) {
      setLoadError(tooBig);
      return;
    }
    try {
      const wav = new Uint8Array(await f.arrayBuffer());
      setLoadError(null);
      setSource({ wav, label: f.name });
    } catch (e) {
      setLoadError(`Could not read “${f.name}”: ${errorText(e, 'the browser refused to read it.')}`);
    }
  };

  const run = async () => {
    if (!source) return;
    const settings = toSettings(controls, seed);
    setBusy('Damaging audio and decoding…');
    setError(null);
    try {
      const r = await callCodec<ImpairResponse>({ op: 'impair', wav: source.wav, settings });
      setDamagedFor({ src: source, r, seed: settings.seed, settings });
    } catch (e) {
      setError(e instanceof CodecError ? e.message : 'The experiment failed.');
    } finally {
      setBusy(null);
    }
  };

  const preset = PRESETS.find((p) => p.id === presetId);
  const profile = clean?.report.profile ?? source?.profile;

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Source recording" className="min-w-0">
          {source ? (
            <div className="well flex items-center justify-between gap-3 px-3.5 py-2.5">
              <div className="min-w-0">
                <div className="truncate text-sm font-medium text-silk">{source.label}</div>
                <div className="mt-0.5 text-xs text-silk-dim">
                  {clean ? (
                    <>Clean decode: {clean.report.status === 'recovered' ? 'verified' : (clean.report.error?.code ?? clean.report.status)}</>
                  ) : cleanError ? (
                    <span className="text-[#ffb3a6]">Clean decode failed: {cleanError}</span>
                  ) : (
                    <>
                      Clean decode: <Spinner className="inline size-3" />
                    </>
                  )}
                </div>
              </div>
              <Badge tone={clean?.report.status === 'recovered' ? 'good' : 'neutral'}>{profile ?? '…'}</Badge>
            </div>
          ) : (
            <p className="text-sm text-silk-dim">Use the recording you just made in Store to Tape, generate one from the sample note, or load any TapeShift WAV.</p>
          )}
          <div className="mt-4 flex flex-wrap gap-3">
            <Button size="sm" onClick={() => void makeSample()} disabled={!!busy}>
              <Icon name="wave" /> Generate from sample note
            </Button>
            <label className="keycap mb-1.5 inline-flex h-8 cursor-pointer items-center gap-2 px-3 text-[13px] font-semibold">
              <Icon name="upload" /> Load WAV
              <input
                type="file"
                accept=".wav,audio/wav"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) void loadWav(f);
                }}
              />
            </label>
          </div>
          {loadError && (
            <div className="mt-3">
              <InlineNote tone="bad">{loadError}</InlineNote>
            </div>
          )}

          <div className="mt-6">
            <div className="silk mb-2">Presets</div>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  aria-pressed={presetId === p.id}
                  onClick={() => {
                    setControls(fromSettings(p.settings));
                    setPresetId(p.id);
                  }}
                  className={cx('keycap mb-1.5 px-3 py-1.5 text-xs font-semibold', p.expected.reliable === 'failed' && '[--key-fg:#ff8d7a]')}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {preset && (
              <p className="mt-2 text-xs leading-relaxed text-silk-dim">
                {preset.description}{' '}
                <span>
                  Tested outcome for {profile ?? 'both profiles'}: <span className="text-silk">{preset.expected[profile ?? 'reliable']}</span> (3 seeds in
                  the slow test suite).
                </span>
              </p>
            )}
          </div>
        </Card>

        <Card title="Damage controls" className="min-w-0">
          <div className="grid gap-5 sm:grid-cols-2">
            <Slider
              label="White noise SNR"
              value={controls.noiseSnrDb}
              min={-10}
              max={30}
              step={1}
              unit=" dB"
              onChange={(v) => set({ noiseSnrDb: v, noiseOn: true })}
              disabled={!controls.noiseOn}
              left={<Check checked={controls.noiseOn} onChange={(v) => set({ noiseOn: v })} label="Enable noise" />}
            />
            <Slider label="Gain" value={controls.gainDb} min={-30} max={6} step={1} unit=" dB" onChange={(v) => set({ gainDb: v })} />
            <Slider label="Level drift by the end" value={controls.gainRampDb} min={-24} max={0} step={1} unit=" dB" onChange={(v) => set({ gainRampDb: v })} />
            <Slider label="Playback speed" value={controls.speedPct} min={90} max={110} step={0.5} unit=" %" onChange={(v) => set({ speedPct: v })} />
            <Slider label="Dropouts" value={controls.dropCount} min={0} max={12} step={1} unit="" onChange={(v) => set({ dropCount: v })} />
            <Slider
              label="Dropout length"
              value={controls.dropMs}
              min={10}
              max={800}
              step={10}
              unit=" ms"
              onChange={(v) => set({ dropMs: v })}
              disabled={controls.dropCount === 0}
            />
            <Slider
              label="Tape high-frequency loss"
              value={controls.lowpassHz}
              min={1000}
              max={8000}
              step={100}
              unit=" Hz"
              onChange={(v) => set({ lowpassHz: v, lowpassOn: true })}
              disabled={!controls.lowpassOn}
              left={<Check checked={controls.lowpassOn} onChange={(v) => set({ lowpassOn: v })} label="Enable low-pass" />}
            />
            <Slider
              label={`Mains hum (${controls.humHz} Hz)`}
              value={controls.humDbfs}
              min={-50}
              max={-6}
              step={1}
              unit=" dBFS"
              onChange={(v) => set({ humDbfs: v, humOn: true })}
              disabled={!controls.humOn}
              left={<Check checked={controls.humOn} onChange={(v) => set({ humOn: v })} label="Enable hum" />}
            />
          </div>
          <div className="mt-6 flex flex-wrap items-end gap-3">
            <label className="text-xs text-silk-dim">
              Seed
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                className="well mt-1 block h-11 w-28 px-3 font-mono text-sm text-silk"
              />
            </label>
            <Button variant="primary" size="lg" className="flex-1" onClick={() => void run()} disabled={!source || !!busy}>
              {busy ? <Spinner /> : <Icon name="warp" />} {busy ?? 'Damage and decode'}
            </Button>
          </div>
          <p className="mt-3 text-xs text-silk-dim">Same settings and seed always produce the same damaged audio, so every result here can be reproduced.</p>
          {error && (
            <div className="mt-3">
              <InlineNote tone="bad">{error}</InlineNote>
            </div>
          )}
        </Card>
      </div>

      {damaged && damagedRun && (
        <>
          <Card
            title="Clean vs damaged"
            actions={
              <Button size="sm" onClick={() => downloadBytes(damaged.wav, `damaged-seed${damagedRun.seed}.wav`, 'audio/wav')}>
                <Icon name="download" /> Damaged WAV
              </Button>
            }
          >
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              {clean ? (
                <Summary title="Clean copy" report={clean.report} />
              ) : (
                <div className="well p-3.5 text-sm text-silk-dim">{cleanError ? `No clean result: ${cleanError}` : 'Clean copy is still decoding…'}</div>
              )}
              <Summary title="Damaged copy" report={damaged.report} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
              <Stat label="Applied" value={damaged.applied.length ? damaged.applied.length : 'nothing'} hint={damaged.applied.join(' · ') || 'clean copy'} />
              <Stat label="Clipped samples" value={damaged.clippedSamples.toLocaleString('en-US')} />
              <Stat label="Dropouts" value={damaged.dropoutSpans.length} />
              <Stat label="Seed" value={<span data-run-seed="">{damagedRun.seed}</span>} hint="of the run shown" mono />
            </div>
            <div className="mt-5 space-y-2">
              {clean?.view && (
                <>
                  <div className="silk">Clean</div>
                  <WaveformView peaks={clean.view.peaks} durationSec={clean.view.durationSec} height={80} ariaLabel="Clean waveform" />
                </>
              )}
              <div className="silk pt-2">Damaged (red: dropouts)</div>
              <WaveformView
                peaks={damaged.view.peaks}
                durationSec={damaged.view.durationSec}
                height={80}
                marks={damaged.dropoutSpans.map(([a, b]) => ({ startSec: a / damaged.view.sampleRate, endSec: b / damaged.view.sampleRate }))}
                ariaLabel="Damaged waveform with dropouts marked"
              />
            </div>
          </Card>
          <DecodeResult report={damaged.report} view={damaged.view} {...(source?.originalSha ? { originalSha: source.originalSha } : {})} />
        </>
      )}
    </div>
  );
}
