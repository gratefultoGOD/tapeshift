import { useState } from 'react';
import type { FrameReport, FrameStatus } from '../../codec/index';
import { cx } from '../lib/format';
import { STATUS_STYLE, type FrameGlyph } from '../lib/frameStatus';

/** Filled cells carry a dark glyph; a lost frame is an empty, dashed plot with a red tombstone. */
const CELL: Record<FrameStatus, string> = {
  clean: 'border-phosphor bg-phosphor/85 text-void',
  corrected: 'border-lamp bg-lamp/90 text-void',
  rebuilt: 'border-ghost bg-ghost/90 text-void shadow-[0_0_10px_rgba(216,236,255,0.5)]',
  lost: 'border-dashed border-rec bg-transparent text-rec',
};

/** One shape per status (Bug 9): alive, stitched by Reed-Solomon, risen from parity, buried. */
export function FrameGlyphIcon({ glyph, className }: { glyph: FrameGlyph; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      className={cx('size-3.5 shrink-0', className)}
      data-glyph={glyph}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {glyph === 'check' && <path d="M3.5 8.5l3 3 6-7" />}
      {glyph === 'stitch' && <path d="M2 8.5h12M4.5 5.5v6M8 5.5v6M11.5 5.5v6" />}
      {glyph === 'ghost' && (
        <>
          <path d="M3.5 14V7.5a4.5 4.5 0 0 1 9 0V14l-1.5-1.2L9.5 14 8 12.8 6.5 14 5 12.8z" />
          <circle cx="6.4" cy="7.6" r="0.9" fill="currentColor" stroke="none" />
          <circle cx="9.6" cy="7.6" r="0.9" fill="currentColor" stroke="none" />
        </>
      )}
      {glyph === 'grave' && <path d="M4.5 14V6.5a3.5 3.5 0 0 1 7 0V14M8 6v4.5M6.2 7.8h3.6M2.5 14h11" />}
    </svg>
  );
}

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
  if (frames.length === 0) return <p className="text-sm text-silk-dim">No frames were identified.</p>;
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
            data-status={f.status}
            onMouseEnter={() => setFocus(f)}
            onFocus={() => setFocus(f)}
            onClick={() => setFocus(f)}
            className={cx(
              'grid size-6 place-items-center rounded-[5px] border transition-transform hover:scale-125',
              CELL[f.status],
              f.kind === 'parity' && 'rounded-full',
              focus?.index === f.index && 'ring-2 ring-silk ring-offset-2 ring-offset-shell',
            )}
          >
            <FrameGlyphIcon glyph={STATUS_STYLE[f.status].glyph} />
          </button>
        ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-5 gap-y-2 text-xs text-silk-dim" data-legend="">
        {(Object.keys(STATUS_STYLE) as FrameStatus[]).map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <span className={cx('grid size-5 place-items-center rounded-[4px] border', CELL[s])}>
              <FrameGlyphIcon glyph={STATUS_STYLE[s].glyph} className="size-3" />
            </span>
            <span className="text-silk">{STATUS_STYLE[s].label}</span>
            <span className="italic">({STATUS_STYLE[s].nickname})</span>
            <span className="font-mono">{counts[s]}</span>
          </span>
        ))}
        <span className="inline-flex items-center gap-1.5">
          <span className="size-3 rounded-[3px] border border-silk-dim" /> data frame
          <span className="ml-2 size-3 rounded-full border border-silk-dim" /> parity frame
        </span>
      </div>
      <p className="mt-2 min-h-5 text-xs text-silk" aria-live="polite">
        {focus ? describe(focus) : 'Hover or focus a frame for details.'}
      </p>
    </div>
  );
}
