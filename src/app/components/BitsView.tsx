import type { SymbolPreview } from '../../codec/index';
import { cx } from '../lib/format';

/**
 * "See the bits": real samples around the first sync word the decoder locked onto, with the symbol
 * windows it sampled and the bit it decided for each. The sync word 0x1ACFFC1D is highlighted.
 */
export function BitsView({ preview, markHz, spaceHz }: { preview: SymbolPreview; markHz: number; spaceHz: number }) {
  const { samples, symbols, period, syncStart } = preview;
  const pxPerSample = 26 / period; // 26 px per symbol, so the whole sync word fits on a laptop screen
  const width = Math.ceil(samples.length * pxPerSample);
  const h = 120;
  const mid = 70;
  const amp = Math.max(1e-6, samples.reduce((m, s) => Math.max(m, Math.abs(s)), 0));
  let d = '';
  for (let i = 0; i < samples.length; i++) d += `${i === 0 ? 'M' : 'L'}${(i * pxPerSample).toFixed(1)} ${(mid - (samples[i]! / amp) * 38).toFixed(1)}`;

  return (
    <div>
      <div className="crt">
        <div className="scroll-quiet overflow-x-auto">
          <svg width={width} height={h} role="img" aria-label="Decoded symbols over the real waveform around the first sync word">
            {symbols.map((s, i) => {
              const x0 = (s.pos - period) * pxPerSample;
              const isSync = i >= syncStart && i < syncStart + 32;
              return (
                <g key={i}>
                  <rect
                    x={x0}
                    y={0}
                    width={period * pxPerSample}
                    height={h}
                    className={isSync ? 'fill-lamp/10' : i % 2 ? 'fill-white/[0.03]' : 'fill-transparent'}
                  />
                  <line x1={x0} x2={x0} y1={22} y2={h} className="stroke-phosphor/20" strokeWidth={0.6} />
                  <text
                    x={x0 + (period * pxPerSample) / 2}
                    y={15}
                    textAnchor="middle"
                    className={cx('font-mono', isSync ? 'fill-lamp' : 'fill-phosphor')}
                    fontSize="11"
                    fontWeight={isSync ? 700 : 500}
                  >
                    {s.bit}
                  </text>
                </g>
              );
            })}
            <path d={d} className="fill-none stroke-phosphor" strokeWidth={1.2} />
          </svg>
        </div>
      </div>
      <p className="mt-3 text-xs leading-relaxed text-silk-dim">
        Real samples from this recording. Each column is one symbol of {period.toFixed(2)} samples: a <span className="font-mono text-silk">1</span>{' '}
        is {markHz} Hz and a <span className="font-mono text-silk">0</span> is {spaceHz} Hz. The highlighted 32 bits are the sync word{' '}
        <span className="font-mono text-lamp">0x1ACFFC1D</span> that marks the start of a frame.
      </p>
    </div>
  );
}
