import type { DecodeReport } from '../../codec/index';

/** Speed readout (Bug 5): a number only when the leader tone was measured. */
export function speedSummary(r: Pick<DecodeReport, 'speedRatio' | 'leaderHz' | 'profile'>): { value: string; hint: string; measured: boolean } {
  if (r.speedRatio !== undefined) {
    return {
      value: `${((r.speedRatio - 1) * 100).toFixed(2)} %`,
      hint: r.leaderHz !== undefined ? `leader tone ${r.leaderHz.toFixed(1)} Hz` : 'no leader found',
      measured: true,
    };
  }
  if (r.profile) return { value: 'Not measured', hint: 'no leader tone · nominal speed assumed', measured: false };
  return { value: '-', hint: 'no leader found', measured: false };
}

/**
 * White-noise limits measured by `npm run bench` (docs/robustness-report.md, 5 seeds per level, simulated channel):
 * the lowest SNR at which every trial was still recovered. Shown on the SNR meter as reference marks only.
 */
export const MEASURED_NOISE_LIMIT_DB = { reliable: -3, fast: 0 } as const;
