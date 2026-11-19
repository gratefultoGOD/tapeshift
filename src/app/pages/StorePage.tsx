import { useMemo, useState } from 'react';
import { DEFAULT_KDF, estimateEncoding, MAX_FILE_BYTES, PROFILES, type EncodingEstimate, type ProfileId } from '../../codec/index';
import type { EncodeResponse } from '../../worker/protocol';
import { AudioPlayer } from '../components/AudioPlayer';
import { Cassette } from '../components/Cassette';
import { Dropzone } from '../components/Dropzone';
import { SpectrogramView } from '../components/SpectrogramView';
import { Badge, Button, Card, Icon, InlineNote, Segmented, Spinner, Stat, Toggle } from '../components/ui';
import { WaveformView, type Segment } from '../components/WaveformView';
import { callCodec, CodecError, type Progress } from '../lib/codecClient';
import { downloadBytes, formatBytes, formatDuration, formatMs, sha256Hex, shortHash, wavNameFor } from '../lib/format';
import { fetchSample, SAMPLE_FILES } from '../lib/samples';

export interface SourceFile {
  bytes: Uint8Array;
  name: string;
  mime: string;
  sha256: string;
}

const STAGE_TEXT: Partial<Record<Progress, string>> = {
  kdf: 'Deriving key with Argon2id (64 MiB)…',
  encode: 'Building frames and modulating…',
  analyse: 'Drawing waveform and spectrogram…',
};

