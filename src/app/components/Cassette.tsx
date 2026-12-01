import { useId } from 'react';
import { cx } from '../lib/format';

/**
 * Original C-60 cassette illustration. The label is handwritten in ballpoint; the tape pack moves from the left hub
 * to the right hub as playback progresses, and the hubs turn while audio plays or a decode runs.
 */
export function Cassette({
  label,
  sublabel,
  spinning,
  progress = 0,
  stripe = 'red',
}: {
  label: string;
  sublabel?: string;
  spinning?: boolean;
  progress?: number;
  stripe?: 'red' | 'amber' | 'grey';
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const p = Math.max(0, Math.min(1, Number.isFinite(progress) ? progress : 0));
  const left = 9 + 13 * (1 - p);
  const right = 9 + 13 * p;
  const stripeColor = { red: '#b5432e', amber: '#d88a24', grey: '#6d665b' }[stripe];
  const title = label.length > 26 ? `${label.slice(0, 25)}…` : label;
  const hub = (cx0: number) => (
    <g className={cx('reel', spinning && 'spinning')}>
      <circle cx={cx0} cy="80" r="7.5" fill="#eee7d6" stroke="#000" strokeWidth="0.6" />
      {[0, 60, 120, 180, 240, 300].map((a) => (
        <rect key={a} x={cx0 - 1.1} y="73.2" width="2.2" height="3.6" rx="0.8" fill="#1c1a17" transform={`rotate(${a} ${cx0} 80)`} />
      ))}
      <circle cx={cx0} cy="80" r="2.6" fill="#1c1a17" />
    </g>
  );
  return (
    <svg viewBox="0 0 240 152" className="w-full max-w-[360px] drop-shadow-[0_14px_18px_rgba(0,0,0,0.6)]" role="img" aria-label={`Cassette labelled ${label}`}>
      <defs>
        <linearGradient id={`shell${id}`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#36322d" />
          <stop offset="1" stopColor="#141211" />
        </linearGradient>
        <radialGradient id={`pack${id}`}>
          <stop offset="0.35" stopColor="#3d2210" />
          <stop offset="1" stopColor="#6a3c1c" />
        </radialGradient>
        <clipPath id={`win${id}`}>
          <rect x="62" y="66" width="116" height="28" rx="14" />
        </clipPath>
      </defs>
      <rect x="2" y="2" width="236" height="148" rx="11" fill={`url(#shell${id})`} stroke="#000" strokeWidth="1.5" />
      <rect x="6.5" y="6.5" width="227" height="139" rx="8.5" fill="none" stroke="#fff" strokeOpacity="0.07" />
      {[
        [13, 13],
        [227, 13],
        [13, 139],
        [227, 139],
      ].map(([x, y]) => (
        <g key={`${x}-${y}`}>
          <circle cx={x} cy={y} r="3.4" fill="#7c756b" stroke="#000" strokeWidth="0.6" />
          <path d={`M${x! - 2} ${y}h4`} stroke="#2b2824" strokeWidth="1" />
        </g>
      ))}

      {/* Paper label */}
      <rect x="18" y="12" width="204" height="88" rx="4" fill="#efe5c9" />
      <path d="M18 16a4 4 0 0 1 4-4h196a4 4 0 0 1 4 4v12H18z" fill={stripeColor} />
      <rect x="24" y="15" width="12" height="10" rx="1.5" fill="#efe5c9" />
      <text x="30" y="23" textAnchor="middle" fontSize="8.5" fontWeight="800" fill="#261d14" fontFamily="ui-sans-serif, system-ui">
        A
      </text>
      <text x="42" y="23.5" fontSize="7" fontWeight="700" letterSpacing="1.6" fill="#f6efdf" fontFamily="ui-monospace, monospace">
        TAPESHIFT · DATA · C-60
      </text>
      <line x1="26" y1="47" x2="214" y2="47" stroke="#b7a684" strokeWidth="0.7" />
      <line x1="26" y1="60" x2="214" y2="60" stroke="#b7a684" strokeWidth="0.7" />
      <text x="27" y="44" fontSize="13.5" fill="#1f2a4a" fontFamily="'Segoe Print', 'Bradley Hand', 'Chalkboard SE', 'Marker Felt', cursive" transform="rotate(-1.2 27 44)">
        {title}
      </text>
      {sublabel && (
        <text x="27" y="57" fontSize="6.4" letterSpacing="0.6" fill="#6b5d47" fontFamily="ui-monospace, monospace">
          {sublabel}
        </text>
      )}

      {/* Window with the tape pack */}
      <rect x="58" y="62" width="124" height="36" rx="18" fill="#161412" stroke="#000" />
      <g clipPath={`url(#win${id})`}>
        <rect x="62" y="66" width="116" height="28" fill="#0a0908" />
        <circle cx="92" cy="80" r={left} fill={`url(#pack${id})`} />
        <circle cx="148" cy="80" r={right} fill={`url(#pack${id})`} />
        <path d="M64 94 L176 94" stroke="#4b2a14" strokeWidth="2" />
      </g>
      {hub(92)}
      {hub(148)}
      <rect x="112" y="72" width="16" height="16" rx="2" fill="#0d0c0b" stroke="#2b2824" strokeWidth="0.6" />
      <path d="M64 67h50l-12 26H64z" fill="#fff" opacity="0.05" />

      {/* Head opening */}
      <path d="M62 150l11-26h94l11 26z" fill="#1b1917" stroke="#000" strokeWidth="1" />
      {[98, 112, 128, 142].map((x) => (
        <circle key={x} cx={x} cy="139" r="3.1" fill="#0a0908" />
      ))}
      <rect x="80" y="134" width="8" height="8" rx="1" fill="#0a0908" />
      <rect x="152" y="134" width="8" height="8" rx="1" fill="#0a0908" />
    </svg>
  );
}
