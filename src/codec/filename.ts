import { MAX_MIME_BYTES, MAX_NAME_BYTES } from './profiles';

export const FALLBACK_NAME = 'recovered.bin';

const RESERVED_WINDOWS = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\..*)?$/i;
const encoder = new TextEncoder();

/** Truncate a string to at most maxBytes of UTF-8 without splitting a code point. */
function truncateUtf8(s: string, maxBytes: number): string {
  if (encoder.encode(s).length <= maxBytes) return s;
  let out = '';
  let used = 0;
  for (const ch of s) {
    const n = encoder.encode(ch).length;
    if (used + n > maxBytes) break;
    out += ch;
    used += n;
  }
  return out;
}

/**
 * Make an untrusted filename safe to offer for download on any OS:
 * keep only the last path component, drop control/bidi characters, replace reserved characters,
 * trim dots/spaces, avoid Windows device names and cap the UTF-8 length (keeping the extension).
 */
export function sanitizeFilename(input: string): string {
  let name = String(input ?? '').normalize('NFC');
  const parts = name.split(/[\\/]+/);
  name = parts[parts.length - 1] ?? '';
  // Control chars, DEL, C1 controls, bidi overrides/isolates, zero-width joiners used for spoofing.
  // eslint-disable-next-line no-control-regex
  name = name.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g, '');
  name = name.replace(/[<>:"|?*]/g, '_');
  name = name.replace(/^[\s.]+|[\s.]+$/g, '');
  if (RESERVED_WINDOWS.test(name)) name = `_${name}`;

  if (encoder.encode(name).length > MAX_NAME_BYTES) {
    const dot = name.lastIndexOf('.');
    const ext = dot > 0 && name.length - dot <= 16 ? name.slice(dot) : '';
    const base = ext ? name.slice(0, dot) : name;
    name = truncateUtf8(base, MAX_NAME_BYTES - encoder.encode(ext).length) + ext;
    name = name.replace(/^[\s.]+|[\s.]+$/g, '');
  }
  return name.length > 0 ? name : FALLBACK_NAME;
}

/** Keep only a syntactically plain MIME type (type/subtype, ASCII token characters). */
export function sanitizeMime(input: string | undefined): string {
  const m = String(input ?? '').trim().toLowerCase();
  if (m.length === 0 || m.length > MAX_MIME_BYTES) return 'application/octet-stream';
  return /^[a-z0-9][a-z0-9!#$&^_.+-]*\/[a-z0-9][a-z0-9!#$&^_.+-]*$/.test(m) ? m : 'application/octet-stream';
}
