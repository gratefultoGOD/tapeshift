import { useEffect, useMemo, useState } from 'react';
import { PROFILES, type DecodeReport, type RecoveredFile } from '../../codec/index';
import type { SignalView } from '../../worker/protocol';
import { errorText } from '../lib/failures';
import { downloadBytes, formatBytes, formatMs, sha256Hex } from '../lib/format';
import { STATUS_STYLE } from '../lib/frameStatus';
import { MEASURED_NOISE_LIMIT_DB, speedSummary } from '../lib/speed';
import { BitsView } from './BitsView';
import { FilePreview } from './FilePreview';
import { FrameMap } from './FrameMap';
import { HashCompare } from './HashCompare';
import { Meter } from './Meter';
import { SpectrogramView } from './SpectrogramView';
import { Button, Card, Icon, InlineNote, Lamp, Spinner, Stat } from './ui';
import { WaveformView, type Segment } from './WaveformView';

function frameSegments(report: DecodeReport, sampleRate: number): Segment[] {
  const known = report.frames.filter((f) => f.startSample !== undefined && f.endSample !== undefined);
  if (known.length === 0) return [];
  const avg = known.reduce((a, f) => a + (f.endSample! - f.startSample!), 0) / known.length;
  return report.frames.map((f) => {
    let start = f.startSample;
    let end = f.endSample;
    if (start === undefined || end === undefined) {
      const ref = known.reduce((best, k) => (Math.abs(k.index - f.index) < Math.abs(best.index - f.index) ? k : best), known[0]!);
      start = ref.startSample! + (f.index - ref.index) * avg;
      end = start + avg;
    }
    return { startSec: start / sampleRate, endSec: end / sampleRate, color: STATUS_STYLE[f.status].color };
  });
}

export function StatusBanner({ report }: { report: DecodeReport }) {
  const t = report.totals;
  if (report.status === 'recovered' && report.file) {
    const repairs: string[] = [];
    if (t.correctedBytes > 0) repairs.push(`Reed-Solomon corrected ${t.correctedBytes} byte(s) in ${t.framesCorrected} frame(s)`);
    if (t.framesRebuilt > 0) repairs.push(`${t.framesRebuilt} frame(s) rebuilt from parity`);
    return (
      <div className="paper flex animate-materialize flex-wrap items-center justify-between gap-4 p-4 sm:p-5" role="status">
        <div className="min-w-0 flex-1">
          <div className="typed text-lg font-bold">Recovered and verified</div>
          <div className="typed mt-1 text-sm text-ink-soft">
            {report.file.name} · {formatBytes(report.file.bytes.length)} · SHA-256 matches the checksum carried in the audio.
            {repairs.length > 0 ? ` ${repairs.join('; ')}.` : ' No repairs were needed.'}
          </div>
        </div>
        <span className="stamp shrink-0 text-center text-xl text-stamp-green" aria-hidden="true">
          Verified
          <span className="block text-[10px] tracking-[0.22em]">SHA-256 OK</span>
        </span>
      </div>
    );
  }
  if (report.status === 'needs-password' || report.status === 'auth-failed') {
    const bad = report.status === 'auth-failed';
    return (
      <div className="deck flex items-start gap-3 p-4 sm:p-5" role="status">
        <span className="mt-1.5">
          <Lamp color={bad ? 'red' : 'amber'} blink={!bad} />
        </span>
        <div className="min-w-0">
          <div className="font-semibold text-silk">{bad ? 'Could not unlock' : 'Password protected'}</div>
          <div className="mt-0.5 text-sm text-silk-dim">
            {bad
              ? 'Wrong password, or the protected data was altered. Nothing was decrypted.'
              : `All ${report.dataFrames} data frames were recovered. Enter the password to decrypt and verify the file.`}
          </div>
        </div>
        <Icon name="lock" className="ml-auto size-5 text-lamp" />
      </div>
    );
  }
  return (
    <div className="paper flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5" role="alert">
      <div className="min-w-0 flex-1">
        <div className="typed text-lg font-bold">Not recovered</div>
        <div className="typed mt-1 text-sm text-ink-soft">
          {report.error?.message}
          {report.error?.detail && report.error.detail !== report.error.message ? ` ${report.error.detail}` : ''}
          {report.dataFrames ? ` ${t.dataFramesAvailable} of ${report.dataFrames} data frames (${t.dataRecoveredPercent.toFixed(0)}%) were usable.` : ''}
        </div>
        <div className="typed mt-1.5 text-xs text-ink-soft">No file is offered, because it could not be verified.</div>
      </div>
      <span className="stamp shrink-0 text-xl text-rule" aria-hidden="true">
        Unverified
      </span>
    </div>
  );
}

