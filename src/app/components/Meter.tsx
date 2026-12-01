import { useId, type Ref } from 'react';
import { cx } from '../lib/format';

const CX = 100;
const CY = 128;
const SWEEP = 50;

/** Needle angle in degrees (0 = straight up). Values outside the scale peg the needle; no value rests it left. */
export function meterAngle(min: number, max: number, value: number | undefined): number {
  if (value === undefined || !Number.isFinite(value) || !(max > min)) return -SWEEP - 3;
  const f = Math.max(0, Math.min(1, (value - min) / (max - min)));
  return -SWEEP + 2 * SWEEP * f;
}

const pt = (deg: number, r: number): [number, number] => {
  const a = (deg * Math.PI) / 180;
  return [CX + r * Math.sin(a), CY - r * Math.cos(a)];
};

function arc(from: number, to: number, r: number): string {
  const [x0, y0] = pt(from, r);
  const [x1, y1] = pt(to, r);
  return `M${x0.toFixed(2)} ${y0.toFixed(2)} A${r} ${r} 0 0 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
}

export interface MeterMark {
  value: number;
  label: string;
}

/**
 * Backlit moving-coil meter, drawn in SVG. It only ever shows a number that was measured or estimated by the codec;
 * `needleRef` lets a caller move the needle every animation frame without re-rendering React.
 */
export function Meter({
  min,
  max,
  value,
  ticks,
  labels,
  redFrom,
  redTo,
  marks = [],
  caption,
  readout,
  needleRef,
  ariaLabel,
  className,
}: {
  min: number;
  max: number;
  value?: number | undefined;
  ticks: number[];
  labels: number[];
  redFrom?: number;
  redTo?: number;
  marks?: MeterMark[];
  caption: string;
  readout?: string;
  needleRef?: Ref<SVGGElement>;
  ariaLabel: string;
  className?: string;
}) {
  const id = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const ang = (v: number) => meterAngle(min, max, v);
  const red = redFrom !== undefined || redTo !== undefined ? ([ang(redFrom ?? min), ang(redTo ?? max)] as const) : null;
  return (
    <svg viewBox="0 0 200 118" role="img" aria-label={ariaLabel} className={cx('block w-full rounded-[10px] shadow-[0_0_26px_rgba(255,176,74,0.22)]', className)}>
      <defs>
        <radialGradient id={`face${id}`} cx="50%" cy="100%" r="100%">
          <stop offset="0" stopColor="#fff6d6" />
          <stop offset="0.55" stopColor="#f5d389" />
          <stop offset="1" stopColor="#d4923a" />
        </radialGradient>
      </defs>
      <rect x="1" y="1" width="198" height="116" rx="10" fill="#0d0c0b" stroke="#000" />
      <rect x="7" y="7" width="186" height="98" rx="6" fill={`url(#face${id})`} />
      {red && <path d={arc(red[0], red[1], 94)} stroke="#b8261a" strokeWidth="5" fill="none" />}
      <path d={arc(-SWEEP, SWEEP, 91)} stroke="#2a1d0b" strokeWidth="1.1" fill="none" />
      {ticks.map((v) => {
        const major = labels.includes(v);
        const [x0, y0] = pt(ang(v), major ? 83 : 87);
        const [x1, y1] = pt(ang(v), 97);
        return <line key={`t${v}`} x1={x0} y1={y0} x2={x1} y2={y1} stroke="#2a1d0b" strokeWidth={major ? 1.4 : 0.8} />;
      })}
      {labels.map((v) => {
        const [x, y] = pt(ang(v), 73);
        return (
          <text key={`l${v}`} x={x} y={y + 3} textAnchor="middle" fontSize="9" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#2a1d0b">
            {v > 0 ? `+${v}` : v}
          </text>
        );
      })}
      {marks.map((m) => {
        const a = ang(m.value);
        const [tx, ty] = pt(a, 98);
        const [bx0, by0] = pt(a - 2.4, 106);
        const [bx1, by1] = pt(a + 2.4, 106);
        const [lx, ly] = pt(a, 112);
        return (
          <g key={`m${m.label}`}>
            <polygon points={`${tx},${ty} ${bx0},${by0} ${bx1},${by1}`} fill="#17482a" />
            <text x={lx} y={ly + 3} textAnchor="middle" fontSize="7" fontFamily="ui-monospace, monospace" fontWeight="700" fill="#17482a">
              {m.label}
            </text>
          </g>
        );
      })}
      <text x="100" y="91" textAnchor="middle" fontSize="9.5" fontWeight="800" letterSpacing="2" fill="#2a1d0b" fontFamily="ui-sans-serif, system-ui">
        {caption}
      </text>
      <g ref={needleRef} transform={`rotate(${meterAngle(min, max, value)} ${CX} ${CY})`}>
        <line x1={CX} y1={CY} x2={CX} y2={31} stroke="#141010" strokeWidth="1.5" strokeLinecap="round" />
      </g>
      <rect x="1" y="97" width="198" height="20" fill="#151311" />
      <path d="M7 7h186v26C142 21 58 21 7 33z" fill="#fff" opacity="0.14" />
      <circle cx="12" cy="107" r="2.3" fill="#6f685e" />
      <circle cx="188" cy="107" r="2.3" fill="#6f685e" />
      {readout && (
        <text x="100" y="111" textAnchor="middle" fontSize="9" fontFamily="ui-monospace, monospace" fontWeight="700" letterSpacing="1" fill="#ffb04a">
          {readout}
        </text>
      )}
    </svg>
  );
}
