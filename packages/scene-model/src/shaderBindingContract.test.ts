import { describe, expect, it } from 'vitest';
import { applyElementDataValue, readElementDataValue } from './boundPaint';
import { inspectShaderSource, shaderParameterDefinition } from './shader';
import { createShaderElement } from './factory';

const source = `#pragma ograf amount slider min(0) max(10)
const float amount = 1.;
#pragma ograf tint color
const vec3 tint = vec3(0.01, 0.16, 0.42);
void mainImage(out vec4 c, in vec2 p) { c=vec4(tint*amount, 1.); }`;

describe('cached shader binding contract', () => {
  it('returns an independently owned parameter definition', () => {
    shaderParameterDefinition(source, 'tint');
    const definition = shaderParameterDefinition(source, 'tint')!;
    (definition.defaultValue as number[])[0] = 999;
    definition.name = 'changed';
    expect(shaderParameterDefinition(source, 'tint')).toMatchObject({
      name: 'tint',
      defaultValue: [0.01, 0.16, 0.42],
    });
    expect(inspectShaderSource(source).parameters[1]).toMatchObject({
      name: 'tint',
      defaultValue: [0.01, 0.16, 0.42],
    });
    expect(shaderParameterDefinition(source, 'missing')).toBeUndefined();
  });

  it('preserves clamping, precise colors and read ownership', () => {
    const element = createShaderElement({ fragmentSource: source });
    expect(applyElementDataValue(element, 'parameters.amount', 20)).toMatchObject({
      parameters: { amount: 10 },
    });
    expect(applyElementDataValue(element, 'parameters.tint', '#03296b')).toMatchObject({
      parameters: { tint: [0.01, 0.16, 0.42] },
    });
    const tint = readElementDataValue(element, 'parameters.tint') as number[];
    tint[0] = 999;
    expect(readElementDataValue(element, 'parameters.tint')).toEqual([0.01, 0.16, 0.42]);
    expect(element.parameters).toEqual({});
  });

  it.each([{ missing: 1 }, { tint: 'not-a-color' }])(
    'still validates sibling parameters %j',
    (parameters) => {
      const element = createShaderElement({ fragmentSource: source });
      element.parameters = parameters as unknown as typeof element.parameters;
      expect(() => applyElementDataValue(element, 'parameters.amount', 2)).toThrow();
      expect(() => readElementDataValue(element, 'parameters.amount')).toThrow();
    },
  );

  it('still rejects a source with an invalid input contract', () => {
    const element = createShaderElement({ fragmentSource: source });
    element.fragmentSource = source + '\nuniform float invalid;';
    expect(() => applyElementDataValue(element, 'parameters.amount', 2)).toThrow();
    expect(() => readElementDataValue(element, 'parameters.amount')).toThrow();
  });
});
