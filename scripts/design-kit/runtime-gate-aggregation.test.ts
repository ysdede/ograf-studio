import { describe, expect, it } from 'vitest';
import { aggregateRuntimeGates, outerRuntimeGate } from './runtime-gate-aggregation';

/**
 * Consumer contract: the native probe must turn an inner runtime failure into PROBE_FAIL instead of
 * a review-required partial, while keeping ordinary review-required and not-tested distinct.
 */
const healthyRoundTrip = {
  declaredRuntimeCases: 'not-declared',
  packageRuntime: 'exact-runtime-bytes-observed',
  wholeOutputTransparency: 'not-run',
  realtime: 'methods-executed-review-required',
  nonRealtime: 'seek-schedule-bound-data-opacity-and-backward-assertions-passed-review-required',
  editorImport: 'pure-import-and-recompile-observed-review-required',
  liveEditorAdoption: 'not-tested',
  visual: 'human-review-required',
  rasterParity: 'not-asserted',
  productionApproval: 'not-granted-by-this-probe',
} as const;

describe('runtime gate aggregation', () => {
  it('keeps a normal partial round trip at review-required without any failures', () => {
    const evidence = aggregateRuntimeGates({ ...healthyRoundTrip });
    expect(evidence.status).toBe('review-required');
    expect(evidence.failed).toEqual([]);
    expect(evidence.reviewRequired).toEqual([
      'packageRuntime',
      'realtime',
      'nonRealtime',
      'editorImport',
    ]);
    expect(evidence.notTested).toEqual([]);
  });

  it.each(['nonRealtime', 'realtime', 'packageRuntime', 'editorImport'] as const)(
    'fails the outer qualification when %s fails without declared runtime cases',
    (gate) => {
      const evidence = aggregateRuntimeGates({
        ...healthyRoundTrip,
        declaredRuntimeCases: 'not-declared',
        [gate]: 'fail',
      });
      expect(evidence.status).toBe('fail');
      expect(evidence.failed).toEqual([gate]);
      // The native probe maps this to gates.runtime=fail => PROBE_FAIL + nonzero exit.
      expect(outerRuntimeGate(evidence)).toBe('fail');
    },
  );

  it('maps ordinary review and unexecuted runs to the distinct outer gates', () => {
    expect(outerRuntimeGate(aggregateRuntimeGates({ ...healthyRoundTrip }))).toBe(
      'methods-executed-roundtrip-review-required',
    );
    expect(
      outerRuntimeGate(
        aggregateRuntimeGates({
          declaredRuntimeCases: 'not-declared',
          packageRuntime: 'not-run',
          wholeOutputTransparency: 'not-run',
          realtime: 'not-run',
          nonRealtime: 'not-run',
          editorImport: 'not-run',
          liveEditorAdoption: 'not-tested',
          visual: 'human-review-required',
        }),
      ),
    ).toBe('not-tested');
  });

  it('fails the outer qualification when declared runtime cases fail', () => {
    const evidence = aggregateRuntimeGates({
      ...healthyRoundTrip,
      declaredRuntimeCases: 'fail',
    });
    expect(evidence.status).toBe('fail');
    expect(evidence.failed).toEqual(['declaredRuntimeCases']);
  });

  it('treats a requested but unexecuted transparency gate as not-tested, never as a failure', () => {
    const evidence = aggregateRuntimeGates(
      { ...healthyRoundTrip, wholeOutputTransparency: 'not-run' },
      { transparencyRequested: true },
    );
    expect(evidence.status).toBe('review-required');
    expect(evidence.failed).toEqual([]);
    expect(evidence.notTested).toEqual(['wholeOutputTransparency']);
    expect(evidence.cases.find((entry) => entry.name === 'wholeOutputTransparency')).toMatchObject({
      status: 'not-tested',
      applicable: true,
      innerStatus: 'not-run',
    });
  });

  it('does not treat advisory review gates as failures or untested runtime cases', () => {
    const evidence = aggregateRuntimeGates({ ...healthyRoundTrip });
    expect(evidence.cases.map((entry) => entry.name)).not.toContain('visual');
    expect(evidence.advisory.map((entry) => entry.name)).toEqual([
      'liveEditorAdoption',
      'visual',
      'rasterParity',
      'productionApproval',
    ]);
    expect(evidence.failed).toEqual([]);
  });

  it('reports not-tested when no applicable runtime gate executed', () => {
    const evidence = aggregateRuntimeGates({
      declaredRuntimeCases: 'not-declared',
      packageRuntime: 'not-run',
      wholeOutputTransparency: 'not-run',
      realtime: 'not-run',
      nonRealtime: 'not-run',
      editorImport: 'not-run',
      liveEditorAdoption: 'not-tested',
      visual: 'human-review-required',
    });
    expect(evidence.status).toBe('not-tested');
    expect(evidence.failed).toEqual([]);
    expect(evidence.reviewRequired).toEqual([]);
  });

  it('reports a pass declared case without marking it review-required', () => {
    const evidence = aggregateRuntimeGates({
      ...healthyRoundTrip,
      declaredRuntimeCases: 'pass',
    });
    expect(evidence.status).toBe('review-required');
    expect(evidence.cases.find((entry) => entry.name === 'declaredRuntimeCases')).toMatchObject({
      status: 'pass',
      innerStatus: 'pass',
    });
    expect(evidence.reviewRequired).not.toContain('declaredRuntimeCases');
  });

  it('surfaces every declared design runtime case by name as an applicable case', () => {
    const evidence = aggregateRuntimeGates(
      { ...healthyRoundTrip, declaredRuntimeCases: 'pass' },
      {
        declaredRuntimeCases: [
          { name: 'genuine data update', status: 'pass' },
          { name: 'layer locality', status: 'pass' },
        ],
      },
    );
    const declared = evidence.cases.filter((entry) => entry.kind === 'declared-runtime-case');
    expect(declared.map((entry) => entry.name)).toEqual(['genuine data update', 'layer locality']);
    expect(declared.every((entry) => entry.applicable && entry.status === 'pass')).toBe(true);
    expect(evidence.failed).toEqual([]);
    expect(evidence.notTested).toEqual([]);
  });

  it('fails the outer qualification when a declared design runtime case fails', () => {
    const evidence = aggregateRuntimeGates(
      { ...healthyRoundTrip, declaredRuntimeCases: 'fail' },
      { declaredRuntimeCases: [{ name: 'genuine data update', status: 'fail' }] },
    );
    expect(evidence.status).toBe('fail');
    expect(evidence.failed).toEqual(['declaredRuntimeCases', 'genuine data update']);
  });
});
