import { Button, Icon } from './ui';
import { cx } from '../lib/format';

export type DemoStep = 'off' | 'load' | 'encode' | 'download' | 'reload' | 'recover' | 'done';

const STEPS: Array<{ id: Exclude<DemoStep, 'off'>; label: string }> = [
  { id: 'load', label: 'Load the sample note' },
  { id: 'encode', label: 'Store it to tape' },
  { id: 'download', label: 'Download the WAV' },
  { id: 'reload', label: 'Reload the page' },
  { id: 'recover', label: 'Recover from the WAV' },
  { id: 'done', label: 'Verified' },
];

export const DEMO_KEY = 'tapeshift.demoStep';

export function DemoGuide({ step, onReload, onExit }: { step: DemoStep; onReload: () => void; onExit: () => void }) {
  if (step === 'off') return null;
  const current = STEPS.findIndex((s) => s.id === step);
  const hint: Record<Exclude<DemoStep, 'off'>, string> = {
    load: 'Click “field-notes.txt” under the drop zone.',
    encode: 'Press “Store to tape”. The real encoder runs in a worker.',
    download: 'Press “Download WAV” and keep the file.',
    reload: 'Reload to wipe everything in memory. Only the downloaded WAV survives.',
    recover: 'Drop the WAV you downloaded into the highlighted area.',
    done: 'The file came back from sound alone, and its SHA-256 matches.',
  };
  return (
    <div className="card mb-5 border-amber-400/30 bg-amber-400/[0.04] p-4" role="region" aria-label="Guided demo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="text-sm font-semibold text-amber-100">60-second demo</div>
        <div className="flex gap-2">
          {step === 'reload' && (
            <Button size="sm" variant="primary" onClick={onReload}>
              <Icon name="refresh" /> Reload now
            </Button>
          )}
          <Button size="sm" variant="ghost" onClick={onExit}>
            {step === 'done' ? 'Close' : 'Exit demo'}
          </Button>
        </div>
      </div>
      <ol className="mt-3 flex flex-wrap gap-1.5">
        {STEPS.map((s, i) => (
          <li
            key={s.id}
            className={cx(
              'flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs',
              i < current && 'border-emerald-500/40 text-emerald-300',
              i === current && 'border-amber-400 bg-amber-400/15 text-amber-100',
              i > current && 'border-stone-800 text-stone-500',
            )}
          >
            {i < current || step === 'done' ? <Icon name="check" className="size-3" /> : <span className="font-mono">{i + 1}</span>}
            {s.label}
          </li>
        ))}
      </ol>
      <p className="mt-2 text-sm text-stone-300" aria-live="polite">
        {hint[step]}
      </p>
    </div>
  );
}