export function StorePage({
  result,
  onResult,
  onDemoEvent,
  highlight,
}: {
  result: EncodeResponse | null;
  onResult: (r: EncodeResponse | null, source: SourceFile | null) => void;
  onDemoEvent: (e: 'loaded' | 'encoded' | 'downloaded') => void;
  highlight?: 'load' | 'encode' | 'download' | null;
}) {
  const [source, setSource] = useState<SourceFile | null>(null);
  const [profile, setProfile] = useState<ProfileId>('reliable');
  const [protect, setProtect] = useState(false);
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [stage, setStage] = useState<Progress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [time, setTime] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [seek, setSeek] = useState<{ sec: number; nonce: number } | null>(null);

  const estimates = useMemo<EncodingEstimate[] | null>(() => {
    if (!source) return null;
    try {
      return estimateEncoding({ bytes: source.bytes, name: source.name, mime: source.mime }, protect);
    } catch {
      return null;
    }
  }, [source, protect]);
  const est = (id: ProfileId) => estimates?.find((e) => e.profile === id);

  const load = async (bytes: Uint8Array, name: string, mime: string) => {
    setError(null);
    onResult(null, null);
    if (bytes.length > MAX_FILE_BYTES) {
      setSource(null);
      setError(`“${name}” is ${formatBytes(bytes.length)}. TapeShift stores files up to ${formatBytes(MAX_FILE_BYTES)} (about 3 minutes of audio).`);
      return;
    }
    setSource({ bytes, name, mime: mime || 'application/octet-stream', sha256: await sha256Hex(bytes) });
  };

  const onFile = async (f: File) => {
    if (f.size > MAX_FILE_BYTES) {
      setSource(null);
      setError(`“${f.name}” is ${formatBytes(f.size)}. TapeShift stores files up to ${formatBytes(MAX_FILE_BYTES)} (about 3 minutes of audio).`);
      return;
    }
    await load(new Uint8Array(await f.arrayBuffer()), f.name, f.type);
  };

  const pwProblem = protect ? (password.length < 8 ? 'Use at least 8 characters.' : password !== confirm ? 'Passwords do not match.' : null) : null;

  const encode = async () => {
    if (!source || pwProblem) return;
    setError(null);
    setStage('encode');
    try {
      const r = await callCodec<EncodeResponse>(
        { op: 'encode', bytes: source.bytes, name: source.name, mime: source.mime, profile, ...(protect ? { password } : {}) },
        setStage,
      );
      onResult(r, source);
      setTime(0);
      onDemoEvent('encoded');
    } catch (e) {
      setError(e instanceof CodecError ? e.message : 'Encoding failed.');
    } finally {
      setStage(null);
    }
  };

  const segments = useMemo<Segment[]>(() => {
    if (!result) return [];
    const fs = result.stats.sampleRate;
    const D = result.stats.dataFrames;
    const first = result.frames[0];
    const last = result.frames[result.frames.length - 1];
    const segs: Segment[] = [];
    if (first) segs.push({ startSec: 0.25, endSec: first.startSample / fs, color: 'rgba(168,162,158,0.6)', label: 'leader' });
    for (const f of result.frames) {
      segs.push({ startSec: f.startSample / fs, endSec: f.endSample / fs, color: f.index < D ? 'rgba(45,212,191,0.8)' : 'rgba(167,139,250,0.85)' });
    }
    if (last) segs.push({ startSec: last.endSample / fs, endSec: result.view.durationSec - 0.25, color: 'rgba(168,162,158,0.6)' });
    return segs;
  }, [result]);

  const p = PROFILES[profile];
  const busy = stage !== null;

  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="space-y-5">
        <Card title="1 · Choose a small file">
          <Dropzone onFile={onFile} title="Drop a file here" hint={`Any type, up to ${formatBytes(MAX_FILE_BYTES)}. It never leaves your browser.`} disabled={busy}>
            <div className={`flex flex-wrap items-center justify-center gap-2 rounded-xl p-1 ${highlight === 'load' ? 'ring-2 ring-amber-400' : ''}`}>
              <span className="text-xs text-stone-500">or try a sample:</span>
              {SAMPLE_FILES.map((s) => (
                <Button
                  key={s.id}
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={async () => {
                    await load(await fetchSample(s.path), s.name, s.mime);
                    onDemoEvent('loaded');
                  }}
                >
                  <Icon name="file" /> {s.name}
                </Button>
              ))}
            </div>
          </Dropzone>
          {error && (
            <div className="mt-3">
              <InlineNote tone="bad">{error}</InlineNote>
            </div>
          )}
          {source && (
            <dl className="mt-4 grid grid-cols-2 gap-2">
              <Stat label="Name" value={source.name} />
              <Stat label="Size" value={formatBytes(source.bytes.length)} />
              <Stat label="Type" value={source.mime} />
              <Stat label="SHA-256" value={<span title={source.sha256}>{shortHash(source.sha256)}</span>} mono />
            </dl>
          )}
        </Card>

        <Card title="2 · Encoding options">
          <Segmented<ProfileId>
            label="Encoding profile"
            value={profile}
            onChange={setProfile}
            options={(['reliable', 'fast'] as const).map((id) => {
              const pr = PROFILES[id];
              const e = est(id);
              return {
                value: id,
                title: `${pr.label} · ${pr.baud} baud`,
                detail: (
                  <>
                    {pr.spaceHz} / {pr.markHz} Hz tones. {id === 'reliable' ? 'More noise margin; best for real tape.' : 'Half the time; needs a cleaner signal.'}
                    {e && (
                      <span className="mt-1 block font-mono text-stone-300">
                        {formatDuration(e.durationSec)} · {e.dataFrames}+{e.parityFrames} frames
                      </span>
                    )}
                  </>
                ),
              };
            })}
          />
          <div className="mt-5 space-y-3">
            <Toggle id="protect" checked={protect} onChange={setProtect} label="Password protection" />
            {protect && (
              <div className="space-y-2.5 rounded-xl border border-stone-800 bg-stone-950/40 p-3">
                <div className="grid gap-2 sm:grid-cols-2">
                  <label className="text-xs text-stone-400">
                    Password
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 text-sm text-stone-100"
                    />
                  </label>
                  <label className="text-xs text-stone-400">
                    Confirm
                    <input
                      type="password"
                      autoComplete="new-password"
                      value={confirm}
                      onChange={(e) => setConfirm(e.target.value)}
                      className="mt-1 h-9 w-full rounded-lg border border-stone-700 bg-stone-950 px-2.5 text-sm text-stone-100"
                    />
                  </label>
                </div>
                {pwProblem && (password || confirm) && <p className="text-xs text-amber-300">{pwProblem}</p>}
                <p className="text-xs leading-relaxed text-stone-500">
                  AES-256-GCM with a key from Argon2id ({DEFAULT_KDF.memoryKiB / 1024} MiB, {DEFAULT_KDF.iterations} passes). The filename and type are
                  encrypted too. There is no way to recover the file without the password.
                </p>
              </div>
            )}
          </div>
          <div className={`mt-5 rounded-xl ${highlight === 'encode' ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-stone-900' : ''}`}>
            <Button variant="primary" size="lg" className="w-full" disabled={!source || busy || !!pwProblem} onClick={encode}>
              {busy ? <Spinner /> : <Icon name="wave" />}
              {busy ? (STAGE_TEXT[stage!] ?? 'Working…') : `Store to tape (${p.label})`}
            </Button>
          </div>
        </Card>
      </div>

      <div className="space-y-5">
        {!result ? (
          <Card>
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <Cassette label="Your file goes here" sublabel="2-FSK · 48 kHz · 16-bit" />
              <p className="max-w-sm text-sm text-stone-400">
                Pick a file and press <span className="text-stone-200">Store to tape</span>. TapeShift turns its bytes into a WAV of audible tones that
                you can play, keep, or record to cassette.
              </p>
            </div>
          </Card>
        ) : (
          <>
            <Card
              title={
                <span className="flex items-center gap-2">
                  Recording ready <Badge tone="good">{formatDuration(result.stats.durationSec)}</Badge>
                  {result.stats.encrypted && (
                    <Badge tone="warn">
                      <Icon name="lock" className="size-3" /> encrypted
                    </Badge>
                  )}
                </span>
              }
              actions={
                <div className={`rounded-xl ${highlight === 'download' ? 'ring-2 ring-amber-400 ring-offset-2 ring-offset-stone-900' : ''}`}>
                  <Button
                    variant="primary"
                    size="sm"
                    onClick={() => {
                      downloadBytes(result.wav, wavNameFor(result.name), 'audio/wav');
                      onDemoEvent('downloaded');
                    }}
                  >
                    <Icon name="download" /> Download WAV
                  </Button>
                </div>
              }
            >
              <div className="flex flex-col items-center gap-4 sm:flex-row sm:items-center">
                <div className="w-full max-w-[260px] shrink-0">
                  <Cassette
                    label={result.stats.encrypted ? 'Protected recording' : result.name}
                    sublabel={`${PROFILES[result.stats.profile].label.toUpperCase()} · ${PROFILES[result.stats.profile].baud} BD · ${formatDuration(result.stats.durationSec)}`}
                    spinning={playing}
                    progress={time / result.stats.durationSec}
                  />
                </div>
                <div className="w-full min-w-0 space-y-2">
                  <AudioPlayer wav={result.wav} onTime={(t) => setTime(t)} seekTo={seek} onPlayingChange={setPlaying} />
                  <p className="text-xs leading-relaxed text-stone-500">
                    Listen: a steady leader tone, then the warble of frames. The live scope shows the real tones as they play.
                  </p>
                </div>
              </div>
              <div className="mt-5">
                <WaveformView
                  peaks={result.view.peaks}
                  durationSec={result.view.durationSec}
                  segments={segments}
                  playheadSec={time}
                  onSeek={(sec) => setSeek({ sec, nonce: Date.now() })}
                  ariaLabel="Waveform of the generated recording. Lane above: leader, data frames and parity frames."
                />
                <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-stone-500">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-sm bg-stone-400/60" /> leader / trailer tone
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-sm bg-teal-400/80" /> {result.stats.dataFrames} data frames
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-sm bg-violet-400/85" /> {result.stats.parityFrames} parity frames
                  </span>
                  <span>Click the waveform to seek.</span>
                </div>
              </div>
              <div className="mt-4">
                <SpectrogramView
                  spec={result.view.spectrogram}
                  durationSec={result.view.durationSec}
                  tones={[
                    { hz: PROFILES[result.stats.profile].spaceHz, label: `0 = ${PROFILES[result.stats.profile].spaceHz} Hz` },
                    { hz: PROFILES[result.stats.profile].markHz, label: `1 = ${PROFILES[result.stats.profile].markHz} Hz` },
                  ]}
                  ariaLabel="Spectrogram of the generated recording"
                />
              </div>
            </Card>

            <Card title="Encoding report">
              <div className="grid grid-cols-2 gap-2 md:grid-cols-4">
                <Stat label="Duration" value={formatDuration(result.stats.durationSec)} />
                <Stat label="Audio" value="48 kHz · 16-bit" hint="mono PCM WAV, fmt + data only" />
                <Stat label="Symbol rate" value={`${result.stats.baud} baud`} hint="gross, 1 bit per symbol" />
                <Stat label="File data rate" value={`${Math.round(result.stats.netBitsPerSecond)} bit/s`} hint="original bits ÷ duration" />
                <Stat
                  label="Overhead"
                  value={Number.isFinite(result.stats.overheadRatio) ? `×${result.stats.overheadRatio.toFixed(2)}` : 'n/a'}
                  hint="on-air bits per file bit"
                />
                <Stat
                  label="Frames"
                  value={`${result.stats.dataFrames} + ${result.stats.parityFrames}`}
                  hint={`data + parity · any ${result.stats.parityFrames} may be lost`}
                />
                <Stat label="WAV size" value={formatBytes(result.stats.wavBytes)} hint={`${result.stats.wavBytes.toLocaleString('en-US')} bytes`} />
                <Stat label="Encode time" value={formatMs(result.stats.encodeMs)} />
              </div>
              <p className="mt-3 text-xs text-stone-500">
                Container {formatBytes(result.stats.containerBytes)}:{' '}
                {result.stats.compressed
                  ? `deflate shrank ${formatBytes(result.stats.originalBytes)} to ${formatBytes(result.stats.storedBytes)}`
                  : 'data stored as-is (deflate would not make it smaller)'}
                . Each frame carries 128 bytes plus 32 Reed-Solomon parity bytes; the outer parity frames can rebuild any {result.stats.parityFrames} missing
                frames.
              </p>
            </Card>

            <InlineNote>
              <strong className="text-stone-200">Next:</strong> download the WAV, reload this page (or open it in another browser), and drop the file into{' '}
              <em>Recover from Tape</em>. You can also record it to a cassette with any audio recorder and digitise it later. Real cassette round trips have
              not been validated yet.
            </InlineNote>
          </>
        )}
      </div>
    </div>
  );
}
