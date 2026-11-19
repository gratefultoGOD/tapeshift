import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { FALLBACK_NAME, sanitizeFilename, sanitizeMime } from './filename';
import { MAX_NAME_BYTES } from './profiles';

const utf8Len = (s: string) => new TextEncoder().encode(s).length;

describe('sanitizeFilename', () => {
  it.each([
    ['../../etc/passwd', 'passwd'],
    ['C:\\Windows\\System32\\evil.dll', 'evil.dll'],
    ['report\u202Etxt.exe', 'reporttxt.exe'],
    ['  .hidden.  ', 'hidden'],
    ['a<b>c:d"e|f?g*h.txt', 'a_b_c_d_e_f_g_h.txt'],
    ['CON', '_CON'],
    ['nul.txt', '_nul.txt'],
    ['', FALLBACK_NAME],
    ['////', FALLBACK_NAME],
    ['\u0000\u0001\u001f', FALLBACK_NAME],
    ['Ünïcødé ファイル 📼.txt', 'Ünïcødé ファイル 📼.txt'],
  ])('%j -> %j', (input, expected) => {
    expect(sanitizeFilename(input)).toBe(expected);
  });

  it('caps long names at 128 UTF-8 bytes and keeps the extension', () => {
    const name = `${'ä'.repeat(200)}.json`;
    const out = sanitizeFilename(name);
    expect(utf8Len(out)).toBeLessThanOrEqual(MAX_NAME_BYTES);
    expect(out.endsWith('.json')).toBe(true);
  });

  it('Property 6: output is always safe', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 400 }), (s) => {
        const out = sanitizeFilename(s);
        expect(out.length).toBeGreaterThan(0);
        expect(utf8Len(out)).toBeLessThanOrEqual(MAX_NAME_BYTES);
        // eslint-disable-next-line no-control-regex -- asserting that control characters are absent
        expect(out).not.toMatch(/[\\/<>:"|?*\u0000-\u001f\u007f]/);
        expect(out).not.toMatch(/^[.\s]|[.\s]$/);
        expect(out).not.toBe('..');
      }),
      { numRuns: 3000, seed: 1 },
    );
  });
});

describe('sanitizeMime', () => {
  it('keeps plain types and drops anything odd', () => {
    expect(sanitizeMime('image/png')).toBe('image/png');
    expect(sanitizeMime('Text/Plain')).toBe('text/plain');
    expect(sanitizeMime('text/html; charset=utf-8')).toBe('application/octet-stream');
    expect(sanitizeMime('<script>')).toBe('application/octet-stream');
    expect(sanitizeMime(undefined)).toBe('application/octet-stream');
  });
});
