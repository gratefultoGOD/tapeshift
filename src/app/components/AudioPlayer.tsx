import { useEffect, useRef, useState } from 'react';
import { formatClock } from '../lib/format';
import { Icon } from './ui';

/**
 * Plays a WAV from memory. While playing, a Web Audio AnalyserNode drives a live oscilloscope of the
 * tones actually coming out of the speakers.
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
  const graph = useRef<{ ctx: AudioContext; analyser: AnalyserNode } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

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

  useEffect(() => () => void graph.current?.ctx.close(), []);

  useEffect(() => {
    onPlayingChange?.(playing);
    if (!playing || !graph.current) return;
    const { analyser } = graph.current;
    const buf = new Float32Array(analyser.fftSize);
    let raf = 0;
    const draw = () => {
      const c = scope.current;
      const g = c?.getContext('2d');
      if (c && g) {
        analyser.getFloatTimeDomainData(buf);
        const w = c.width;
        const h = c.height;
        g.clearRect(0, 0, w, h);
        g.strokeStyle = '#fcd34d';
        g.lineWidth = 1.5;
        g.beginPath();
        for (let i = 0; i < buf.length; i++) {
          const x = (i / (buf.length - 1)) * w;
          const y = h / 2 - buf[i]! * (h / 2) * 0.95;
          if (i === 0) g.moveTo(x, y);
          else g.lineTo(x, y);
        }
        g.stroke();
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [playing]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = async () => {
    const el = audio.current;
    if (!el) return;
    if (!graph.current) {
      try {
        const ctx = new AudioContext();
        const src = ctx.createMediaElementSource(el);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256; // ~5 ms at 48 kHz: a few tone cycles
        src.connect(analyser);
        analyser.connect(ctx.destination);
        graph.current = { ctx, analyser };
      } catch {
        // Playback still works without the scope.
      }
    }
    await graph.current?.ctx.resume();
    if (el.paused) await el.play();
    else el.pause();
  };

  return (
    <div className="flex items-center gap-3 rounded-xl border border-stone-800 bg-stone-950/50 p-2.5">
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
        onClick={toggle}
        aria-label={playing ? 'Pause' : 'Play recording'}
        className="grid size-10 shrink-0 place-items-center rounded-full bg-amber-400 text-stone-950 hover:bg-amber-300"
      >
        <Icon name={playing ? 'pause' : 'play'} className="size-4" />
      </button>
      <div className="font-mono text-xs whitespace-nowrap text-stone-400 tabular-nums">
        {formatClock(time)} / {formatClock(duration)}
      </div>
      <canvas ref={scope} width={240} height={36} className="ml-auto h-9 w-40 rounded-md bg-stone-900 sm:w-60" aria-label="Live oscilloscope of the playing audio" role="img" />
    </div>
  );
}
