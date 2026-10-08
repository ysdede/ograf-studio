import { describe, expect, it } from 'vitest';
import { numericCheckSchema } from './schema';
import { inferredMetricUnit, numericMeasurementContext } from './metric-units';

const check = {
  id: 'left',
  layer: 'Panel',
  frames: [8],
  metric: 'x',
  operator: 'eq',
  expected: 96,
  tolerance: 0,
};

describe('explicit native metric unit and context contract', () => {
  it('records pixels, absolute frames and absence of a runtime payload', () => {
    expect(numericMeasurementContext('aabb.centerX', undefined, 25, 8)).toEqual({
      unit: 'px',
      unitSource: 'canonical-native-metric',
      frameContext: { compositionFrame: 8, frameRate: 25, loopElapsedFrame: null },
      dataContext: { kind: 'authored-native-model', runtimePayloadApplied: false },
    });
    expect(
      numericMeasurementContext('opacity', undefined, 60, 28, 12).frameContext.loopElapsedFrame,
    ).toBe(12);
    expect(inferredMetricUnit('element.fill.stops[1].offset')).toBe('unitless');
    expect(inferredMetricUnit('rotation')).toBe('degrees');
  });
  it('rejects misleading units and dimensionally incompatible relative expectations', () => {
    expect(() => numericCheckSchema.parse({ ...check, unit: 'seconds' })).toThrow(/uses px/);
    expect(() =>
      numericCheckSchema.parse({ ...check, expected: { layer: 'Other', metric: 'opacity' } }),
    ).toThrow(/equal native units/);
    expect(() => numericMeasurementContext('x', 'seconds', 25, 8)).toThrow(/uses px/);
  });
  it('rejects unknown reference dimensions and accepts explicitly compatible reference units', () => {
    expect(() =>
      numericCheckSchema.parse({
        ...check,
        expected: { layer: 'Other', metric: 'element.customGain' },
      }),
    ).toThrow(/reference metric/);
    expect(
      numericCheckSchema.parse({
        ...check,
        expected: { layer: 'Other', metric: 'element.customDistance', unit: 'px' },
      }).expected,
    ).toMatchObject({ unit: 'px' });
    expect(() =>
      numericCheckSchema.parse({
        ...check,
        expected: { layer: 'Other', metric: 'x', unit: 'seconds' },
      }),
    ).toThrow(/contradicts/);
  });
  it('requires an explicit unit for custom numeric properties without guessing physical units', () => {
    expect(() => numericCheckSchema.parse({ ...check, metric: 'shaderParams.customGain' })).toThrow(
      /declare its native unit/,
    );
    expect(
      numericCheckSchema.parse({ ...check, metric: 'shaderParams.customGain', unit: 'gain-factor' })
        .unit,
    ).toBe('gain-factor');
    expect(
      numericMeasurementContext('shaderParams.customGain', 'gain-factor', 60, 28).unitSource,
    ).toBe('author-declared');
  });
  it('preserves existing known-metric specifications without adding data-payload claims', () => {
    const parsed = numericCheckSchema.parse(check);
    expect(parsed.metric).toBe('x');
    expect(parsed.unit).toBeUndefined();
    expect(() => numericCheckSchema.parse({ ...check, dataCase: 'runtime-update' })).toThrow();
  });
});
