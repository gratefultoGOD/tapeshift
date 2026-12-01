/** Time-axis ticks for the waveform and spectrogram views. Bounded for any duration (Bug 1: a 0 s WAV froze the page). */

/** 1, 2 or 5 x 10^k at or above range / target. Always positive and finite (1 when the inputs make no sense). */
export function niceStep(range: number, target: number): number {
  const raw = range / Math.max(1, target);
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  let step = 10 * mag;
  for (const m of [1, 2, 5, 10]) {
    if (raw <= m * mag) {
      step = m * mag;
      break;
    }
  }
  return Number.isFinite(step) && step > 0 ? step : 1;
}

export interface Tick {
  sec: number;
  /** Position as a fraction of the duration (0..1). */
  frac: number;
  label: string;
}

/**
 * Ticks for a duration and a target tick count, with the views' original loop and label rule. Returns at most
 * target + 1 ticks; durations that are not finite and positive get none.
 */
export function timeTicks(durationSec: number, target: number): Tick[] {
  const n = Number.isFinite(target) ? Math.min(1000, Math.max(1, Math.floor(target))) : 1;
  if (!(Number.isFinite(durationSec) && durationSec > 0)) return [];
  const step = niceStep(durationSec, n);
  const ticks: Tick[] = [];
  for (let t = 0; t <= durationSec + 1e-9; t += step) {
    if (ticks.length === n + 1) return []; // only for durations far below one sample; real audio never gets here
    ticks.push({ sec: t, frac: t / durationSec, label: `${step < 1 ? t.toFixed(1) : Math.round(t)} s` });
  }
  return ticks;
}
