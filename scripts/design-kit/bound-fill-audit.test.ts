import { describe, expect, it } from 'vitest';
import {
  auditBoundFills,
  boundFillExpectations,
  boundUpdateStatus,
  solidHexToComputedColor,
  unsupportedChangedBindings,
} from './bound-fill-audit';
import { semanticDomState } from './runtime-roundtrip-probe';

const descriptor = (
  element: any = { type: 'rectangle', fill: '#a72232' },
  targetProperty = 'fill',
) =>
  ({
    layers: [
      {
        id: 'stripe',
        element,
        bindings: [{ dataKey: 'bulletin', sourcePath: ['accent'], targetProperty }],
      },
    ],
  }) as any;
const before = { bulletin: { accent: '#a72232' } };
const after = { bulletin: { accent: '#0f6b52' } };
const metrics = (color: string, image = 'none') => ({
  layers: [{ id: 'stripe', content: { backgroundColor: color, backgroundImage: image } }],
});
const passing = {
  changedTextCount: 0,
  changedFillCount: 1,
  textFailures: 0,
  paintFailures: 0,
  repeatFailures: 0,
  unsupportedCount: 0,
};

describe('bound solid fill update evidence', () => {
  it('resolves actual native initial/update fill independently of unchanged text', () => {
    const initial = boundFillExpectations(descriptor(), before);
    const updated = boundFillExpectations(descriptor(), after);
    expect(initial[0]?.expectedColor).toBe('rgb(167, 34, 50)');
    expect(updated[0]?.expectedColor).toBe('rgb(15, 107, 82)');
    expect(auditBoundFills(initial, metrics('rgb(167, 34, 50)')).failures).toEqual([]);
    expect(auditBoundFills(updated, metrics('rgb(15, 107, 82)')).failures).toEqual([]);
    expect(unsupportedChangedBindings(descriptor(), before, after)).toEqual([]);
    expect(boundUpdateStatus(passing)).toBe('pass');
  });
  it('fails on old or wrong color, absent content/layer or an unexpected gradient', () => {
    const expected = boundFillExpectations(descriptor(), after);
    for (const actual of [
      metrics('rgb(167, 34, 50)'),
      metrics('rgb(0, 0, 0)'),
      { layers: [] },
      { layers: [{ id: 'stripe' }] },
      metrics('rgb(15, 107, 82)', 'linear-gradient(red, blue)'),
    ]) {
      expect(auditBoundFills(expected, actual).failures).toHaveLength(1);
    }
  });
  it('keeps gradients, unsupported elements and unknown changed targets unverified', () => {
    expect(solidHexToComputedColor('red')).toBeNull();
    expect(solidHexToComputedColor('#fff')).toBeNull();
    expect(solidHexToComputedColor('#GG0000')).toBeNull();
    const gradient = { bulletin: { accent: { type: 'linear-gradient', stops: [] } } };
    expect(boundFillExpectations(descriptor(), gradient)[0]?.measurable).toBe(false);
    expect(unsupportedChangedBindings(descriptor(), before, gradient)).toHaveLength(1);
    expect(
      unsupportedChangedBindings(
        descriptor({ type: 'text', content: 'Unchanged', color: '#a72232' }, 'color'),
        before,
        after,
      ),
    ).toHaveLength(1);
    expect(unsupportedChangedBindings(descriptor({ type: 'shader' }), before, after)).toHaveLength(
      1,
    );
  });
  it('does not convert no-op, missing evidence, other failures or unsupported targets into PASS', () => {
    expect(boundUpdateStatus({ ...passing, changedFillCount: 0 })).toBe('fail');
    for (const key of [
      'textFailures',
      'paintFailures',
      'repeatFailures',
      'unsupportedCount',
    ] as const) {
      expect(boundUpdateStatus({ ...passing, [key]: 1 })).toBe('fail');
    }
    expect(boundUpdateStatus({ ...passing, changedTextCount: 1, changedFillCount: 0 })).toBe(
      'pass',
    );
  });
  it('includes paint in backward-repeat equality and exposes a failed restoration', () => {
    const initial = { metrics: metrics('rgb(167, 34, 50)') };
    const updated = { metrics: metrics('rgb(15, 107, 82)') };
    expect(semanticDomState(initial)).not.toBe(semanticDomState(updated));
    expect(semanticDomState(initial)).toBe(semanticDomState(structuredClone(initial)));
    expect(
      auditBoundFills(boundFillExpectations(descriptor(), before), updated.metrics).failures,
    ).toHaveLength(1);
  });
});

