import { buildRuntimeSamplePlan } from './imported-render-roundtrip';

/**
 * Canonicalize only CSS transform spellings that are exactly identity. This is for semantic
 * comparisons; callers must keep raw transform values in their evidence snapshots.
 */
export function normalizeIdentityTransformForSemanticComparison(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  if (value.trim().toLowerCase() === 'none') return 'identity';

  const match = /^matrix(3d)?\s*\(([^()]*)\)$/i.exec(value.trim());
  if (!match) return value;
  const matrixValues = match[2];
  if (matrixValues === undefined) return value;
  const values = matrixValues.split(',').map((part) => part.trim());
  if (
    values.some(
      (part) => part === '' || !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(part),
    )
  )
    return value;
  const numbers = values.map(Number);
  const is3d = match[1] !== undefined;
  const identity = is3d
    ? Array.from({ length: 16 }, (_, index) => (index % 5 === 0 ? 1 : 0))
    : [1, 0, 0, 1, 0, 0];
  return numbers.length === identity.length &&
    numbers.every((number, index) => number === identity[index])
    ? 'identity'
    : value;
}

export type NonRealtimeDataExpectation = 'initial' | 'transition' | 'updated';

export interface RuntimeProbeFrames {
  start: number;
  preHold: number;
  hold: number;
  midOut: number;
  end: number;
}

export interface NonRealtimeProbeSample {
  phase: string;
  /** Requested timestamp used by the runtime seek API, expressed in composition frames. */
  timestampFrame: number;
  /** Authored composition position represented by the sample. */
  compositionFrame: number;
  expectedData: NonRealtimeDataExpectation;
}

export interface NonRealtimeProbePlan {
  updateTransitionFrames: number;
  stopFrame: number;
  schedule: Array<{ frame: number; action: 'playAction' | 'updateAction' | 'stopAction' }>;
  samples: NonRealtimeProbeSample[];
  /** Same-state checks, separate from lifecycle captures, to test backward replay and repeatability. */
  backwardRepeat: NonRealtimeProbeSample[];
}

/**
 * Build a data-aware non-realtime action/seek plan. Reuse the paired-render lifecycle sampler so
 * update and OUT timestamps retain the same nominal composition-frame mapping across probes.
 */
export function buildNonRealtimeProbePlan(
  frames: RuntimeProbeFrames,
  updateTransitionFrames: number,
): NonRealtimeProbePlan {
  if (!Number.isInteger(updateTransitionFrames) || updateTransitionFrames < 0)
    throw new Error('Update transition duration must be a nonnegative integer frame count.');
  if (!Number.isInteger(frames.hold) || frames.hold < 0)
    throw new Error('HOLD must be a nonnegative integer composition frame.');
  if (
    ![frames.start, frames.preHold, frames.hold, frames.midOut, frames.end].every(
      (frame) => Number.isInteger(frame) && frame >= 0,
    )
  )
    throw new Error('All non-realtime lifecycle positions must be nonnegative integer frames.');
  if (frames.start > frames.preHold || frames.hold > frames.midOut || frames.midOut > frames.end)
    throw new Error('Lifecycle positions must follow start, pre-HOLD, HOLD, mid-OUT, End order.');
  if (frames.preHold >= frames.hold)
    throw new Error('Pre-HOLD must precede HOLD so the initial payload can be asserted.');

  const samplePlan = buildRuntimeSamplePlan(frames, updateTransitionFrames);
  const stopFrame = frames.hold + updateTransitionFrames + 1;
  const expectationAt = (timestampFrame: number): NonRealtimeDataExpectation => {
    if (timestampFrame < frames.hold) return 'initial';
    if (updateTransitionFrames === 0) return 'updated';
    return timestampFrame - frames.hold < updateTransitionFrames / 2 ? 'initial' : 'updated';
  };
  const samples = samplePlan.map((item) => ({
    ...item,
    expectedData: expectationAt(item.timestampFrame),
  }));
  const settledUpdateFrame = frames.hold + updateTransitionFrames;
  const repeated = (
    phase: string,
    timestampFrame: number,
    compositionFrame: number,
  ): NonRealtimeProbeSample => ({
    phase,
    timestampFrame,
    compositionFrame,
    expectedData: expectationAt(timestampFrame),
  });

  return {
    updateTransitionFrames,
    stopFrame,
    schedule: [
      { frame: frames.start, action: 'playAction' },
      { frame: frames.hold, action: 'updateAction' },
      { frame: stopFrame, action: 'stopAction' },
    ],
    samples,
    backwardRepeat: [
      repeated('backward-pre-update', frames.preHold, frames.preHold),
      repeated('backward-update-settled', settledUpdateFrame, frames.hold),
      repeated('backward-pre-update-repeat', frames.preHold, frames.preHold),
      repeated('backward-update-settled-repeat', settledUpdateFrame, frames.hold),
    ],
  };
}

/** Match repeat checks to the actual forward schedule, including immediate updates. */
export function buildBackwardRepeatPairs(
  plan: NonRealtimeProbePlan,
): Array<readonly [string, string]> {
  return plan.backwardRepeat.map((observed) => {
    const expected = plan.samples.find(
      (sample) =>
        sample.timestampFrame === observed.timestampFrame &&
        sample.compositionFrame === observed.compositionFrame &&
        sample.expectedData === observed.expectedData,
    );
    if (!expected) throw new Error(`Missing forward baseline for ${observed.phase}.`);
    return [expected.phase, observed.phase] as const;
  });
}
