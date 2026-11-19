import { useId, useRef, useState, type ReactNode } from 'react';
import { cx } from '../lib/format';
import { Icon } from './ui';

export function Dropzone({
  onFile,
  accept,
  title,
  hint,
  disabled,
  children,
}: {
  onFile: (file: File) => void;
  accept?: string;
  title: string;
  hint?: ReactNode;
  disabled?: boolean;
  children?: ReactNode;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const id = useId();
  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        if (!disabled) setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        const f = e.dataTransfer.files[0];
        if (f && !disabled) onFile(f);
      }}
      className={cx(
        'relative flex flex-col items-center justify-center rounded-2xl border-2 border-dashed px-6 py-8 text-center transition-colors',
        over ? 'border-amber-400 bg-amber-400/5' : 'border-stone-700 bg-stone-950/30 hover:border-stone-600',
        disabled && 'opacity-60',
      )}
    >
      <div className="mb-3 grid size-11 place-items-center rounded-full bg-stone-800 text-amber-300">
        <Icon name="upload" className="size-5" />
      </div>
      <label htmlFor={id} className="cursor-pointer text-sm font-semibold text-stone-100">
        {title}
      </label>
      {hint && <p className="mt-1 text-xs text-stone-500">{hint}</p>}
      <input
        id={id}
        ref={input}
        type="file"
        accept={accept}
        disabled={disabled}
        className="sr-only"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onFile(f);
          e.target.value = '';
        }}
      />
      <button
        type="button"
        disabled={disabled}
        onClick={() => input.current?.click()}
        className="mt-4 rounded-lg border border-stone-700 bg-stone-800 px-3 py-1.5 text-sm text-stone-100 hover:bg-stone-700"
      >
        Choose file
      </button>
      {children && <div className="mt-4 w-full">{children}</div>}
    </div>
  );
}