export function DecodeResult({
  report,
  view,
  onUnlock,
  unlocking,
  originalSha,
  showFile = true,
}: {
  report: DecodeReport;
  view: SignalView | null;
  onUnlock?: (password: string) => void;
  unlocking?: boolean;
  originalSha?: string;
  showFile?: boolean;
}) {
  const [password, setPassword] = useState('');
  const [hashed, setHashed] = useState<{ file: RecoveredFile; hex?: string; error?: string } | null>(null);
  const file = report.file;
  const profile = report.profile ? PROFILES[report.profile] : null;
  const t = report.totals;
  // Recompute SHA-256 independently in the UI thread; only show it for the file it belongs to.
  const mine = file && hashed?.file === file ? hashed : null;

  useEffect(() => {
    if (!file) return;
    let live = true;
    sha256Hex(file.bytes).then(
      (hex) => live && setHashed({ file, hex }),
      (e: unknown) => live && setHashed({ file, error: errorText(e, 'unknown error') }),
    );
    return () => {
      live = false;
    };
  }, [file]);

  const segments = useMemo(() => (view ? frameSegments(report, view.sampleRate) : []), [report, view]);
  const tones = profile
    ? [
        { hz: profile.spaceHz, label: `0 = ${profile.spaceHz} Hz` },
        { hz: profile.markHz, label: `1 = ${profile.markHz} Hz` },
      ]
    : [];
  const ber = t.bitsChecked > 0 ? t.rawBitErrors / t.bitsChecked : null;
  const speed = speedSummary(report);
  const snr = report.snrDbEstimate;
  const limit = report.profile ? MEASURED_NOISE_LIMIT_DB[report.profile] : undefined;

  return (
    <div className="space-y-5">
      <StatusBanner report={report} />

      {(report.status === 'needs-password' || report.status === 'auth-failed') && onUnlock && (
        <form
          className="flex flex-col gap-3 sm:flex-row sm:items-start"
          onSubmit={(e) => {
            e.preventDefault();
            if (password) onUnlock(password);
          }}
        >
          <label className="sr-only" htmlFor="unlock-pw">
            Password
          </label>
          <input
            id="unlock-pw"
            type="password"
            autoComplete="off"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="Password"
            className="well h-11 flex-1 px-3 font-mono text-sm text-silk placeholder:text-silk-dim/60"
          />
          <Button type="submit" variant="primary" disabled={!password || unlocking}>
            {unlocking ? <Spinner /> : <Icon name="lock" />} {unlocking ? 'Deriving key…' : 'Unlock'}
          </Button>
        </form>
      )}

      {file && showFile && (
        <Card
          tone="paper"
          title="Recovered file"
          actions={
            <Button variant="primary" size="sm" onClick={() => downloadBytes(file.bytes, file.name, file.mime)}>
              <Icon name="download" /> Download
            </Button>
          }
        >
          <div className="mb-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
            <Stat tone="paper" label="Name" value={file.name} />
            <Stat tone="paper" label="Size" value={formatBytes(file.bytes.length)} />
            <Stat tone="paper" label="Type" value={file.mime} />
            <Stat
              tone="paper"
              label="Stored as"
              value={[file.compressed ? 'deflate' : 'raw', file.encrypted ? 'AES-GCM' : null].filter(Boolean).join(' + ')}
            />
          </div>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            <FilePreview bytes={file.bytes} mime={file.mime} name={file.name} />
            {mine?.hex && (
              <HashCompare
                expected={Array.from(file.sha256Expected, (b) => b.toString(16).padStart(2, '0')).join('')}
                actual={mine.hex}
                {...(originalSha ? { original: originalSha } : {})}
              />
            )}
            {mine?.error && (
              <p className="typed text-sm text-rule">The independent SHA-256 could not be computed in this browser: {mine.error}</p>
            )}
          </div>
        </Card>
      )}

      {report.wav && (
        <Card title="Signal and repair report">
          <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_240px]">
            <div className="grid grid-cols-2 content-start gap-2 md:grid-cols-4">
              <Stat label="Profile" value={profile ? `${profile.label} · ${profile.baud} Bd` : '-'} hint="auto-detected" />
              <Stat
                label="Input audio"
                value={`${(report.wav.sampleRate / 1000).toFixed(report.wav.sampleRate % 1000 ? 1 : 0)} kHz · ${report.wav.bitsPerSample}-bit`}
                hint={`${report.wav.channels} ch · ${report.wav.durationSec.toFixed(1)} s`}
              />
              <Stat label="Speed" value={speed.value} hint={speed.hint} />
              <Stat label="SNR (estimate)" value={snr !== undefined ? `${snr.toFixed(1)} dB` : '-'} hint="median over frames" />
              <Stat
                label="Frames"
                value={`${t.framesDecoded} / ${(report.dataFrames ?? 0) + (report.parityFrames ?? 0)} decoded`}
                hint={`${report.dataFrames ?? 0} data + ${report.parityFrames ?? 0} parity`}
              />
              <Stat
                label="Raw bit errors"
                value={ber !== null ? `${t.rawBitErrors.toLocaleString('en-US')}` : '-'}
                hint={ber !== null ? `BER ${ber.toExponential(1)} in decoded frames` : undefined}
              />
              <Stat label="Repairs" value={`${t.correctedBytes} bytes · ${t.framesRebuilt} rebuilt`} hint={`${t.framesLost} frame(s) lost`} />
              <Stat label="Decode time" value={formatMs(report.timings.totalMs)} hint={`demod ${formatMs(report.timings.demodMs)}`} />
            </div>
            <figure className="mx-auto w-full max-w-[240px]">
              <Meter
                min={-10}
                max={30}
                value={snr}
                ticks={[-10, -5, 0, 5, 10, 15, 20, 25, 30]}
                labels={[-10, 0, 10, 20, 30]}
                {...(limit !== undefined ? { redFrom: -10, redTo: limit, marks: [{ value: limit, label: 'LIMIT' }] } : {})}
                caption="SNR · dB"
                readout={snr !== undefined ? `≈ ${snr.toFixed(1)} dB · ESTIMATE` : 'NO ESTIMATE'}
                ariaLabel={`Estimated signal-to-noise ratio: ${snr !== undefined ? `${snr.toFixed(1)} dB` : 'no estimate'}.${
                  limit !== undefined ? ` Measured recovery limit for this profile in simulated white noise: ${limit} dB.` : ''
                }`}
              />
              <figcaption className="mt-2 text-[11px] leading-snug text-silk-dim">
                Needle: SNR estimate. LIMIT: lowest SNR at which every simulated white-noise trial still recovered for this profile (measured,{' '}
                <span className="font-mono">npm run bench</span>).
              </figcaption>
            </figure>
          </div>
          {report.frames.length > 0 && (
            <div className="mt-6">
              <div className="silk mb-2">Frame map</div>
              <FrameMap frames={report.frames} />
            </div>
          )}
          {report.warnings.length > 0 && (
            <div className="mt-4 space-y-1.5">
              {report.warnings.map((w) => (
                <InlineNote key={w} tone="warn">
                  {w}
                </InlineNote>
              ))}
            </div>
          )}
        </Card>
      )}

      {view && (
        <Card title="What the decoder heard">
          <WaveformView peaks={view.peaks} durationSec={view.durationSec} segments={segments} ariaLabel="Waveform of the decoded recording with frame status above it" />
          <div className="mt-3">
            <SpectrogramView spec={view.spectrogram} durationSec={view.durationSec} tones={tones} ariaLabel="Spectrogram of the decoded recording" />
          </div>
        </Card>
      )}

      {report.preview && profile && (
        <Card title="See the bits">
          <BitsView preview={report.preview} markHz={profile.markHz} spaceHz={profile.spaceHz} />
        </Card>
      )}
    </div>
  );
}
