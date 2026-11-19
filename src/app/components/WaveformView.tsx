import { useEffect } from 'react';
import type { WaveformPeaks } from '../../codec/index';
import { niceStep, useCanvas } from './useCanvas';

export interface Segment {
  startSec: number;
  endSec: number;
  color: string;
  label?: string;
}

const AXIS = 18;
const LANE = 10;

/**
 * Real waveform (min/max per column) with a lane of coloured segments above it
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
    const x = (sec: number) => (sec / durationSec) * w;
    ctx.clearRect(0, 0, w, height);

    for (const s of segments) {
      ctx.fillStyle = s.color;
      ctx.fillRect(x(s.startSec), 2, Math.max(1, x(s.endSec) - x(s.startSec) - 1), LANE);
    }
    for (const m of marks) {
      ctx.fillStyle = 'rgba(244, 63, 94, 0.18)';
      ctx.fillRect(x(m.startSec), plotTop, Math.max(2, x(m.endSec) - x(m.startSec)), plotH);
    }

    ctx.strokeStyle = 'rgba(120, 113, 108, 0.35)';
    ctx.beginPath();
    ctx.moveTo(0, mid + 0.5);
    ctx.lineTo(w, mid + 0.5);
    ctx.stroke();

    const cols = peaks.columns;
    // FSK has a constant envelope, so a full-opacity fill reads as a solid slab; a vertical gradient keeps it calm.
    const grad = ctx.createLinearGradient(0, plotTop, 0, plotTop + plotH);
    grad.addColorStop(0, 'rgba(252, 211, 77, 0.35)');
    grad.addColorStop(0.5, 'rgba(252, 211, 77, 0.85)');
    grad.addColorStop(1, 'rgba(252, 211, 77, 0.35)');
    ctx.fillStyle = grad;
    for (let px = 0; px < w; px++) {
      const c0 = Math.floor((px / w) * cols);
      const c1 = Math.max(c0 + 1, Math.floor(((px + 1) / w) * cols));
      let lo = 0;
      let hi = 0;
      for (let c = c0; c < c1 && c < cols; c++) {
        lo = Math.min(lo, peaks.peaks[2 * c]!);
        hi = Math.max(hi, peaks.peaks[2 * c + 1]!);
      }
      const y0 = mid - hi * (plotH / 2);
      const y1 = mid - lo * (plotH / 2);
      ctx.fillRect(px, y0, 1, Math.max(1, y1 - y0));
    }

    // Time axis
    ctx.fillStyle = '#78716c';
    ctx.strokeStyle = 'rgba(120, 113, 108, 0.5)';
    ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
    const step = niceStep(durationSec, Math.max(2, Math.floor(w / 90)));
    for (let t = 0; t <= durationSec + 1e-9; t += step) {
      const px = Math.round(x(t)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(px, height - AXIS);
      ctx.lineTo(px, height - AXIS + 4);
      ctx.stroke();
      const label = `${step < 1 ? t.toFixed(1) : Math.round(t)} s`;
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, Math.min(w - tw, Math.max(0, px - tw / 2)), height - 4);
    }

    if (playheadSec !== undefined && playheadSec > 0) {
      ctx.fillStyle = '#fafaf9';
      ctx.fillRect(Math.round(x(playheadSec)), plotTop, 1.5, plotH);
    }
  }, [width, peaks, durationSec, segments, marks, playheadSec, height]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative w-full">
      <canvas
        ref={ref}
        role="img"
        aria-label={ariaLabel}
        className={onSeek ? 'cursor-pointer' : undefined}
        onClick={(e) => {
          if (!onSeek) return;
          const r = e.currentTarget.getBoundingClientRect();
          onSeek(((e.clientX - r.left) / r.width) * durationSec);
        }}
      />
    </div>
  );
}
