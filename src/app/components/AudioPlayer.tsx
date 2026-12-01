import { useEffect, useRef, useState } from 'react';
import { errorText, isPlayInterruption } from '../lib/failures';
import { formatClock } from '../lib/format';
import { Meter, meterAngle } from './Meter';
import { Icon } from './ui';

/** 0 VU = -6 dBFS RMS, the level of a full-scale TapeShift recording (0.7 peak sine). */
const VU_OFFSET_DB = 6;
const VU_MIN = -20;
const VU_MAX = 3;

function Counter({ text, label }: { text: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-[3px]" role="img" aria-label={label}>
      {[...text].map((ch, i) =>
        /\d/.test(ch) ? (
          <span
            key={i}
            className="relative grid h-7 w-[18px] place-items-center rounded-[3px] border border-black bg-[linear-gradient(180deg,#050505,#1f1d1a_50%,#050505)] font-mono text-[15px] font-bold text-[#f3efe6] shadow-[inset_0_1px_2px_rgba(0,0,0,0.9)] after:absolute after:inset-x-0 after:top-1/2 after:h-px after:bg-black/80"
          >
            {ch}
          </span>
        ) : (
          <span key={i} className="font-mono text-sm font-bold text-silk-dim">
            {ch}
          </span>
        ),
      )}
    </span>
  );
}

/**
 * Plays a WAV from memory. While playing, a Web Audio AnalyserNode drives the backlit VU needle (real RMS level)
 * and a small phosphor scope of the tones actually coming out of the speakers.
 */
export function AudioPlayer({
  wav,
  onTime,
  seekTo,
  onPlayingChange,
}: {
  wav: Uint8Array;
  onTime?: (sec: number, duration: number) => void;
  seekTo?: { sec: number; nonce: number } | null;
  onPlayingChange?: (playing: boolean) => void;
}) {
  const audio = useRef<HTMLAudioElement>(null);
  const scope = useRef<HTMLCanvasElement>(null);
  const needle = useRef<SVGGElement>(null);
  const graph = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  // Keyed by the WAV it belongs to, so a new recording never shows an old error.
  const [playError, setPlayError] = useState<{ wav: Uint8Array; message: string } | null>(null);

  // The <audio> element is an external system: attach a fresh object URL per WAV and revoke it after.
  useEffect(() => {
    const el = audio.current;
    if (!el) return;
    const u = URL.createObjectURL(new Blob([wav as Uint8Array<ArrayBuffer>], { type: 'audio/wav' }));
    el.src = u;
    return () => {
      el.pause();
      el.removeAttribute('src');
      el.load();
      URL.revokeObjectURL(u);
    };
  }, [wav]);

  useEffect(() => {
    if (seekTo && audio.current) audio.current.currentTime = seekTo.sec;
  }, [seekTo]);

  useEffect(
    () => () => {
      graph.current?.ctx.close().catch(() => undefined);
    },
    [],
  );

  useEffect(() => {
    onPlayingChange?.(playing);
    const rest = `rotate(${meterAngle(VU_MIN, VU_MAX, undefined)} 100 128)`;
    const needleEl = needle.current;
    if (!playing || !graph.current) {
      needleEl?.setAttribute('transform', rest);
      return;
    }
    const { analyser } = graph.current;
    const buf = new Float32Array(analyser.fftSize);
    let level = VU_MIN - 3;
    let raf = 0;
    const draw = () => {
      analyser.getFloatTimeDomainData(buf);
      let sum = 0;
      for (let i = 0; i < buf.length; i++) sum += buf[i]! * buf[i]!;
      const rms = Math.sqrt(sum / buf.length);
      const vu = rms > 1e-6 ? 20 * Math.log10(rms) + VU_OFFSET_DB : VU_MIN - 3;
      level += (vu - level) * (vu > level ? 0.3 : 0.08); // quick attack, slow fall, like a VU movement
      needleEl?.setAttribute('transform', `rotate(${meterAngle(VU_MIN, VU_MAX, level)} 100 128)`);
      const c = scope.current;
      const g = c?.getContext('2d');
      if (c && g) {
        const n = Math.min(256, buf.length);
        const w = c.width;
        const h = c.height;
        g.clearRect(0, 0, w, h);
        g.lineWidth = 3;
        g.strokeStyle = 'rgba(134, 247, 173, 0.18)';
        const path = () => {
          g.beginPath();
          for (let i = 0; i < n; i++) {
            const x = (i / (n - 1)) * w;
            const y = h / 2 - buf[i]! * (h / 2) * 0.9;
            if (i === 0) g.moveTo(x, y);
            else g.lineTo(x, y);
          }
          g.stroke();
        };
        path();
        g.lineWidth = 1.2;
        g.strokeStyle = '#a8ffc6';
        path();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      needleEl?.setAttribute('transform', rest);
    };
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async () => {
    const el = audio.current;
    if (!el) return;
    setPlayError(null);
    if (!graph.current) {
      try {
        const ctx = new AudioContext();
        const src = ctx.createMediaElementSource(el);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 2048; // ~43 ms for the level; the scope shows the first 256 samples (a few tone cycles)
        src.connect(analyser);
        analyser.connect(ctx.destination);
        graph.current = { ctx, analyser };
      } catch {
        // Playback still works without the meter and scope.
      }
    }
    try {
      await graph.current?.ctx.resume();
      if (el.paused) await el.play();
      else el.pause();
    } catch (e) {
      if (!isPlayInterruption(e)) setPlayError({ wav, message: `Playback could not start: ${errorText(e, 'the browser refused to play this audio.')}` });
    }
  };

  return (
    <div>
      <div className="well flex flex-wrap items-center gap-x-4 gap-y-3 p-3">
        <audio
          ref={audio}
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onEmptied={() => {
            setTime(0);
            onTime?.(0, 0);
          }}
          onLoadedMetadata={(e) => setDuration(e.currentTarget.duration)}
          onTimeUpdate={(e) => {
            setTime(e.currentTarget.currentTime);
            onTime?.(e.currentTarget.currentTime, e.currentTarget.duration);
          }}
        />
        <button
          type="button"
          onClick={() => void toggle()}
          aria-label={playing ? 'Pause' : 'Play recording'}
          aria-pressed={playing}
          className="keycap keycap-lamp mb-1.5 grid size-12 shrink-0 place-items-center"
        >
          <Icon name={playing ? 'pause' : 'play'} className="size-5" />
        </button>
        <div className="min-w-0">
          <div className="silk mb-1">Tape counter</div>
          <div className="flex items-center gap-2">
            <Counter text={formatClock(time).padStart(5, '0')} label={`Position ${formatClock(time)}`} />
            <span className="font-mono text-xs text-silk-dim">/ {formatClock(duration)}</span>
          </div>
        </div>
        <div className="w-[136px] shrink-0">
          <Meter
            min={VU_MIN}
            max={VU_MAX}
            ticks={[-20, -10, -7, -5, -3, -2, -1, 0, 1, 2, 3]}
            labels={[-20, -10, -5, 0, 3]}
            redFrom={0}
            caption="VU"
            needleRef={needle}
            ariaLabel="Output level meter. 0 VU is the level of a full TapeShift recording."
          />
        </div>
        <div className="crt min-w-[120px] flex-1 overflow-hidden">
          <canvas ref={scope} width={240} height={56} className="block h-14 w-full" aria-label="Live oscilloscope of the playing audio" role="img" />
        </div>
      </div>
      {playError && playError.wav === wav && (
        <p role="alert" className="mt-2 text-sm text-[#ffb3a6]">
          {playError.message}
        </p>
      )}
    </div>
  );
}
