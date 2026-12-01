import { useEffect, useMemo, useRef } from 'react';

const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/gif', 'image/webp']);
const TEXT_TYPES = /^(text\/[a-z0-9.+-]+|application\/(json|xml|javascript))$/;

/** Safe preview: raster images via <img> (no SVG/HTML rendering) and text as plain text. */
export function FilePreview({ bytes, mime, name }: { bytes: Uint8Array; mime: string; name: string }) {
  const isImage = IMAGE_TYPES.has(mime);
  const isText = TEXT_TYPES.test(mime) || /\.(txt|md|json|csv|log|ts|js|py|c|h|bas|asm)$/i.test(name);
  const img = useRef<HTMLImageElement>(null);

  useEffect(() => {
    const el = img.current;
    if (!isImage || !el) return;
    const u = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: mime }));
    el.src = u;
    return () => URL.revokeObjectURL(u);
  }, [bytes, mime, isImage]);

  const text = useMemo(() => {
    if (!isText) return null;
    const t = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, 4096));
    return bytes.length > 4096 ? `${t}\n…` : t;
  }, [bytes, isText]);

  if (isImage) {
    return (
      <div className="grid place-items-center rounded-[3px] border border-ink/20 bg-[conic-gradient(at_50%_50%,#d8cba5_25%,#e9dfc2_0_50%,#d8cba5_0_75%,#e9dfc2_0)] bg-[length:16px_16px] p-4">
        <img ref={img} alt={`Preview of ${name}`} className="max-h-48 w-48 [image-rendering:pixelated]" />
      </div>
    );
  }
  if (text !== null) {
    return (
      <pre className="typed max-h-56 overflow-auto rounded-[3px] border border-ink/15 bg-white/30 p-3 text-xs leading-relaxed whitespace-pre-wrap text-ink">
        {text}
      </pre>
    );
  }
  return <p className="typed text-sm text-ink-soft">No preview for this file type. Download it to open it.</p>;
}
