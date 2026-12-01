import { useEffect } from 'react';
import type { Spectrogram } from '../../codec/index';
import { timeTicks } from '../lib/axis';
import { useCanvas } from './useCanvas';

const LEFT = 44;
const BOTTOM = 18;

// Black -> deep green -> phosphor green -> white-hot: how a P1 phosphor screen glows.
const STOPS: Array<[number, [number, number, number]]> = [
  [0, [2, 9, 5]],
  [0.35, [7, 46, 25]],
  [0.6, [30, 120, 68]],
  [0.82, [134, 247, 173]],
  [1, [238, 255, 242]],
];

const LUT = ramp();

function ramp(): Uint8ClampedArray {
  const lut = new Uint8ClampedArray(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255;
    let k = 0;
    while (k < STOPS.length - 2 && t > STOPS[k + 1]![0]) k++;
    const [t0, c0] = STOPS[k]!;
    const [t1, c1] = STOPS[k + 1]!;
    const f = (t - t0) / (t1 - t0);
    for (let j = 0; j < 3; j++) lut[i * 3 + j] = c0[j]! + (c1[j]! - c0[j]!) * f;
  }
  return lut;
}

/** STFT magnitude image ("the spectral view") with frequency (Hz) and time (s) axes and the profile tones marked. */
export function SpectrogramView({
  spec,
  durationSec,
  tones = [],
  height = 170,
  ariaLabel,
}: {
  spec: Spectrogram;
  durationSec: number;
  tones?: Array<{ hz: number; label: string }>;
  height?: number;
  ariaLabel: string;
}) {
  const { ref, width, getContext } = useCanvas(height);
  const lut = LUT;

  useEffect(() => {
    const ctx = getContext();
    if (!ctx) return;
    const plotW = width - LEFT;
    const plotH = height - BOTTOM - 4;
    ctx.clearRect(0, 0, width, height);
    if (plotW <= 10) return;
    const img = ctx.createImageData(spec.columns, spec.bins);
    for (let c = 0; c < spec.columns; c++) {
      for (let b = 0; b < spec.bins; b++) {
        const v = spec.data[c * spec.bins + b]!;
        const o = ((spec.bins - 1 - b) * spec.columns + c) * 4;
        img.data[o] = lut[v * 3]!;
        img.data[o + 1] = lut[v * 3 + 1]!;
        img.data[o + 2] = lut[v * 3 + 2]!;
        img.data[o + 3] = 255;
      }
    }
    const off = document.createElement('canvas');
    off.width = spec.columns;
    off.height = spec.bins;
    off.getContext('2d')!.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(off, LEFT, 4, plotW, plotH);

    const y = (hz: number) => 4 + plotH - (hz / spec.maxHz) * plotH;
    ctx.font = '10px ui-monospace, monospace';
    ctx.fillStyle = '#4f9e70';
    ctx.strokeStyle = 'rgba(134, 247, 173, 0.35)';
    for (let hz = 0; hz <= spec.maxHz; hz += 1000) {
      const py = Math.round(y(hz)) + 0.5;
      ctx.beginPath();
      ctx.moveTo(LEFT - 4, py);
      ctx.lineTo(LEFT, py);
      ctx.stroke();
      const label = hz === 0 ? '0 Hz' : `${hz / 1000} kHz`;
      ctx.fillText(label, LEFT - 6 - ctx.measureText(label).width, py + 3);
    }
    for (const t of tones) {
      if (t.hz > spec.maxHz) continue;
      const py = Math.round(y(t.hz)) + 0.5;
      ctx.setLineDash([3, 4]);
      ctx.strokeStyle = 'rgba(255, 176, 74, 0.6)';
      ctx.beginPath();
      ctx.moveTo(LEFT, py);
      ctx.lineTo(width, py);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#ffc77a';
      const tw = ctx.measureText(t.label).width;
      ctx.fillText(t.label, width - tw - 4, py - 3);
    }
    ctx.fillStyle = '#4f9e70';
    for (const tk of timeTicks(durationSec, Math.max(2, Math.floor(plotW / 90)))) {
      const px = LEFT + tk.frac * plotW;
      const tw = ctx.measureText(tk.label).width;
      ctx.fillText(tk.label, Math.min(width - tw, Math.max(LEFT, px - tw / 2)), height - 4);
    }
  }, [width, spec, durationSec, tones, height, lut]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="crt px-2.5 pt-2.5 pb-1">
      <div className="relative w-full">
        <canvas ref={ref} role="img" aria-label={ariaLabel} />
      </div>
    </div>
  );
}
