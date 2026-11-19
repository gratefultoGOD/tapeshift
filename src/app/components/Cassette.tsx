import { cx } from '../lib/format';

/** Original cassette illustration. Reels spin while audio plays (disabled for reduced motion). */
export function Cassette({ label, sublabel, spinning, progress = 0 }: { label: string; sublabel?: string; spinning?: boolean; progress?: number }) {
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  // Tape moves from the left reel to the right reel as playback progresses.
  const left = 13 - 4 * p;
  const right = 9 + 4 * p;
  const reel = (cx0: number, r: number) => (
    <g>
      <circle cx={cx0} cy="70" r={r} className="fill-amber-900/70" />
      <g className={cx('reel', spinning && 'spinning')}>
        <circle cx={cx0} cy="70" r="7" className="fill-stone-200" />
        {[0, 60, 120, 180, 240, 300].map((a) => (
          <rect key={a} x={cx0 - 1} y="63.5" width="2" height="4" rx="1" className="fill-stone-700" transform={`rotate(${a} ${cx0} 70)`} />
        ))}
        <circle cx={cx0} cy="70" r="2.4" className="fill-stone-800" />
      </g>
    </g>
  );
  const title = label.length > 30 ? `${label.slice(0, 29)}…` : label;
  return (
    <svg viewBox="0 0 220 132" className="w-full max-w-[340px]" role="img" aria-label={`Cassette labelled ${label}`}>
      <rect x="2" y="2" width="216" height="128" rx="10" className="fill-stone-800 stroke-stone-600" strokeWidth="1.5" />
      <rect x="14" y="12" width="192" height="80" rx="6" className="fill-amber-100" />
      <rect x="14" y="12" width="192" height="13" rx="6" className="fill-amber-400" />
      <rect x="14" y="19" width="192" height="6" className="fill-amber-400" />
      <text x="24" y="22" className="fill-stone-900 font-mono" fontSize="7.5" fontWeight="700" letterSpacing="1.5">
        TAPESHIFT · SIDE A
      </text>
      <text x="24" y="37" className="fill-stone-900 font-sans" fontSize="10" fontWeight="600">
        {title}
      </text>
      {sublabel && (
        <text x="24" y="47" className="fill-stone-600 font-mono" fontSize="6.5">
          {sublabel}
        </text>
      )}
      <rect x="50" y="54" width="120" height="32" rx="16" className="fill-stone-900" />
      {reel(78, left)}
      {reel(142, right)}
      <rect x="99" y="62" width="22" height="16" rx="2" className="fill-stone-950/80" />
      <path d="M58 130l10-22h84l10 22" className="fill-stone-700 stroke-stone-600" strokeWidth="1" />
      {[80, 100, 120, 140].map((x) => (
        <circle key={x} cx={x} cy="120" r="3" className="fill-stone-900" />
      ))}
    </svg>
  );
}
