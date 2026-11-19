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
      <div className="grid place-items-center rounded-xl border border-stone-800 bg-[conic-gradient(at_50%_50%,#1c1917_25%,#292524_0_50%,#1c1917_0_75%,#292524_0)] bg-[length:16px_16px] p-4">
        <img ref={img} alt={`Preview of ${name}`} className="max-h-48 w-48 [image-rendering:pixelated]" />
      </div>
    );
  }
  if (text !== null) {
    return (
      <pre className="max-h-56 overflow-auto rounded-xl border border-stone-800 bg-stone-950/60 p-3 font-mono text-xs leading-relaxed whitespace-pre-wrap text-stone-300">
        {text}
      </pre>
    );
  }
  return <p className="text-sm text-stone-500">No preview for this file type. Download it to open it.</p>;
}
