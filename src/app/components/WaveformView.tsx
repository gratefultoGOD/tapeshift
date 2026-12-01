import { useEffect } from 'react';
import type { WaveformPeaks } from '../../codec/index';
import { timeTicks } from '../lib/axis';
import { useCanvas } from './useCanvas';

export interface Segment {
  startSec: number;
  endSec: number;
  color: string;
  label?: string;
}

const AXIS = 18;
const LANE = 10;

/**
 * Real waveform (min/max per column) traced in green phosphor, with a lane of coloured segments above it
 * (leader / data / parity frames, or decode status per frame) and a time axis in seconds.
 */
export function WaveformView({
  peaks,
  durationSec,
  segments = [],
  marks = [],
  playheadSec,
  onSeek,
  height = 132,
  ariaLabel,
}: {
  peaks: WaveformPeaks;
  durationSec: number;
  segments?: Segment[];
  marks?: Array<{ startSec: number; endSec: number }>;
  playheadSec?: number;
  onSeek?: (sec: number) => void;
  height?: number;
  ariaLabel: string;
}) {
  const { ref, width, getContext } = useCanvas(height);

  useEffect(() => {
    const ctx = getContext();
    if (!ctx) return;
    const w = width;
    const plotTop = segments.length ? LANE + 6 : 4;
    const plotH = height - AXIS - plotTop;
    const mid = plotTop + plotH / 2;
    const x = (sec: number) => (durationSec > 0 ? (sec / durationSec) * w : 0);
    const ticks = timeTicks(durationSec, Math.max(2, Math.floor(w / 90)));
    ctx.clearRect(0, 0, w, height);

    // Graticule
    ctx.fillStyle = 'rgba(134, 247, 173, 0.07)';
    for (const tk of ticks) ctx.fillRect(Math.round(tk.frac * w), plotTop, 1, plotH);
    for (const f of [0.25, 0.75]) ctx.fillRect(0, Math.round(plotTop + f * plotH), w, 1);

    for (const s of segments) {
      ctx.fillStyle = s.color;
      ctx.fillRect(x(s.startSec), 2, Math.max(1, x(s.endSec) - x(s.startSec) - 1), LANE);
    }
    for (const m of marks) {
      ctx.fillStyle = 'rgba(226, 65, 45, 0.24)';
      ctx.fillRect(x(m.startSec), plotTop, Math.max(2, x(m.endSec) - x(m.startSec)), plotH);
    }

    ctx.fillStyle = 'rgba(134, 247, 173, 0.22)';
    ctx.fillRect(0, Math.round(mid), w, 1);

    const cols = peaks.columns;
    const column = (px: number) => {
      const c0 = Math.floor((px / w) * cols);
      const c1 = Math.max(c0 + 1, Math.floor(((px + 1) / w) * cols));
      let lo = 0;
      let hi = 0;
      for (let c = c0; c < c1 && c < cols; c++) {
        lo = Math.min(lo, peaks.peaks[2 * c]!);
        hi = Math.max(hi, peaks.peaks[2 * c + 1]!);
      }
      return [mid - hi * (plotH / 2), mid - lo * (plotH / 2)] as const;
    };
    // Phosphor bloom, then the trace.
    ctx.fillStyle = 'rgba(134, 247, 173, 0.16)';
    for (let px = 0; px < w; px++) {
      const [y0, y1] = column(px);
      ctx.fillRect(px - 1, y0 - 2, 3, Math.max(1, y1 - y0) + 4);
    }
    const grad = ctx.createLinearGradient(0, plotTop, 0, plotTop + plotH);
    grad.addColorStop(0, 'rgba(134, 247, 173, 0.45)');
    grad.addColorStop(0.5, 'rgba(190, 255, 210, 0.95)');
    grad.addColorStop(1, 'rgba(134, 247, 173, 0.45)');
    ctx.fillStyle = grad;
    for (let px = 0; px < w; px++) {
      const [y0, y1] = column(px);
      ctx.fillRect(px, y0, 1, Math.max(1, y1 - y0));
    }

    // Time axis
    ctx.fillStyle = '#4f9e70';
    ctx.strokeStyle = 'rgba(134, 247, 173, 0.35)';
    ctx.font = '10px ui-monospace, monospace';
    for (const tk of ticks) {
      const px = Math.round(tk.frac * w) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, height - AXIS);
      ctx.lineTo(px, height - AXIS + 4);
      ctx.stroke();
      const tw = ctx.measureText(tk.label).width;
      ctx.fillText(tk.label, Math.min(w - tw, Math.max(0, px - tw / 2)), height - 4);
    }

    if (playheadSec !== undefined && playheadSec > 0) {
      ctx.fillStyle = '#ffb04a';
      ctx.fillRect(Math.round(x(playheadSec)), plotTop, 1.5, plotH);
    }
  }, [width, peaks, durationSec, segments, marks, playheadSec, height]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="crt px-2.5 pt-2.5 pb-1">
      <div className="relative w-full">
        <canvas
          ref={ref}
          role="img"
          aria-label={ariaLabel}
          className={onSeek ? 'cursor-crosshair' : undefined}
          onClick={(e) => {
            if (!onSeek || !(durationSec > 0)) return;
            const r = e.currentTarget.getBoundingClientRect();
            onSeek(((e.clientX - r.left) / r.width) * durationSec);
          }}
        />
      </div>
    </div>
  );
}
