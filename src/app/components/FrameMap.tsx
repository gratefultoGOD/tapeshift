import { useState } from 'react';
import type { FrameReport, FrameStatus } from '../../codec/index';
import { cx } from '../lib/format';

export const STATUS_STYLE: Record<FrameStatus, { label: string; cell: string; dot: string; color: string }> = {
  clean: { label: 'Clean', cell: 'bg-emerald-500/80 border-emerald-400/60', dot: 'bg-emerald-500', color: 'rgba(16,185,129,0.85)' },
  corrected: { label: 'Corrected by Reed-Solomon', cell: 'bg-amber-400/85 border-amber-300/60', dot: 'bg-amber-400', color: 'rgba(251,191,36,0.9)' },
  rebuilt: { label: 'Rebuilt from parity frames', cell: 'bg-sky-500/80 border-sky-300/60', dot: 'bg-sky-500', color: 'rgba(14,165,233,0.85)' },
  lost: { label: 'Lost', cell: 'bg-transparent border-rose-400/80 border-dashed', dot: 'border border-rose-400', color: 'rgba(244,63,94,0.85)' },
};

function describe(f: FrameReport): string {
  const parts = [`Frame ${f.index} (${f.kind})`, STATUS_STYLE[f.status].label];
  if (f.correctedBytes) parts.push(`${f.correctedBytes} byte(s) corrected`);
  if (f.rawBitErrors !== undefined) parts.push(`${f.rawBitErrors} raw bit error(s)`);
  if (f.erasures) parts.push(`${f.erasures} erasure hint(s) used`);
  if (f.syncErrors !== undefined) parts.push(`sync word: ${f.syncErrors} bit error(s)`);
  if (f.viaPrediction) parts.push('sync word damaged, found at predicted position');
  if (f.snrDb !== undefined) parts.push(`SNR ≈ ${f.snrDb.toFixed(1)} dB (estimate)`);
  return parts.join(' · ');
}

export function FrameMap({ frames }: { frames: FrameReport[] }) {
  const [focus, setFocus] = useState<FrameReport | null>(null);
  if (frames.length === 0) return <p className="text-sm text-stone-500">No frames were identified.</p>;
  const counts = frames.reduce<Record<FrameStatus, number>>((a, f) => ({ ...a, [f.status]: a[f.status] + 1 }), {
    clean: 0,
    corrected: 0,
    rebuilt: 0,
    lost: 0,
  });
  return (
    <div>
      <div className="flex flex-wrap gap-1.5" role="list" aria-label="Frames by recovery status">
        {frames.map((f) => (
          <button
            key={f.index}
            type="button"
            role="listitem"
            aria-label={describe(f)}
            title={describe(f)}
            onMouseEnter={() => setFocus(f)}
            onFocus={() => setFocus(f)}
            onClick={() => setFocus(f)}
            className={cx(
              'relative size-5 rounded-[5px] border transition-transform hover:scale-125',
              STATUS_STYLE[f.status].cell,
              f.kind === 'parity' && 'rounded-full',
              focus?.index === f.index && 'ring-2 ring-stone-100 ring-offset-1 ring-offset-stone-900',
            )}
          />
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-stone-400">
        {(Object.keys(STATUS_STYLE) as FrameStatus[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={cx('size-2.5 rounded-sm', STATUS_STYLE[s].dot)} />
            {STATUS_STYLE[s].label} <span className="font-mono text-stone-500">{counts[s]}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm border border-stone-500" /> data frame
          <span className="ml-2 size-2.5 rounded-full border border-stone-500" /> parity frame
        </span>
      </div>
      <p className="mt-2 min-h-5 text-xs text-stone-300" aria-live="polite">
        {focus ? describe(focus) : 'Hover or focus a frame for details.'}
      </p>
    </div>
  );
}
