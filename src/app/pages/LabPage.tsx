import { useEffect, useState, type ReactNode } from 'react';
import { PRESETS, type DecodeReport, type ImpairmentSettings, type ProfileId } from '../../codec/index';
import type { DecodeResponse, EncodeResponse, ImpairResponse } from '../../worker/protocol';
import { DecodeResult } from '../components/DecodeResult';
import { Badge, Button, Card, Icon, InlineNote, Spinner, Stat } from '../components/ui';
import { WaveformView } from '../components/WaveformView';
import { callCodec, CodecError } from '../lib/codecClient';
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
    <label className={cx('block', disabled && 'opacity-50')}>
      <span className="flex items-center justify-between gap-2 text-xs text-stone-400">
        <span className="flex items-center gap-2">
          {left}
          {label}
        </span>
        <span className="font-mono text-stone-200">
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
        className="mt-1.5 w-full accent-amber-400"
      />
    </label>
  );
}

function Check({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return <input type="checkbox" aria-label={label} checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-amber-400" />;
}

function Summary({ title, report }: { title: string; report: DecodeReport }) {
  const t = report.totals;
  const tone = report.status === 'recovered' ? 'good' : 'bad';
  return (
    <div className="rounded-xl border border-stone-800 bg-stone-950/40 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-sm font-semibold text-stone-100">{title}</span>
        <Badge tone={tone}>{report.status === 'recovered' ? 'verified' : (report.error?.code ?? report.status).toLowerCase().replace(/[_-]/g, ' ')}</Badge>
      </div>
      <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
        <dt className="text-stone-500">Frames decoded</dt>
        <dd className="text-right font-mono text-stone-200">
          {t.framesDecoded}/{(report.dataFrames ?? 0) + (report.parityFrames ?? 0)}
        </dd>
        <dt className="text-stone-500">Bytes corrected (RS)</dt>
        <dd className="text-right font-mono text-stone-200">{t.correctedBytes}</dd>
        <dt className="text-stone-500">Frames rebuilt</dt>
        <dd className="text-right font-mono text-stone-200">{t.framesRebuilt}</dd>
        <dt className="text-stone-500">Frames lost</dt>
        <dd className="text-right font-mono text-stone-200">{t.framesLost}</dd>
        <dt className="text-stone-500">Raw bit errors</dt>
        <dd className="text-right font-mono text-stone-200">{t.rawBitErrors}</dd>
        <dt className="text-stone-500">SNR (estimate)</dt>
        <dd className="text-right font-mono text-stone-200">{report.snrDbEstimate !== undefined ? `${report.snrDbEstimate.toFixed(1)} dB` : '-'}</dd>
        <dt className="text-stone-500">Data usable</dt>
        <dd className="text-right font-mono text-stone-200">{t.dataRecoveredPercent.toFixed(0)}%</dd>
        <dt className="text-stone-500">Decode time</dt>
        <dd className="text-right font-mono text-stone-200">{formatMs(report.timings.totalMs)}</dd>
      </dl>
    </div>
  );
}

/** Mounted fresh each time the tab opens, so `initialSource` is simply the starting state. */
export function LabPage({ initialSource }: { initialSource: LabSource | null }) {
  const [source, setSource] = useState<LabSource | null>(initialSource);
  // Results are keyed by the source they came from, so switching sources never shows stale numbers.
  const [cleanFor, setCleanFor] = useState<{ src: LabSource; r: DecodeResponse } | null>(null);
  const [damagedFor, setDamagedFor] = useState<{ src: LabSource; r: ImpairResponse } | null>(null);
  const clean = cleanFor && cleanFor.src === source ? cleanFor.r : null;
  const damaged = damagedFor && damagedFor.src === source ? damagedFor.r : null;
  const [controls, setControls] = useState<Controls>(fromSettings(PRESETS[1]!.settings));
  const [presetId, setPresetId] = useState<string | null>(PRESETS[1]!.id);
  const [seed, setSeed] = useState(7);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!source) return;
    let live = true;
    void callCodec<DecodeResponse>({ op: 'decode', wav: source.wav }).then((r) => live && setCleanFor({ src: source, r }));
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
    try {
      const s = SAMPLE_FILES[0]!;
      const bytes = await fetchSample(s.path);
      const r = await callCodec<EncodeResponse>({ op: 'encode', bytes, name: s.name, mime: s.mime, profile: 'reliable' });
      setSource({ wav: r.wav, label: `${s.name} (Reliable, generated now)`, originalSha: r.sha256Hex, profile: 'reliable' });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not prepare the sample.');
    } finally {
      setBusy(null);
    }
  };

  const run = async () => {
    if (!source) return;
    setBusy('Damaging audio and decoding…');
    setError(null);
    try {
      const r = await callCodec<ImpairResponse>({ op: 'impair', wav: source.wav, settings: toSettings(controls, seed) });
      setDamagedFor({ src: source, r });
    } catch (e) {
      setError(e instanceof CodecError ? e.message : 'The experiment failed.');
    } finally {
      setBusy(null);
    }
  };

  const preset = PRESETS.find((p) => p.id === presetId);
  const profile = clean?.report.profile ?? source?.profile;

  return (
    <div className="space-y-5">
      <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <Card title="Source recording">
          {source ? (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-3 rounded-xl border border-stone-800 bg-stone-950/40 px-3.5 py-2.5">
                <div className="min-w-0">
                  <div className="truncate text-sm font-medium text-stone-100">{source.label}</div>
                  <div className="text-xs text-stone-500">
                    Clean decode:{' '}
                    {clean ? (clean.report.status === 'recovered' ? 'verified' : clean.report.error?.code) : <Spinner className="inline size-3" />}
                  </div>
                </div>
                <Badge tone={clean?.report.status === 'recovered' ? 'good' : 'neutral'}>{profile ?? '…'}</Badge>
              </div>
            </div>
          ) : (
            <p className="text-sm text-stone-400">Use the recording you just made in Store to Tape, generate one from the sample note, or load any TapeShift WAV.</p>
          )}
          <div className="mt-3 flex flex-wrap gap-2">
            <Button size="sm" onClick={makeSample} disabled={!!busy}>
              <Icon name="wave" /> Generate from sample note
            </Button>
            <label className="inline-flex h-8 cursor-pointer items-center gap-2 rounded-xl border border-stone-700 bg-stone-800/70 px-3 text-sm text-stone-100 hover:bg-stone-700/70">
              <Icon name="upload" /> Load WAV
              <input
                type="file"
                accept=".wav,audio/wav"
                className="sr-only"
                onChange={async (e) => {
                  const f = e.target.files?.[0];
                  e.target.value = '';
                  if (f) setSource({ wav: new Uint8Array(await f.arrayBuffer()), label: f.name });
                }}
              />
            </label>
          </div>

          <div className="mt-6">
            <div className="label-caps mb-2">Presets</div>
            <div className="flex flex-wrap gap-1.5">
              {PRESETS.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    setControls(fromSettings(p.settings));
                    setPresetId(p.id);
                  }}
                  className={cx(
                    'rounded-full border px-3 py-1 text-xs transition-colors',
                    presetId === p.id ? 'border-amber-400 bg-amber-400/15 text-amber-100' : 'border-stone-700 text-stone-300 hover:border-stone-600',
                    p.expected.reliable === 'failed' && presetId !== p.id && 'border-rose-500/40 text-rose-200/80',
                  )}
                >
                  {p.label}
                </button>
              ))}
            </div>
            {preset && (
              <p className="mt-2 text-xs leading-relaxed text-stone-400">
                {preset.description}{' '}
                <span className="text-stone-500">
                  Tested outcome for {profile ?? 'both profiles'}: <span className="text-stone-300">{preset.expected[profile ?? 'reliable']}</span> (3
                  seeds in the slow test suite).
                </span>
              </p>
            )}
          </div>
        </Card>

        <Card title="Damage controls">
          <div className="grid gap-4 sm:grid-cols-2">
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
            <Slider label="Dropout length" value={controls.dropMs} min={10} max={800} step={10} unit=" ms" onChange={(v) => set({ dropMs: v })} disabled={controls.dropCount === 0} />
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
          <div className="mt-5 flex flex-wrap items-end gap-3">
            <label className="text-xs text-stone-400">
              Seed
              <input
                type="number"
                value={seed}
                onChange={(e) => setSeed(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
                className="mt-1 block h-10 w-28 rounded-xl border border-stone-700 bg-stone-950 px-3 font-mono text-sm text-stone-100"
              />
            </label>
            <Button variant="primary" size="lg" className="flex-1" onClick={run} disabled={!source || !!busy}>
              {busy ? <Spinner /> : <Icon name="flask" />} {busy ?? 'Damage and decode'}
            </Button>
          </div>
          <p className="mt-3 text-xs text-stone-500">Same settings and seed always produce the same damaged audio, so every result here can be reproduced.</p>
          {error && (
            <div className="mt-3">
              <InlineNote tone="bad">{error}</InlineNote>
            </div>
          )}
        </Card>
      </div>

      {damaged && clean && (
        <>
          <Card
            title="Clean vs damaged"
            actions={
              <Button size="sm" onClick={() => downloadBytes(damaged.wav, `damaged-seed${seed}.wav`, 'audio/wav')}>
                <Icon name="download" /> Damaged WAV
              </Button>
            }
          >
            <div className="grid gap-3 md:grid-cols-2">
              <Summary title="Clean copy" report={clean.report} />
              <Summary title="Damaged copy" report={damaged.report} />
            </div>
            <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-4">
              <Stat label="Applied" value={damaged.applied.length ? damaged.applied.length : 'nothing'} hint={damaged.applied.join(' · ') || 'clean copy'} />
              <Stat label="Clipped samples" value={damaged.clippedSamples.toLocaleString('en-US')} />
              <Stat label="Dropouts" value={damaged.dropoutSpans.length} />
              <Stat label="Seed" value={seed} mono />
            </div>
            {clean.view && (
              <div className="mt-4 space-y-1">
                <div className="label-caps">Clean</div>
                <WaveformView peaks={clean.view.peaks} durationSec={clean.view.durationSec} height={80} ariaLabel="Clean waveform" />
                <div className="label-caps pt-2">Damaged (red: dropouts)</div>
                <WaveformView
                  peaks={damaged.view.peaks}
                  durationSec={damaged.view.durationSec}
                  height={80}
                  marks={damaged.dropoutSpans.map(([a, b]) => ({ startSec: a / damaged.view.sampleRate, endSec: b / damaged.view.sampleRate }))}
                  ariaLabel="Damaged waveform with dropouts marked"
                />
              </div>
            )}
          </Card>
          <DecodeResult report={damaged.report} view={damaged.view} {...(source?.originalSha ? { originalSha: source.originalSha } : {})} />
        </>
      )}
    </div>
  );
}
