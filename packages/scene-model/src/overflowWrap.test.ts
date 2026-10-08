import { describe, expect, it } from 'vitest';
import {
  createComposition,
  createLayerOfKind,
  createProject,
  migrateProject,
  type TextElement,
} from '@ograf-editor/scene-model';

describe('TextElement.overflowWrap factory and migration proposal', () => {
  it('defaults newly created text to normal wrapping and preserves anywhere', () => {
    const text = createLayerOfKind('text');
    if (text.element.type !== 'text') throw new Error('Expected text layer.');

    expect(text.element.overflowWrap).toBe('normal');
    const explicit = createLayerOfKind('text');
    if (explicit.element.type !== 'text') throw new Error('Expected text layer.');
    explicit.element.overflowWrap = 'anywhere';
    expect(explicit.element.overflowWrap).toBe('anywhere');
  });

  it('migrates legacy text fields to normal and retains explicit anywhere, including component layers', () => {
    const project = createProject();
    project.documentVersion = 30;
    const legacy = createLayerOfKind('text');
    const explicit = createLayerOfKind('text');
    if (legacy.element.type !== 'text' || explicit.element.type !== 'text') {
      throw new Error('Expected text layers.');
    }
    delete (legacy.element as Partial<TextElement>).overflowWrap;
    explicit.element.overflowWrap = 'anywhere';
    project.compositions[0]!.layers = [legacy];
    project.compositions[0]!.components = [
      {
        id: 'component-wrap',
        name: 'Wrap component',
        layers: [explicit],
        dataFields: [],
      },
    ];

    const migrated = migrateProject(project);
    const mainText = migrated.compositions[0]!.layers[0]!.element;
    const componentText = migrated.compositions[0]!.components[0]!.layers[0]!.element;

    expect(mainText.type === 'text' && mainText.overflowWrap).toBe('normal');
    expect(componentText.type === 'text' && componentText.overflowWrap).toBe('anywhere');
  });

  it('keeps factory default independent of composition construction', () => {
    const composition = createComposition();
    const text = createLayerOfKind('text');
    composition.layers.push(text);
    expect(text.element.type === 'text' && text.element.overflowWrap).toBe('normal');
  });
});
