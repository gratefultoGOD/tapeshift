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
import { errorText } from '../lib/failures';
import { cx, downloadBytes, formatBytes, formatDuration, formatMs, sha256Hex, shortHash, wavNameFor } from '../lib/format';
import { fetchSample, SAMPLE_FILES, type SampleFile } from '../lib/samples';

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

const LANE = { tone: 'rgba(154,146,130,0.6)', data: 'rgba(134,247,173,0.85)', parity: 'rgba(216,236,255,0.85)' };
const RING = 'ring-2 ring-lamp ring-offset-4 ring-offset-shell';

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
  const tooLarge = (name: string, size: number) =>
    `“${name}” is ${formatBytes(size)}. TapeShift stores files up to ${formatBytes(MAX_FILE_BYTES)} (about 3 minutes of audio).`;

  /** Returns true when the file was hashed and is ready to encode. */
  const load = async (bytes: Uint8Array, name: string, mime: string): Promise<boolean> => {
    setError(null);
    onResult(null, null);
    if (bytes.length > MAX_FILE_BYTES) {
      setSource(null);
      setError(tooLarge(name, bytes.length));
      return false;
    }
    try {
      setSource({ bytes, name, mime: mime || 'application/octet-stream', sha256: await sha256Hex(bytes) });
      return true;
    } catch (e) {
      setSource(null);
      setError(errorText(e, 'Could not compute the SHA-256 of this file.'));
      return false;
    }
  };

  const onFile = async (f: File) => {
    if (f.size > MAX_FILE_BYTES) {
      setSource(null);
      setError(tooLarge(f.name, f.size));
      return;
    }
    let bytes: Uint8Array;
    try {
      bytes = new Uint8Array(await f.arrayBuffer());
    } catch (e) {
      setSource(null);
      setError(`Could not read “${f.name}”: ${errorText(e, 'the browser refused to read it.')}`);
      return;
    }
    await load(bytes, f.name, f.type);
  };

  const loadSample = async (s: SampleFile) => {
    let bytes: Uint8Array;
    try {
      bytes = await fetchSample(s.path);
    } catch (e) {
      const m = errorText(e, '');
      setError(m.startsWith('Could not load') ? m : `Could not load ${s.name}${m ? `: ${m}` : '.'}`);
      return;
    }
    if (await load(bytes, s.name, s.mime)) onDemoEvent('loaded');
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
    if (first) segs.push({ startSec: 0.25, endSec: first.startSample / fs, color: LANE.tone, label: 'leader' });
    for (const f of result.frames) segs.push({ startSec: f.startSample / fs, endSec: f.endSample / fs, color: f.index < D ? LANE.data : LANE.parity });
    if (last) segs.push({ startSec: last.endSample / fs, endSec: result.view.durationSec - 0.25, color: LANE.tone });
    return segs;
  }, [result]);

  const p = PROFILES[profile];
  const busy = stage !== null;
  const inputClass = 'well mt-1.5 block h-10 w-full px-3 font-mono text-sm text-silk';

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="min-w-0 space-y-6">
        <Card title="1 · Choose a small file">
          <Dropzone
            onFile={(f) => void onFile(f)}
            title="Drop a file here"
            hint={`Any type, up to ${formatBytes(MAX_FILE_BYTES)}. It never leaves your browser.`}
            disabled={busy}
          >
            <div className={cx('flex flex-wrap items-center justify-center gap-2 rounded-xl p-1', highlight === 'load' && RING)}>
              <span className="text-xs text-silk-dim">or try a sample:</span>
              {SAMPLE_FILES.map((s) => (
                <Button key={s.id} size="sm" disabled={busy} onClick={() => void loadSample(s)}>
                  <Icon name="file" /> {s.name}
                </Button>
              ))}
            </div>
          </Dropzone>
          {error && (
            <div className="mt-4">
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
                      <span className="mt-1 block font-mono text-lamp">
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
              <div className="well space-y-3 p-3">
                <div className="grid gap-3 sm:grid-cols-2">
                  <label className="text-xs text-silk-dim">
                    Password
                    <input type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputClass} />
                  </label>
                  <label className="text-xs text-silk-dim">
                    Confirm
                    <input type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={inputClass} />
                  </label>
                </div>
                {pwProblem && (password || confirm) && <p className="text-xs text-lamp">{pwProblem}</p>}
                <p className="text-xs leading-relaxed text-silk-dim">
                  AES-256-GCM with a key from Argon2id ({DEFAULT_KDF.memoryKiB / 1024} MiB, {DEFAULT_KDF.iterations} passes). The filename and type are
                  encrypted too. There is no way to recover the file without the password.
                </p>
              </div>
            )}
          </div>
          <div className={cx('mt-6 rounded-xl', highlight === 'encode' && RING)}>
            <Button variant="rec" size="lg" className="w-full" disabled={!source || busy || !!pwProblem} onClick={() => void encode()}>
              {busy ? <Spinner /> : <span aria-hidden="true" className="inline-block size-3 rounded-full bg-[#fff4ee] shadow-[0_0_8px_#fff]" />}
              {busy ? (STAGE_TEXT[stage!] ?? 'Working…') : `Store to tape (${p.label})`}
            </Button>
          </div>
        </Card>
      </div>

      <div className="min-w-0 space-y-6">
        {!result ? (
          <Card>
            <div className="flex flex-col items-center gap-5 py-8 text-center">
              <div className="w-full max-w-[320px]">
                <Cassette label="Your file goes here" sublabel="2-FSK · 48 KHZ · 16-BIT · BLANK" stripe="grey" />
              </div>
              <p className="max-w-sm text-sm text-silk-dim">
                Pick a file and press <span className="text-silk">Store to tape</span>. TapeShift turns its bytes into a WAV of audible tones that you can
                play, keep, or record to cassette.
              </p>
            </div>
          </Card>
        ) : (
          <>
            <Card
              title="Recording ready"
              actions={
                <div className="flex flex-wrap items-center gap-2">
                  <Badge tone="good">{formatDuration(result.stats.durationSec)}</Badge>
                  {result.stats.encrypted && (
                    <Badge tone="warn">
                      <Icon name="lock" className="size-3" /> encrypted
                    </Badge>
                  )}
                  <div className={cx('rounded-xl', highlight === 'download' && RING)}>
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
                </div>
              }
            >
              <div className="flex flex-col items-center gap-5 xl:flex-row xl:items-center">
                <div className="w-full max-w-[250px] shrink-0">
                  <Cassette
                    label={result.stats.encrypted ? 'Protected recording' : result.name}
                    sublabel={`${PROFILES[result.stats.profile].label.toUpperCase()} · ${PROFILES[result.stats.profile].baud} BD · ${formatDuration(result.stats.durationSec)}`}
                    spinning={playing}
                    progress={time / result.stats.durationSec}
                  />
                </div>
                <div className="w-full min-w-0 space-y-2">
                  <AudioPlayer wav={result.wav} onTime={(t) => setTime(t)} seekTo={seek} onPlayingChange={setPlaying} />
                  <p className="text-xs leading-relaxed text-silk-dim">
                    Listen: a steady leader tone, then the warble of frames. The needle and the green scope follow the real audio as it plays.
                  </p>
                </div>
              </div>
              <div className="mt-6 space-y-2">
                <WaveformView
                  peaks={result.view.peaks}
                  durationSec={result.view.durationSec}
                  segments={segments}
                  playheadSec={time}
                  onSeek={(sec) => setSeek({ sec, nonce: Date.now() })}
                  ariaLabel="Waveform of the generated recording. Lane above: leader, data frames and parity frames."
                />
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-silk-dim">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-sm" style={{ background: LANE.tone }} /> leader / trailer tone
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-sm" style={{ background: LANE.data }} /> {result.stats.dataFrames} data frames
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="size-2 rounded-full" style={{ background: LANE.parity }} /> {result.stats.parityFrames} parity frames (they can raise any{' '}
                    {result.stats.parityFrames} lost frames)
                  </span>
                  <span>Click the waveform to seek.</span>
                </div>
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

            <Card tone="paper" title="Encoding report">
              <div className="grid grid-cols-2 gap-x-4 gap-y-4 md:grid-cols-4">
                <Stat tone="paper" label="Duration" value={formatDuration(result.stats.durationSec)} />
                <Stat tone="paper" label="Audio" value="48 kHz · 16-bit" hint="mono PCM WAV, fmt + data only" />
                <Stat tone="paper" label="Symbol rate" value={`${result.stats.baud} baud`} hint="gross, 1 bit per symbol" />
                <Stat tone="paper" label="File data rate" value={`${Math.round(result.stats.netBitsPerSecond)} bit/s`} hint="original bits ÷ duration" />
                <Stat
                  tone="paper"
                  label="Overhead"
                  value={Number.isFinite(result.stats.overheadRatio) ? `×${result.stats.overheadRatio.toFixed(2)}` : 'n/a'}
                  hint="on-air bits per file bit"
                />
                <Stat
                  tone="paper"
                  label="Frames"
                  value={`${result.stats.dataFrames} + ${result.stats.parityFrames}`}
                  hint={`data + parity · any ${result.stats.parityFrames} may be lost`}
                />
                <Stat tone="paper" label="WAV size" value={formatBytes(result.stats.wavBytes)} hint={`${result.stats.wavBytes.toLocaleString('en-US')} bytes`} />
                <Stat tone="paper" label="Encode time" value={formatMs(result.stats.encodeMs)} />
              </div>
              <p className="typed mt-4 text-xs leading-relaxed text-ink-soft">
                Container {formatBytes(result.stats.containerBytes)}:{' '}
                {result.stats.compressed
                  ? `deflate shrank ${formatBytes(result.stats.originalBytes)} to ${formatBytes(result.stats.storedBytes)}`
                  : 'data stored as-is (deflate would not make it smaller)'}
                . Each frame carries 128 bytes plus 32 Reed-Solomon parity bytes; the outer parity frames can rebuild any {result.stats.parityFrames}{' '}
                missing frames.
              </p>
            </Card>

            <InlineNote>
              <strong className="text-silk">Next:</strong> download the WAV, reload this page (or open it in another browser), and drop the file into{' '}
              <em>Recover from Tape</em>. You can also record it to a cassette with any audio recorder and digitise it later. Real cassette round trips have
              not been validated yet.
            </InlineNote>
          </>
        )}
      </div>
    </div>
  );
}
