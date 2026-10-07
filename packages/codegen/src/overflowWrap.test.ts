import { describe, expect, it } from 'vitest';
import {
  createComposition,
  createLayerKeyframe,
  createLayerOfKind,
} from '@ograf-editor/scene-model';
import { compileDescriptor } from '@ograf-editor/codegen';

describe('TextElement.overflowWrap descriptor round trip proposal', () => {
  it.each(['normal', 'anywhere'] as const)('serializes %s into the runtime descriptor', (value) => {
    const composition = createComposition();
    const text = createLayerOfKind('text');
    if (text.element.type !== 'text') throw new Error('Expected text layer.');
    text.element.overflowWrap = value;
    text.keyframes = [
      createLayerKeyframe(0, {
        x: 0,
        y: 0,
        width: 320,
        height: 80,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    composition.layers = [text];

    const descriptor = compileDescriptor(composition);
    const roundTripped = JSON.parse(JSON.stringify(descriptor)) as typeof descriptor;
    expect(roundTripped.layers[0]!.element).toMatchObject({
      type: 'text',
      overflowWrap: value,
    });
  });
});
