import { describe, expect, it } from 'vitest';
import {
  buildNonRealtimeProbePlan,
  buildBackwardRepeatPairs,
  normalizeIdentityTransformForSemanticComparison,
} from './non-realtime-probe-plan';

describe('identity transform semantic normalization', () => {
  it('equates none with exact numeric 2D and 3D identity matrices', () => {
    expect(normalizeIdentityTransformForSemanticComparison('none')).toBe('identity');
    expect(normalizeIdentityTransformForSemanticComparison('matrix(1, 0, 0, 1, 0, 0)')).toBe(
      'identity',
    );
    expect(
      normalizeIdentityTransformForSemanticComparison(
        'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1)',
      ),
    ).toBe('identity');
    expect(normalizeIdentityTransformForSemanticComparison('matrix(1e0, -0, 0, 1, 0, 0)')).toBe(
      'identity',
    );
  });

  it('preserves every nonidentity, malformed, and non-string value without tolerance', () => {
    for (const value of [
      'matrix(1.0000000000000002, 0, 0, 1, 0, 0)',
      'matrix(1, 0, 0, 1, 0, 0.000000000000001)',
      'matrix(1, 0, 0, 1, 2, 0)',
      'matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 2)',
      'matrix(1, nope, 0, 1, 0, 0)',
      null,
    ]) {
      expect(normalizeIdentityTransformForSemanticComparison(value)).toBe(value);
    }
  });
});

describe('non-realtime runtime probe plan', () => {
  it('keeps stop after update settlement and samples the update and OUT lifecycle', () => {
    const plan = buildNonRealtimeProbePlan(
      { start: 0, preHold: 14, hold: 28, midOut: 40, end: 46 },
      9,
    );

    expect(plan.schedule).toEqual([
      { frame: 0, action: 'playAction' },
      { frame: 28, action: 'updateAction' },
      { frame: 38, action: 'stopAction' },
    ]);
    expect(plan.samples).toEqual([
      { phase: 'IN-start', timestampFrame: 0, compositionFrame: 0, expectedData: 'initial' },
      { phase: 'IN-preHOLD', timestampFrame: 14, compositionFrame: 14, expectedData: 'initial' },
      {
        phase: 'update-start-at-HOLD',
        timestampFrame: 28,
        compositionFrame: 28,
        expectedData: 'initial',
      },
      {
        phase: 'update-midpoint',
        timestampFrame: 32,
        compositionFrame: 28,
        expectedData: 'initial',
      },
      {
        phase: 'updated-HOLD-settled',
        timestampFrame: 37,
        compositionFrame: 28,
        expectedData: 'updated',
      },
      { phase: 'OUT-start', timestampFrame: 38, compositionFrame: 28, expectedData: 'updated' },
      { phase: 'OUT-midpoint', timestampFrame: 50, compositionFrame: 40, expectedData: 'updated' },
      { phase: 'OUT-end', timestampFrame: 56, compositionFrame: 46, expectedData: 'updated' },
    ]);
  });

  it('makes backward restoration and same-state repeat checks explicit', () => {
    const plan = buildNonRealtimeProbePlan(
      { start: 0, preHold: 14, hold: 28, midOut: 40, end: 46 },
      9,
    );

    expect(plan.backwardRepeat).toEqual([
      {
        phase: 'backward-pre-update',
        timestampFrame: 14,
        compositionFrame: 14,
        expectedData: 'initial',
      },
      {
        phase: 'backward-update-settled',
        timestampFrame: 37,
        compositionFrame: 28,
        expectedData: 'updated',
      },
      {
        phase: 'backward-pre-update-repeat',
        timestampFrame: 14,
        compositionFrame: 14,
        expectedData: 'initial',
      },
      {
        phase: 'backward-update-settled-repeat',
        timestampFrame: 37,
        compositionFrame: 28,
        expectedData: 'updated',
      },
    ]);
  });

  it('treats zero-duration updates as immediate and still stops later', () => {
    const plan = buildNonRealtimeProbePlan({ start: 0, preHold: 3, hold: 4, midOut: 7, end: 8 }, 0);

    expect(plan.schedule.at(-1)).toEqual({ frame: 5, action: 'stopAction' });
    expect(
      plan.samples.find((sample) => sample.phase === 'update-start-at-HOLD')?.expectedData,
    ).toBe('updated');
  });

  it('rejects a non-integer or negative update duration', () => {
    expect(() =>
      buildNonRealtimeProbePlan({ start: 0, preHold: 1, hold: 2, midOut: 3, end: 4 }, 1.5),
    ).toThrow(/nonnegative integer/);
    expect(() =>
      buildNonRealtimeProbePlan({ start: 0, preHold: 1, hold: 2, midOut: 3, end: 4 }, -1),
    ).toThrow(/nonnegative integer/);
  });
});

describe('backward repeat baseline selection', () => {
  it.each([0, 1, 9])('selects actual plan samples for a %i-frame update', (duration) => {
    const plan = buildNonRealtimeProbePlan(
      { start: 0, preHold: 6, hold: 12, midOut: 18, end: 24 },
      duration,
    );
    const pairs = buildBackwardRepeatPairs(plan);
    expect(pairs).toHaveLength(4);
    for (const [expectedPhase, observedPhase] of pairs) {
      const expected = plan.samples.find((sample) => sample.phase === expectedPhase)!;
      const observed = plan.backwardRepeat.find((sample) => sample.phase === observedPhase)!;
      expect(expected).toBeDefined();
      expect(expected.timestampFrame).toBe(observed.timestampFrame);
      expect(expected.compositionFrame).toBe(observed.compositionFrame);
      expect(expected.expectedData).toBe(observed.expectedData);
    }
    expect(pairs[1]?.[0]).toBe(duration === 0 ? 'update-start-at-HOLD' : 'updated-HOLD-settled');
  });
  it('rejects a missing baseline rather than claiming equality', () => {
    const plan = buildNonRealtimeProbePlan(
      { start: 0, preHold: 6, hold: 12, midOut: 18, end: 24 },
      0,
    );
    plan.samples = plan.samples.filter((sample) => sample.phase !== 'update-start-at-HOLD');
    expect(() => buildBackwardRepeatPairs(plan)).toThrow(/Missing forward baseline/);
  });
});
