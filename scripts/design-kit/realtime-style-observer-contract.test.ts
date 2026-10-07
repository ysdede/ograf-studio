import { describe, expect, it } from 'vitest';
import {
  assertObserverMapping,
  assertObserverObservations,
  assertObserverPhaseEvents,
  normalizeObserverResult,
  REALTIME_STYLE_OBSERVATION_CAP,
} from './realtime-style-observer-contract';

describe('realtime style observer contract', () => {
  it('accepts exact descriptor-to-host mapping and rejects mismatch or duplicates', () => {
    expect(() => assertObserverMapping(['a', 'b'], ['a', 'b'])).not.toThrow();
    expect(() => assertObserverMapping(['a', 'b'], ['b', 'a'])).toThrow(/descriptor order/);
    expect(() => assertObserverMapping(['a', 'a'], ['a', 'a'])).toThrow(/duplicate/);
    expect(() => assertObserverMapping([], [])).toThrow(/empty/);
  });

  it('retains bounded observations and makes overflow explicit', () => {
    const records = Array.from({ length: REALTIME_STYLE_OBSERVATION_CAP }, (_, index) => ({
      index,
      phase: 'playAction-transition',
      rafTimestampMs: index,
      browserPerformanceMs: index + 0.1,
      finishedSamplingAtBrowserMs: index + 0.2,
    }));
    const result = normalizeObserverResult({
      cap: REALTIME_STYLE_OBSERVATION_CAP,
      count: records.length,
      observations: records,
      events: [{ phase: 'playAction-invoking', browserPerformanceMs: 10 }],
      droppedObservations: 4,
      droppedEvents: 0,
    });
    expect(result.status).toBe('complete-truncated-at-cap');
    expect(result.truncation).toEqual({ observations: 4, actionEvents: 0, explicit: true });
    expect(result.observations).toHaveLength(REALTIME_STYLE_OBSERVATION_CAP);
  });

  it('accepts ordered phase observations and rejects non-monotonic browser clocks', () => {
    expect(() =>
      assertObserverPhaseEvents([
        { phase: 'playAction-invoking', browserPerformanceMs: 10 },
        { phase: 'playAction-completed', browserPerformanceMs: 40 },
      ]),
    ).not.toThrow();
    expect(() =>
      assertObserverPhaseEvents([
        { phase: 'playAction-invoking', browserPerformanceMs: 40 },
        { phase: 'playAction-completed', browserPerformanceMs: 20 },
      ]),
    ).toThrow(/monotonic/);
  });

  it('validates separate finite monotonic rAF and sampled-read clocks', () => {
    expect(() =>
      assertObserverObservations([
        {
          phase: 'play',
          rafTimestampMs: 10,
          browserPerformanceMs: 10.2,
          finishedSamplingAtBrowserMs: 10.4,
        },
        {
          phase: 'play',
          rafTimestampMs: 26,
          browserPerformanceMs: 26.2,
          finishedSamplingAtBrowserMs: 26.5,
        },
      ]),
    ).not.toThrow();
    expect(() =>
      assertObserverObservations([
        {
          phase: 'play',
          rafTimestampMs: 10,
          browserPerformanceMs: 20,
          finishedSamplingAtBrowserMs: 21,
        },
        {
          phase: 'play',
          rafTimestampMs: 26,
          browserPerformanceMs: 19,
          finishedSamplingAtBrowserMs: 27,
        },
      ]),
    ).toThrow(/observation times.*monotonic/);
    expect(() =>
      assertObserverObservations([
        {
          phase: 'play',
          rafTimestampMs: 10,
          browserPerformanceMs: 10.2,
          finishedSamplingAtBrowserMs: 10.1,
        },
      ]),
    ).toThrow(/finish.*after its start/);
  });

  it('rejects an over-cap payload and inconsistent count', () => {
    const base = {
      cap: REALTIME_STYLE_OBSERVATION_CAP,
      count: 1,
      observations: [
        {
          phase: 'playAction-transition',
          rafTimestampMs: 1,
          browserPerformanceMs: 1.1,
          finishedSamplingAtBrowserMs: 1.2,
        },
      ],
      events: [],
      droppedObservations: 0,
      droppedEvents: 0,
    };
    expect(() => normalizeObserverResult({ ...base, count: 2 })).toThrow(/count/);
    expect(() => normalizeObserverResult({ ...base, observations: Array(513).fill({}) })).toThrow(
      /cap/,
    );
  });
});
