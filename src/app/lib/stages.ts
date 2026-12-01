import type { DecodeReport, DecodeStage } from '../../codec/index';

export const DECODE_STAGES: ReadonlyArray<{ id: DecodeStage; label: string }> = [
  { id: 'parse', label: 'Read WAV' },
  { id: 'demodulate', label: 'Demodulate tones' },
  { id: 'frames', label: 'Frames + Reed-Solomon' },
  { id: 'container', label: 'Verify SHA-256' },
];

export type StageState = 'done' | 'active' | 'pending' | 'failed' | 'waiting' | 'not-reached';

export const STAGE_STATE_TEXT: Record<StageState, string> = {
  done: 'done',
  active: 'in progress',
  pending: 'pending',
  failed: 'failed',
  waiting: 'waiting for the password',
  'not-reached': 'not reached',
};

export interface StageView {
  id: DecodeStage;
  label: string;
  state: StageState;
  stateText: string;
}

/**
 * Stage tracker states (Bug 2). A finished report is the only source of truth: stages before the stop point are done,
 * the stop point failed (or waits for a password), later stages were not reached. While decoding, `progress` is the
 * stage the worker last reported.
 */
export function decodeStageStates(progress: string | null, report: Pick<DecodeReport, 'status' | 'stoppedAt'> | null): StageView[] {
  const ids = DECODE_STAGES.map((s) => s.id as string);
  let states: StageState[];
  if (report) {
    if (report.status === 'recovered') states = ids.map(() => 'done');
    else {
      let k = report.status === 'needs-password' || report.status === 'auth-failed' ? 3 : ids.indexOf(report.stoppedAt);
      if (k < 0) k = 3;
      const stop: StageState = report.status === 'needs-password' ? 'waiting' : 'failed';
      states = ids.map((_, i) => (i < k ? 'done' : i === k ? stop : 'not-reached'));
    }
  } else {
    const j = progress ? ids.indexOf(progress) : -1;
    states = ids.map((_, i) => (j >= 0 && i < j ? 'done' : i === j ? 'active' : 'pending'));
  }
  return DECODE_STAGES.map((s, i) => ({ ...s, state: states[i]!, stateText: STAGE_STATE_TEXT[states[i]!] }));
}
