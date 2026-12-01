import { cx } from '../lib/format';

/** SHA-256 comparison typed on the recovered file's J-card, with an ink stamp for the verdict. */
export function HashCompare({ expected, actual, original }: { expected: string; actual: string; original?: string }) {
  const match = expected === actual;
  const rows: Array<[string, string]> = [
    ['Stored in the recording', expected],
    ['Recomputed from recovered bytes', actual],
  ];
  if (original) rows.push(['Original file (this session)', original]);
  return (
    <div className="rounded-[3px] border border-ink/15 bg-paper-deep/50 p-3">
      <div className="mb-2 flex items-center justify-between gap-3">
        <span className="typed text-[11px] font-bold tracking-[0.14em] text-ink-soft uppercase">SHA-256 integrity</span>
        <span className={cx('stamp text-sm normal-case', match ? 'text-stamp-green' : 'text-rule')}>{match ? 'Match' : 'Mismatch'}</span>
      </div>
      <dl className="space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="grid gap-0.5 sm:grid-cols-[13rem_1fr] sm:gap-3">
            <dt className="typed text-xs text-ink-soft">{k}</dt>
            <dd className="font-mono text-[11px] break-all text-ink">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
