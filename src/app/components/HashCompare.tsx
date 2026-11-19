import { cx } from '../lib/format';
import { Icon } from './ui';

export function HashCompare({ expected, actual, original }: { expected: string; actual: string; original?: string }) {
  const match = expected === actual;
  const rows: Array<[string, string]> = [
    ['Stored in the recording', expected],
    ['Recomputed from recovered bytes', actual],
  ];
  if (original) rows.push(['Original file (this session)', original]);
  return (
    <div className="rounded-xl border border-stone-800 bg-stone-950/40 p-3">
      <div className="mb-2 flex items-center justify-between">
        <span className="label-caps">SHA-256 integrity</span>
        <span className={cx('inline-flex items-center gap-1 text-xs font-semibold', match ? 'text-emerald-300' : 'text-rose-300')}>
          <Icon name={match ? 'check' : 'x'} className="size-3.5" />
          {match ? 'Match' : 'Mismatch'}
        </span>
      </div>
      <dl className="space-y-1.5">
        {rows.map(([k, v]) => (
          <div key={k} className="grid gap-0.5 sm:grid-cols-[13rem_1fr] sm:gap-3">
            <dt className="text-xs text-stone-500">{k}</dt>
            <dd className="font-mono text-[11px] break-all text-stone-300">{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
