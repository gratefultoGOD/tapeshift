import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { ERROR_MESSAGES, type DecodeStatus, type DecodeStopPoint } from '../../codec/index';
import { decodeStageStates } from './stages';
import { speedSummary } from './speed';
import { errorText, isPlayInterruption, wavSizeProblem, WAV_TOO_LARGE_MESSAGE } from './failures';

const states = (progress: string | null, report: { status: DecodeStatus; stoppedAt: DecodeStopPoint } | null) =>
  decodeStageStates(progress, report).map((s) => s.state);

describe('decode stage tracker (Bug 2)', () => {
  it('a failed decode shows done stages, the failed stage, and stages it never reached', () => {
    expect(states(null, { status: 'failed', stoppedAt: 'parse' })).toEqual(['failed', 'not-reached', 'not-reached', 'not-reached']);
    expect(states(null, { status: 'failed', stoppedAt: 'demodulate' })).toEqual(['done', 'failed', 'not-reached', 'not-reached']);
    expect(states(null, { status: 'failed', stoppedAt: 'frames' })).toEqual(['done', 'done', 'failed', 'not-reached']);
    expect(states(null, { status: 'failed', stoppedAt: 'container' })).toEqual(['done', 'done', 'done', 'failed']);
  });

  it('a protected recording is waiting at the SHA-256 stage, a wrong password failed there', () => {
    expect(states(null, { status: 'needs-password', stoppedAt: 'container' })).toEqual(['done', 'done', 'done', 'waiting']);
    expect(states(null, { status: 'auth-failed', stoppedAt: 'container' })).toEqual(['done', 'done', 'done', 'failed']);
  });

  it('a recovered decode shows every stage done; a running decode shows the active stage', () => {
    expect(states(null, { status: 'recovered', stoppedAt: 'complete' })).toEqual(['done', 'done', 'done', 'done']);
    expect(states('frames', null)).toEqual(['done', 'done', 'active', 'pending']);
    expect(states('parse', null)).toEqual(['active', 'pending', 'pending', 'pending']);
    expect(states('kdf', null)).toEqual(['pending', 'pending', 'pending', 'pending']);
  });

  it('never marks "Verify SHA-256" done unless the file was recovered (any status, any stop point)', () => {
    const status = fc.constantFrom<DecodeStatus>('recovered', 'needs-password', 'auth-failed', 'failed');
    const stop = fc.constantFrom<DecodeStopPoint>('parse', 'demodulate', 'frames', 'container', 'complete');
    fc.assert(
      fc.property(status, stop, (st, sp) => {
        const s = decodeStageStates(null, { status: st, stoppedAt: sp });
        expect(s).toHaveLength(4);
        expect(s[3]!.state === 'done').toBe(st === 'recovered');
        for (const x of s) expect(x.stateText.length).toBeGreaterThan(0);
      }),
    );
  });
});

describe('speed readout (Bug 5)', () => {
  it('shows a percentage only for a measured leader', () => {
    expect(speedSummary({ speedRatio: 1.05, leaderHz: 2520, profile: 'reliable' })).toMatchObject({ value: '5.00 %', measured: true });
    expect(speedSummary({ speedRatio: 1, leaderHz: 2400, profile: 'reliable' }).value).toBe('0.00 %');
    expect(speedSummary({ profile: 'fast' })).toMatchObject({ value: 'Not measured', measured: false });
    expect(speedSummary({}).value).toBe('-');
  });
});

describe('failure helpers (Bug 8)', () => {
  it('rejects WAVs over 200 MiB with the Recover from Tape message', () => {
    expect(wavSizeProblem(200 * 1024 * 1024)).toBeNull();
    expect(wavSizeProblem(200 * 1024 * 1024 + 1)).toBe(WAV_TOO_LARGE_MESSAGE);
  });

  it('turns anything thrown into readable text and spots play() interruptions', () => {
    expect(errorText(new Error('boom'), 'fallback')).toBe('boom');
    expect(errorText({ message: ERROR_MESSAGES.AUTH_FAILED }, 'x')).toBe(ERROR_MESSAGES.AUTH_FAILED);
    expect(errorText('nope', 'fallback')).toBe('fallback');
    expect(errorText(new Error('  '), 'fallback')).toBe('fallback');
    expect(isPlayInterruption(new DOMException('interrupted', 'AbortError'))).toBe(true);
    expect(isPlayInterruption(new DOMException('denied', 'NotAllowedError'))).toBe(false);
    expect(isPlayInterruption(null)).toBe(false);
  });
});
