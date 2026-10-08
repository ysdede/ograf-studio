import { describe, expect, it } from 'vitest';
import { createTextElement, createShaderElement } from '@ograf-editor/scene-model';
import { createShaderPaintMask } from './shaderPaintMask';
describe('Canvas emergency wrap boundary', () => {
  it.each(['runs', 'animation'] as const)(
    'fails closed for nested %s before creating Canvas',
    (mode) => {
      const element = createTextElement({ overflowWrap: 'anywhere', fill: createShaderElement() });
      if (mode === 'runs') element.runs = [{ text: element.content }];
      else element.textAnimation.type = 'fade';
      expect(() =>
        createShaderPaintMask({} as HTMLElement, element, { width: 1492, height: 124 }),
      ).toThrow(/emergency wrapping with nested Canvas/);
    },
  );
});
