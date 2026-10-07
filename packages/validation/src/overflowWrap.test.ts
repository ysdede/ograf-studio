import { describe, expect, it } from 'vitest';
import {
  createLayerOfKind,
  createProject,
  createShaderElement,
  type TextElement,
} from '@ograf-editor/scene-model';
import { validateProject } from '@ograf-editor/validation';

describe('TextElement.overflowWrap validation proposal', () => {
  it.each(['normal', 'anywhere'] as const)('accepts %s on project text elements', (value) => {
    const project = createProject();
    const layer = createLayerOfKind('text');
    if (layer.element.type !== 'text') throw new Error('Expected text layer.');
    layer.element.overflowWrap = value;
    project.compositions[0]!.layers = [layer];
    expect(
      validateProject(project).errors.filter((error) => /overflow.?wrap/i.test(error)),
    ).toEqual([]);
  });

  it('rejects malformed values on both composition and component text elements', () => {
    const project = createProject();
    const main = createLayerOfKind('text');
    const component = createLayerOfKind('text');
    if (main.element.type !== 'text' || component.element.type !== 'text') {
      throw new Error('Expected text layers.');
    }
    (main.element as unknown as Record<string, unknown>).overflowWrap = 'break-word';
    (component.element as unknown as Record<string, unknown>).overflowWrap = null;
    project.compositions[0]!.layers = [main];
    project.compositions[0]!.components = [
      { id: 'component-invalid-wrap', name: 'Invalid wrap', layers: [component], dataFields: [] },
    ];

    const result = validateProject(project);
    expect(result.valid).toBe(false);
    expect(result.errors.join('\n')).toMatch(/overflow.?wrap/i);
    expect(result.errors.filter((error) => /overflow.?wrap/i.test(error))).toHaveLength(2);
  });
});

describe('emergency wrapping Canvas mask boundary', () => {
  it.each(['runs', 'animation'] as const)(
    'rejects nested %s in project and component masks',
    (mode) => {
      const project = createProject();
      const layer = createLayerOfKind('text');
      if (layer.element.type !== 'text') throw new Error('text');
      layer.element.overflowWrap = 'anywhere';
      layer.element.fill = createShaderElement();
      if (mode === 'runs') layer.element.runs = [{ text: layer.element.content }];
      else layer.element.textAnimation.type = 'fade';
      project.compositions[0]!.layers = [layer];
      project.compositions[0]!.components = [
        {
          id: 'wrapped-mask',
          name: 'Wrapped mask',
          layers: [structuredClone(layer)],
          dataFields: [],
        },
      ];
      expect(
        validateProject(project).errors.filter((e) =>
          e.includes('emergency wrapping with nested Canvas'),
        ),
      ).toHaveLength(2);
    },
  );
});
