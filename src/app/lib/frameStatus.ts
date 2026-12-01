import type { FrameStatus } from '../../codec/index';

/** Frame-map glyphs: each status has its own shape, so status never depends on colour alone (Bug 9). */
export type FrameGlyph = 'check' | 'stitch' | 'ghost' | 'grave';

export const STATUS_STYLE: Record<FrameStatus, { label: string; nickname: string; glyph: FrameGlyph; color: string }> = {
  clean: { label: 'Clean', nickname: 'alive', glyph: 'check', color: 'rgba(134,247,173,0.9)' },
  corrected: { label: 'Corrected by Reed-Solomon', nickname: 'stitched', glyph: 'stitch', color: 'rgba(255,176,74,0.95)' },
  rebuilt: { label: 'Rebuilt from parity frames', nickname: 'risen', glyph: 'ghost', color: 'rgba(216,236,255,0.95)' },
  lost: { label: 'Lost', nickname: 'buried', glyph: 'grave', color: 'rgba(226,65,45,0.95)' },
};
