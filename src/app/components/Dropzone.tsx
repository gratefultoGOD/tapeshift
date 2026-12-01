import { useId, useRef, useState, type ReactNode } from 'react';
import { cx } from '../lib/format';
import { Button, Icon } from './ui';

/** The open cassette compartment: drop a file in, or press the key to pick one. */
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
        'well relative flex flex-col items-center justify-center border-2 border-dashed px-5 py-7 text-center transition-colors',
        over ? 'border-lamp bg-lamp/5' : 'border-white/10 hover:border-white/20',
        disabled && 'opacity-60',
      )}
    >
      <div className="mb-3 grid size-11 place-items-center rounded-full border border-black bg-shell-hi text-lamp shadow-[0_2px_0_#000]">
        <Icon name="eject" className="size-5" />
      </div>
      <label htmlFor={id} className="cursor-pointer text-sm font-semibold text-silk">
        {title}
      </label>
      {hint && <p className="mt-1 text-xs text-silk-dim">{hint}</p>}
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
      <Button size="sm" className="mt-4" disabled={disabled} onClick={() => input.current?.click()}>
        Choose file
      </Button>
      {children && <div className="mt-3 w-full">{children}</div>}
    </div>
  );
}
