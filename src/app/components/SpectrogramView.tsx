import { useEffect } from 'react';
import type { Spectrogram } from '../../codec/index';
import { niceStep, useCanvas } from './useCanvas';

const LEFT = 44;
const BOTTOM = 18;

// Dark -> violet -> amber -> near-white colour ramp.
const STOPS: Array<[number, [number, number, number]]> = [
  [0, [12, 10, 9]],
  [0.35, [59, 29, 92]],
  [0.6, [190, 60, 70]],
  [0.82, [245, 158, 11]],
  [1, [254, 249, 195]],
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

/** STFT magnitude image with frequency (Hz) and time (s) axes and the profile tones marked. */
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
    ctx.font = '10px ui-sans-serif, system-ui, sans-serif';
    ctx.fillStyle = '#78716c';
    ctx.strokeStyle = 'rgba(120, 113, 108, 0.5)';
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
      ctx.strokeStyle = 'rgba(250, 250, 249, 0.35)';
      ctx.beginPath();
      ctx.moveTo(LEFT, py);
      ctx.lineTo(width, py);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(250, 250, 249, 0.75)';
      const tw = ctx.measureText(t.label).width;
      ctx.fillText(t.label, width - tw - 4, py - 3);
    }
    ctx.fillStyle = '#78716c';
    const step = niceStep(durationSec, Math.max(2, Math.floor(plotW / 90)));
    for (let s = 0; s <= durationSec + 1e-9; s += step) {
      const px = LEFT + (s / durationSec) * plotW;
      const label = `${step < 1 ? s.toFixed(1) : Math.round(s)} s`;
      const tw = ctx.measureText(label).width;
      ctx.fillText(label, Math.min(width - tw, Math.max(LEFT, px - tw / 2)), height - 4);
    }
  }, [width, spec, durationSec, tones, height, lut]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="relative w-full">
      <canvas ref={ref} role="img" aria-label={ariaLabel} />
    </div>
  );
}
