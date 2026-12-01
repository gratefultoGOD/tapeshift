/**
 * Impairment presets shown in Signal Lab. `expected` is the outcome asserted by
 * robustness.slow.test.ts for every profile listed, so the UI never shows an untested claim.
 */
import type { ImpairmentSettings } from './impairments';
import type { ProfileId } from './profiles';

export type ExpectedOutcome = 'recovered' | 'failed';

export interface ImpairmentPreset {
  id: string;
  label: string;
  description: string;
  settings: Omit<ImpairmentSettings, 'seed'>;
  expected: Record<ProfileId, ExpectedOutcome>;
}

export const PRESETS: readonly ImpairmentPreset[] = [
  {
    id: 'clean',
    label: 'Clean copy',
    description: 'No damage. Baseline.',
    settings: {},
    expected: { reliable: 'recovered', fast: 'recovered' },
  },
  {
    id: 'worn-tape',
    label: 'Worn cassette',
    description: '12 dB SNR hiss, -6 dB level, 3.5 kHz high-frequency loss, 1% fast, 60 Hz hum.',
    settings: { noiseSnrDb: 12, gainDb: -6, lowpassHz: 3500, speed: 1.01, hum: { hz: 60, dbfs: -30 } },
    expected: { reliable: 'recovered', fast: 'recovered' },
  },
  {
    id: 'heavy-noise',
    label: 'Heavy hiss (3 dB SNR)',
    description:
      'Noise at half the signal power. Reliable usually reads it without a single bit error; Fast needs Reed-Solomon now and then. To watch Reed-Solomon repair every frame, lower the SNR slider to about -2 dB (Reliable) or 0 dB (Fast).',
    settings: { noiseSnrDb: 3 },
    expected: { reliable: 'recovered', fast: 'recovered' },
  },
  {
    id: 'dropouts',
    label: 'Two tape dropouts',
    description: 'Two 400 ms silent gaps. Whole frames vanish and are rebuilt from parity frames.',
    settings: { dropouts: { count: 2, lengthMs: 400 } },
    expected: { reliable: 'recovered', fast: 'recovered' },
  },
  {
    id: 'speed',
    label: 'Deck runs 5% fast',
    description: 'Higher pitch and shorter symbols. The leader tone is used to measure and correct the speed.',
    settings: { speed: 1.05 },
    expected: { reliable: 'recovered', fast: 'recovered' },
  },
  {
    id: 'fading',
    label: 'Fading level',
    description: 'Level drops by 18 dB across the recording.',
    settings: { gainRampDb: -18 },
    expected: { reliable: 'recovered', fast: 'recovered' },
  },
  {
    id: 'too-noisy',
    label: 'Beyond the limit: -6 dB SNR',
    description: 'Noise is four times stronger than the signal. Decoding is expected to fail, honestly.',
    settings: { noiseSnrDb: -6 },
    expected: { reliable: 'failed', fast: 'failed' },
  },
  {
    id: 'too-many-dropouts',
    label: 'Beyond the limit: 10 dropouts',
    description: 'Ten 400 ms gaps destroy more frames than the parity frames can rebuild.',
    settings: { dropouts: { count: 10, lengthMs: 400 } },
    expected: { reliable: 'failed', fast: 'failed' },
  },
];
