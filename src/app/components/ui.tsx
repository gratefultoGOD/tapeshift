import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { cx } from '../lib/format';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'rec';
export type Tone = 'deck' | 'paper' | 'crt';

/** Transport-style keys: dark caps by default, an amber lamp cap for the main action, a red REC cap. */
export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: 'sm' | 'md' | 'lg' }) {
  const ghost = variant === 'ghost';
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-2 font-semibold whitespace-nowrap select-none disabled:cursor-not-allowed disabled:opacity-50',
        !ghost && 'keycap mb-1.5',
        variant === 'primary' && 'keycap-lamp',
        (variant === 'rec' || variant === 'danger') && 'keycap-rec',
        ghost && 'rounded-lg text-silk-dim transition-colors hover:bg-white/5 hover:text-silk',
        size === 'sm' && 'h-8 px-3 text-[13px]',
        size === 'md' && 'h-10 px-4 text-sm',
        size === 'lg' && 'h-14 px-6 text-base tracking-wide',
        className,
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/** A panel of the costume: black deck plastic, a paper J-card, or a phosphor screen. */
export function Card({
  title,
  actions,
  children,
  className,
  tone = 'deck',
}: {
  title?: ReactNode;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
  tone?: Tone;
}) {
  return (
    <section className={cx(tone === 'paper' ? 'paper p-5 sm:p-6' : tone === 'crt' ? 'crt p-4' : 'deck p-5 sm:p-6', className)}>
      {(title || actions) && (
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          {title && <h2 className="min-w-0">{tone === 'deck' ? <span className="dymo">{title}</span> : <PaperTitle tone={tone}>{title}</PaperTitle>}</h2>}
          {actions}
        </header>
      )}
      {children}
    </section>
  );
}

function PaperTitle({ tone, children }: { tone: Tone; children: ReactNode }) {
  return tone === 'paper' ? (
    <span className="typed block border-b-[3px] border-double border-rule pb-1 text-[15px] font-bold tracking-[0.12em] text-ink uppercase">{children}</span>
  ) : (
    <span className="font-mono text-[11px] font-semibold tracking-[0.2em] text-phosphor-dim uppercase">{children}</span>
  );
}

/** A readout: silkscreened caption over a value, in a recessed well (deck) or typed on the J-card (paper). */
export function Stat({ label, value, hint, mono, tone = 'deck' }: { label: string; value: ReactNode; hint?: ReactNode; mono?: boolean; tone?: Tone }) {
  if (tone === 'paper') {
    return (
      <div className="min-w-0">
        <div className="typed text-[11px] font-bold tracking-[0.14em] text-ink-soft uppercase">{label}</div>
        <div className={cx('typed mt-0.5 truncate text-[15px] font-bold text-ink', mono && 'text-[13px]')}>{value}</div>
        {hint && <div className="typed mt-0.5 text-xs text-ink-soft">{hint}</div>}
      </div>
    );
  }
  return (
    <div className="well min-w-0 px-3 py-2.5">
      <div className="silk">{label}</div>
      <div className={cx('mt-1 truncate font-mono text-[15px] font-medium text-silk', mono && 'text-[13px]')}>{value}</div>
      {hint && <div className="mt-0.5 text-xs text-silk-dim">{hint}</div>}
    </div>
  );
}

export function Badge({ tone = 'neutral', children }: { tone?: 'neutral' | 'good' | 'warn' | 'bad' | 'info' | 'accent'; children: ReactNode }) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-[4px] border px-1.5 py-0.5 font-mono text-[11px] font-semibold tracking-wider whitespace-nowrap uppercase',
        tone === 'neutral' && 'border-white/10 bg-shell-hi text-silk-dim',
        tone === 'good' && 'border-phosphor/30 bg-phosphor/10 text-phosphor',
        tone === 'warn' && 'border-lamp/35 bg-lamp/10 text-lamp',
        tone === 'bad' && 'border-rec/40 bg-rec/10 text-[#ff8d7a]',
        tone === 'info' && 'border-ghost/30 bg-ghost/10 text-ghost',
        tone === 'accent' && 'border-black bg-lamp text-[#2a1a07]',
      )}
    >
      {children}
    </span>
  );
}

/** Indicator lamp. `on` lights it in its colour; `blink` makes an incandescent flicker (off for reduced motion). */
export function Lamp({ color = 'amber', on = true, blink, className }: { color?: 'amber' | 'red' | 'green' | 'ghost'; on?: boolean; blink?: boolean; className?: string }) {
  const lit = { amber: '#ffb04a', red: '#ff4b33', green: '#86f7ad', ghost: '#d8ecff' }[color];
  return (
    <span
      aria-hidden="true"
      className={cx('inline-block size-2.5 shrink-0 rounded-full border border-black/70', blink && on && 'animate-flicker', className)}
      style={
        on
          ? { background: `radial-gradient(circle at 35% 30%, #fff 0 12%, ${lit} 45%, ${lit}aa 100%)`, boxShadow: `0 0 8px 1px ${lit}88` }
          : { background: 'radial-gradient(circle at 35% 30%, #4a453e, #191715)' }
      }
    />
  );
}

/** Selector plates: one latched key per option, with a lamp that lights on the chosen one. */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
}: {
  value: T;
  onChange: (v: T) => void;
  options: Array<{ value: T; title: string; detail?: ReactNode }>;
  label: string;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="grid gap-3 sm:grid-cols-2">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <button key={o.value} type="button" role="radio" aria-checked={active} onClick={() => onChange(o.value)} className="keycap mb-1.5 px-3.5 py-3 text-left">
            <div className="flex items-center gap-2">
              <Lamp color="amber" on={active} />
              <span className="text-sm font-semibold tracking-wide text-silk">{o.title}</span>
            </div>
            {o.detail && <div className="mt-1.5 pl-[18px] text-xs leading-relaxed text-silk-dim">{o.detail}</div>}
          </button>
        );
      })}
    </div>
  );
}

