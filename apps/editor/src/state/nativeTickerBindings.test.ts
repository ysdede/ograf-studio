import { describe, expect, it } from 'vitest';
import { createLayerOfKind, createTextElement } from '@ograf-editor/scene-model';
import { bindableProperties, resolveDesignerElement } from './dataBinding';
import { createNextBinding, createPlayoutBinding } from './bindingFieldCreation';

describe('native ticker designer bindings', () => {
  it('exposes ticker settings and nested text/image controls in the ordinary target selector', () => {
    const ticker = createLayerOfKind('ticker');
    if (ticker.element.type !== 'ticker') throw new Error('Expected ticker.');
    ticker.element.items = [
      {
        id: 'headline',
        name: 'Headline',
        width: 640,
        element: createTextElement({ content: 'أخبار NEWS' }),
      },
      { id: 'logo', width: 100, element: { type: 'image', src: 'asset:station-logo' } },
    ];
    const targets = bindableProperties(ticker.element).map((target) => target.value);
    expect(targets).toContain('speedPixelsPerSecond');
    expect(targets).toContain('items.headline.content');
    expect(targets).toContain('items.logo.src');
    const next = createNextBinding(ticker, []);
    expect(next?.field).toMatchObject({
      type: 'number',
      defaultValue: ticker.element.speedPixelsPerSecond,
    });
    const playout = createPlayoutBinding(ticker, []);
    expect(playout?.field).toMatchObject({ type: 'text', defaultValue: 'أخبار NEWS' });
    expect(playout?.binding.targetProperty).toBe('items.headline.content');
  });

  it('updates nested text without changing item identity, width or scroll settings', () => {
    const ticker = createLayerOfKind('ticker');
    if (ticker.element.type !== 'ticker') throw new Error('Expected ticker.');
    ticker.element.items = [
      { id: 'headline', width: 640, element: createTextElement({ content: 'Old headline' }) },
    ];
    ticker.bindings = [{ fieldId: 'headline-text', targetProperty: 'items.headline.content' }];
    const resolved = resolveDesignerElement(ticker, { 'headline-text': 'Updated headline' });
    expect(resolved).toMatchObject({
      type: 'ticker',
      speedPixelsPerSecond: ticker.element.speedPixelsPerSecond,
      items: [{ id: 'headline', width: 640, element: { content: 'Updated headline' } }],
    });
    expect(ticker.element.items[0]!.element).toMatchObject({ content: 'Old headline' });
  });
});