describe('bound solid SVG path evidence', () => {
  const pathDescriptor = () =>
    descriptor({
      type: 'path',
      d: 'M0 0H270L244 56H0Z',
      fill: '#a72232',
      viewBoxWidth: 270,
      viewBoxHeight: 56,
    });
  const pathMetrics = (fills: unknown) => ({
    layers: [
      {
        id: 'stripe',
        content: {
          backgroundColor: 'rgb(15, 107, 82)',
          backgroundImage: 'none',
          svgPathFills: fills,
        },
      },
    ],
  });

  it('resolves path updates and requires every observed stretched SVG slice to carry the new fill', () => {
    const expected = boundFillExpectations(pathDescriptor(), after);
    expect(expected[0]?.measurable).toBe(true);
    expect(expected[0]?.expectedColor).toBe('rgb(15, 107, 82)');
    expect(
      auditBoundFills(expected, pathMetrics(['rgb(15, 107, 82)', 'rgb(15, 107, 82)'])).failures,
    ).toEqual([]);
    expect(unsupportedChangedBindings(pathDescriptor(), before, after)).toEqual([]);
  });

  it('fails missing/empty/malformed SVG observations instead of trusting a matching background', () => {
    const expected = boundFillExpectations(pathDescriptor(), after);
    for (const fills of [
      undefined,
      null,
      [],
      'rgb(15, 107, 82)',
      [null],
      [15],
      ['url(#mask-paint)'],
    ]) {
      expect(auditBoundFills(expected, pathMetrics(fills)).failures).toHaveLength(1);
    }
    expect(auditBoundFills(expected, metrics('rgb(15, 107, 82)')).failures).toHaveLength(1);
    expect(auditBoundFills(expected, { layers: [] }).failures).toHaveLength(1);
  });

  it('rejects a stale second slice even when the first slice and CSS background match', () => {
    const expected = boundFillExpectations(pathDescriptor(), after);
    expect(
      auditBoundFills(expected, pathMetrics(['rgb(15, 107, 82)', 'rgb(167, 34, 50)'])).failures,
    ).toHaveLength(1);
    expect(auditBoundFills(expected, pathMetrics(['rgb(167, 34, 50)'])).failures).toHaveLength(1);
  });

  it('keeps path gradients, named colors and unsupported changed targets unverified', () => {
    for (const accent of ['red', '#fff', { type: 'linear', angle: 0, stops: [] }]) {
      const payload = { bulletin: { accent } };
      const expected = boundFillExpectations(pathDescriptor(), payload);
      expect(expected[0]?.measurable).toBe(false);
      expect(auditBoundFills(expected, pathMetrics(['rgb(15, 107, 82)'])).failures).toHaveLength(1);
      expect(unsupportedChangedBindings(pathDescriptor(), before, payload)).toHaveLength(1);
    }
    expect(
      unsupportedChangedBindings(
        descriptor({ type: 'path', fill: '#a72232' }, 'strokeColor'),
        before,
        after,
      ),
    ).toHaveLength(1);
  });

  it('includes all SVG fills in backward/repeated semantic equality', () => {
    const initial = { metrics: pathMetrics(['rgb(167, 34, 50)', 'rgb(167, 34, 50)']) };
    const updated = { metrics: pathMetrics(['rgb(15, 107, 82)', 'rgb(15, 107, 82)']) };
    expect(semanticDomState(initial)).not.toBe(semanticDomState(updated));
    expect(semanticDomState(initial)).toBe(semanticDomState(structuredClone(initial)));
    const staleSlice = { metrics: pathMetrics(['rgb(15, 107, 82)', 'rgb(167, 34, 50)']) };
    expect(semanticDomState(updated)).not.toBe(semanticDomState(staleSlice));
  });
});