/** Slide switch with a lamp, like the deck's lock switch. */
export function Toggle({ checked, onChange, label, id }: { checked: boolean; onChange: (v: boolean) => void; label: ReactNode; id: string }) {
  return (
    <label htmlFor={id} className="flex cursor-pointer items-center gap-3 select-none">
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className="well relative h-7 w-12 shrink-0 rounded-md"
      >
        {/* left-0 matters: without it a button centres its absolute child, so the knob started in the middle. */}
        <span
          data-knob=""
          className={cx(
            'absolute top-1 left-0 h-5 w-5 rounded-[3px] border border-black transition-transform',
            'bg-[linear-gradient(180deg,#e0d8c6,#8a8478_48%,#2c2925_49%,#2c2925_52%,#8a8478_53%,#c5bead)] shadow-[0_2px_3px_rgba(0,0,0,0.7)]',
            checked ? 'translate-x-6' : 'translate-x-1',
          )}
        />
      </button>
      <Lamp color="red" on={checked} />
      <span className="text-sm text-silk">{label}</span>
    </label>
  );
}

/** A tiny cassette reel turning: the "working" indicator. */
export function Spinner({ className }: { className?: string }) {
  return (
    <svg className={cx('size-4 shrink-0 animate-spin [animation-duration:1.4s]', className)} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="10" fill="none" stroke="currentColor" strokeWidth="2" opacity="0.9" />
      {[0, 120, 240].map((a) => (
        <circle key={a} cx="12" cy="5.6" r="2.3" fill="currentColor" transform={`rotate(${a} 12 12)`} />
      ))}
      <circle cx="12" cy="12" r="2" fill="currentColor" />
    </svg>
  );
}

const paths: Record<string, ReactNode> = {
  check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
  x: <path d="M6 6l12 12M18 6L6 18" />,
  alert: (
    <>
      <path d="M12 3l9.5 17h-19L12 3z" />
      <path d="M12 10v4M12 17.5v.01" />
    </>
  ),
  download: <path d="M12 4v11m0 0l-4.5-4.5M12 15l4.5-4.5M4 19.5h16" />,
  upload: <path d="M12 16V5m0 0L7.5 9.5M12 5l4.5 4.5M4 19.5h16" />,
  play: <path d="M8 5.5v13l10.5-6.5L8 5.5z" fill="currentColor" />,
  pause: <path d="M8 5v14M16 5v14" strokeWidth="3" />,
  rec: <circle cx="12" cy="12" r="6" fill="currentColor" stroke="none" />,
  eject: <path d="M5 15h14L12 6 5 15zM5 19h14" fill="currentColor" />,
  warp: <path d="M2.5 12c2-5 3.5-5 5 0s3 5 4.5 0 3-6 4.5-1 3.5 4 5 1" />,
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10" rx="2" />
      <path d="M8 10.5V7.5a4 4 0 0 1 8 0v3" />
    </>
  ),
  wave: <path d="M3 12h2l2-6 3 12 3-9 2 6 2-3h4" />,
  refresh: <path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3M19.5 4.5v3.5H16" />,
  info: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 11v5M12 8v.01" />
    </>
  ),
  shield: <path d="M12 3l7.5 3v5.5c0 4.6-3.2 8.3-7.5 9.5-4.3-1.2-7.5-4.9-7.5-9.5V6L12 3z" />,
  file: (
    <>
      <path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8l-5-5z" />
      <path d="M14 3v5h5" />
    </>
  ),
  flask: <path d="M9 3h6M10 3v6L4.5 18.5A1.7 1.7 0 0 0 6 21h12a1.7 1.7 0 0 0 1.5-2.5L14 9V3" />,
  arrow: <path d="M5 12h14m-5-5l5 5-5 5" />,
  dot: <circle cx="12" cy="12" r="4" fill="currentColor" stroke="none" />,
  minus: <path d="M6 12h12" />,
  cassette: (
    <>
      <rect x="2.5" y="5" width="19" height="14" rx="2" />
      <circle cx="8.5" cy="11" r="2" />
      <circle cx="15.5" cy="11" r="2" />
      <path d="M7 19l1.5-3h7L17 19" />
    </>
  ),
};

export function Icon({ name, className }: { name: keyof typeof paths | string; className?: string }) {
  return (
    <svg
      className={cx('size-4 shrink-0', className)}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

export function InlineNote({ children, tone = 'neutral' }: { children: ReactNode; tone?: 'neutral' | 'warn' | 'bad' | 'good' }) {
  return (
    <div
      className={cx(
        'flex gap-2.5 rounded-lg border px-3.5 py-3 text-sm leading-relaxed',
        tone === 'neutral' && 'border-white/8 bg-black/25 text-silk-dim',
        tone === 'warn' && 'border-lamp/30 bg-lamp/[0.07] text-[#ffd59a]',
        tone === 'bad' && 'border-rec/40 bg-rec/[0.09] text-[#ffb3a6]',
        tone === 'good' && 'border-phosphor/30 bg-phosphor/[0.06] text-phosphor',
      )}
    >
      <Icon name={tone === 'bad' || tone === 'warn' ? 'alert' : tone === 'good' ? 'check' : 'info'} className="mt-0.5" />
      <div className="min-w-0">{children}</div>
    </div>
  );
}
