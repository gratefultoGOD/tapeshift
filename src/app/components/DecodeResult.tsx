import { useEffect, useMemo, useState } from 'react';
import { PROFILES, type DecodeReport, type RecoveredFile } from '../../codec/index';
import type { SignalView } from '../../worker/protocol';
import { downloadBytes, formatBytes, formatMs, sha256Hex } from '../lib/format';
import { BitsView } from './BitsView';
import { FrameMap, STATUS_STYLE } from './FrameMap';
import { FilePreview } from './FilePreview';
import { HashCompare } from './HashCompare';
import { SpectrogramView } from './SpectrogramView';
import { Button, Card, Icon, InlineNote, Spinner, Stat } from './ui';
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
      <div className="flex items-start gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 p-4" role="status">
        <div className="grid size-9 shrink-0 place-items-center rounded-full bg-emerald-500 text-stone-950">
          <Icon name="check" className="size-5" />
        </div>
        <div>
          <div className="font-semibold text-emerald-100">Recovered and verified</div>
          <div className="mt-0.5 text-sm text-emerald-200/80">
            {report.file.name} · {formatBytes(report.file.bytes.length)} · SHA-256 matches the checksum carried in the audio.
            {repairs.length > 0 ? ` ${repairs.join('; ')}.` : ' No repairs were needed.'}
          </div>
        </div>
      </div>
    );
  }
  if (report.status === 'needs-password' || report.status === 'auth-failed') {
    const bad = report.status === 'auth-failed';
    return (
      <div className={`flex items-start gap-3 rounded-2xl border p-4 ${bad ? 'border-rose-500/30 bg-rose-500/10' : 'border-amber-500/30 bg-amber-500/10'}`} role="status">
        <div className={`grid size-9 shrink-0 place-items-center rounded-full ${bad ? 'bg-rose-500' : 'bg-amber-400'} text-stone-950`}>
          <Icon name="lock" className="size-5" />
        </div>
        <div>
          <div className="font-semibold text-stone-100">{bad ? 'Could not unlock' : 'Password protected'}</div>
          <div className="mt-0.5 text-sm text-stone-300">
            {bad
              ? 'Wrong password, or the protected data was altered. Nothing was decrypted.'
              : `All ${report.dataFrames} data frames were recovered. Enter the password to decrypt and verify the file.`}
          </div>
        </div>
      </div>
    );
  }
  return (
    <div className="flex items-start gap-3 rounded-2xl border border-rose-500/30 bg-rose-500/10 p-4" role="alert">
      <div className="grid size-9 shrink-0 place-items-center rounded-full bg-rose-500 text-white">
        <Icon name="x" className="size-5" />
      </div>
      <div>
        <div className="font-semibold text-rose-100">Not recovered</div>
        <div className="mt-0.5 text-sm text-rose-200/80">
          {report.error?.message}
          {report.error?.detail && report.error.detail !== report.error.message ? ` ${report.error.detail}` : ''}
          {report.dataFrames ? ` ${t.dataFramesAvailable} of ${report.dataFrames} data frames (${t.dataRecoveredPercent.toFixed(0)}%) were usable.` : ''}
        </div>
        <div className="mt-1 text-xs text-rose-200/60">No file is offered, because it could not be verified.</div>
      </div>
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
  const [hashed, setHashed] = useState<{ file: RecoveredFile; hex: string } | null>(null);
  const file = report.file;
  const profile = report.profile ? PROFILES[report.profile] : null;
  const t = report.totals;
  // Recompute SHA-256 independently in the UI thread; only show it for the file it belongs to.
  const actualSha = file && hashed?.file === file ? hashed.hex : null;

  useEffect(() => {
    if (!file) return;
    let live = true;
    void sha256Hex(file.bytes).then((hex) => live && setHashed({ file, hex }));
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

  return (
    <div className="space-y-4">
      <StatusBanner report={report} />

      {(report.status === 'needs-password' || report.status === 'auth-failed') && onUnlock && (
        <form
          className="flex flex-col gap-2 sm:flex-row"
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
            className="h-10 flex-1 rounded-xl border border-stone-700 bg-stone-950 px-3 text-sm text-stone-100 placeholder:text-stone-600"
          />
          <Button type="submit" variant="primary" disabled={!password || unlocking}>
            {unlocking ? <Spinner /> : <Icon name="lock" />} {unlocking ? 'Deriving key…' : 'Unlock'}
          </Button>
        </form>
      )}

      {file && showFile && (
        <Card
          title="Recovered file"
          actions={
            <Button variant="primary" size="sm" onClick={() => downloadBytes(file.bytes, file.name, file.mime)}>
              <Icon name="download" /> Download
            </Button>
          }
        >
          <div className="mb-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat label="Name" value={file.name} />
            <Stat label="Size" value={formatBytes(file.bytes.length)} />
            <Stat label="Type" value={file.mime} />
            <Stat label="Stored as" value={[file.compressed ? 'deflate' : 'raw', file.encrypted ? 'AES-GCM' : null].filter(Boolean).join(' + ')} />
          </div>
          <div className="grid gap-3 lg:grid-cols-2">
            <FilePreview bytes={file.bytes} mime={file.mime} name={file.name} />
            {actualSha && (
              <HashCompare
                expected={Array.from(file.sha256Expected, (b) => b.toString(16).padStart(2, '0')).join('')}
                actual={actualSha}
                {...(originalSha ? { original: originalSha } : {})}
              />
            )}
          </div>
        </Card>
      )}

      {report.wav && (
        <Card title="Signal and repair report">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
            <Stat label="Profile" value={profile ? `${profile.label} · ${profile.baud} Bd` : '-'} hint="auto-detected" />
            <Stat
              label="Input audio"
              value={`${(report.wav.sampleRate / 1000).toFixed(report.wav.sampleRate % 1000 ? 1 : 0)} kHz · ${report.wav.bitsPerSample}-bit`}
              hint={`${report.wav.channels} ch · ${report.wav.durationSec.toFixed(1)} s`}
            />
            <Stat
              label="Speed"
              value={report.speedRatio ? `${((report.speedRatio - 1) * 100).toFixed(2)} %` : '-'}
              hint={report.leaderHz ? `leader tone ${report.leaderHz.toFixed(1)} Hz` : 'no leader found'}
            />
            <Stat label="SNR (estimate)" value={report.snrDbEstimate !== undefined ? `${report.snrDbEstimate.toFixed(1)} dB` : '-'} hint="median over frames" />
            <Stat label="Frames" value={`${t.framesDecoded} / ${(report.dataFrames ?? 0) + (report.parityFrames ?? 0)} decoded`} hint={`${report.dataFrames ?? 0} data + ${report.parityFrames ?? 0} parity`} />
            <Stat label="Raw bit errors" value={ber !== null ? `${t.rawBitErrors.toLocaleString('en-US')}` : '-'} hint={ber !== null ? `BER ${ber.toExponential(1)} in decoded frames` : undefined} />
            <Stat label="Repairs" value={`${t.correctedBytes} bytes · ${t.framesRebuilt} rebuilt`} hint={`${t.framesLost} frame(s) lost`} />
            <Stat label="Decode time" value={formatMs(report.timings.totalMs)} hint={`demod ${formatMs(report.timings.demodMs)}`} />
          </div>
          {report.frames.length > 0 && (
            <div className="mt-5">
              <div className="label-caps mb-2">Frame map</div>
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
          <WaveformView
            peaks={view.peaks}
            durationSec={view.durationSec}
            segments={segments}
            ariaLabel="Waveform of the decoded recording with frame status above it"
          />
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
