import { cx } from '../lib/format';
import { Button, Icon, Lamp } from './ui';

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
    <div className="deck mb-6 p-4 sm:p-5" role="region" aria-label="Guided demo">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="dymo">60-second demo</span>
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
      <ol className="mt-4 flex flex-wrap gap-2">
        {STEPS.map((s, i) => {
          const done = i < current || step === 'done';
          const now = i === current && step !== 'done';
          return (
            <li key={s.id} className={cx('well flex items-center gap-2 px-2.5 py-1.5 text-xs', now ? 'text-lamp' : done ? 'text-silk' : 'text-silk-dim')}>
              <Lamp color={done ? 'green' : 'amber'} on={done || now} blink={now} />
              <span className="font-mono">{i + 1}</span>
              {s.label}
              {done && <Icon name="check" className="size-3 text-phosphor" />}
            </li>
          );
        })}
      </ol>
      <p className="mt-3 text-sm text-silk" aria-live="polite">
        {hint[step]}
      </p>
    </div>
  );
}
