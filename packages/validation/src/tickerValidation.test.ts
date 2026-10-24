import { describe, expect, it } from 'vitest';
import {
  createProject,
  createTickerLayer,
  createTickerElement,
  createTextElement,
  createLayerKeyframe,
  createDefaultTransform,
} from '@ograf-editor/scene-model';
import { validateProject } from './validateProject';

describe('ticker nested content validation', () => {
  function fixture() {
    const project = createProject();
    const layer = createTickerLayer();
    layer.keyframes = [createLayerKeyframe(0, createDefaultTransform())];
    project.compositions[0]!.layers.push(layer);
    return { project, layer };
  }

  it('accepts prepared text and rejects missing nested binding targets', () => {
    const { project, layer } = fixture();
    expect(validateProject(project).errors).toEqual([]);
    layer.bindings.push({ fieldId: 'missing', targetProperty: 'items.no-item.content' });
    expect(validateProject(project).errors.join()).toContain('missing item property');
  });

  it('reports malformed item sequences and effects without crashing', () => {
    for (const element of [
      { type: 'image-sequence', frames: null, fps: 0, loop: true },
      { type: 'text', content: 12, runs: null },
      { type: 'image', src: {} },
      { type: 'ticker', items: [] },
    ]) {
      const { project, layer } = fixture();
      layer.element = {
        ...createTickerElement(),
        items: [{ id: 'bad', width: 100, element }],
      } as never;
      expect(validateProject(project).valid).toBe(false);
    }
    const { project, layer } = fixture();
    layer.element = {
      ...createTickerElement(),
      items: [{ id: 'bad', width: 100, element: createTextElement(), effects: 'invalid' }],
    } as never;
    expect(validateProject(project).errors.join()).toContain('effects must be an object');
  });

  it('rejects invalid child shaders and nested effects', () => {
    const { project, layer } = fixture();
    layer.element = createTickerElement({
      items: [
        {
          id: 'shader-text',
          width: 500,
          element: createTextElement({
            fill: {
              type: 'shader',
              fragmentSource: 'no mainImage here',
              parameters: {},
              speed: 1,
              resolutionScale: 1,
            },
          }),
          effects: {
            blur: 0,
            dropShadowEnabled: false,
            dropShadowColor: '#000000',
            dropShadowOpacity: 1,
            dropShadowOffsetX: 0,
            dropShadowOffsetY: 0,
            dropShadowBlur: 0,
            stack: 'bad' as never,
          },
        },
      ],
    });
    const errors = validateProject(project).errors.join();
    expect(errors).toContain('mainImage');
    expect(errors).toContain('Effects stack must be an array');
  });
});
