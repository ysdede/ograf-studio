import { describe, expect, it } from 'vitest';
import {
  createDefaultTransform,
  createDefaultGradient,
  createPathElement,
  createTextElement,
} from '@ograf-editor/scene-model';
import {
  applyCompiledTextPaths,
  assertTextPathFxSupported,
  cachedTextPathGeometry,
  layoutDirectionalPathUnits,
  lineBoxBaseline,
  resolveTextPathPaint,
  svgLinearGradient,
  textPathAdvance,
} from './textPathRendering';
import { setTextGradientSource } from './textGradientTint';
import { resolveBoundElement } from './renderElement';
import type { CompiledGraphicDescriptor, CompiledLayer } from '@ograf-editor/ograf-types';
import type { CompiledLayerVisualState } from './loopRendering';

describe('guarded path text runtime', () => {
  it('reuses sampled geometry for unchanged frames and invalidates when the path moves', () => {
    const content = {} as HTMLElement;
    const path = createPathElement({ d: 'M0 0 L100 0', viewBoxWidth: 100, viewBoxHeight: 100 });
    const transform = createDefaultTransform({ x: 0, y: 0, width: 100, height: 100 });
    const first = cachedTextPathGeometry(content, path, transform, transform);
    expect(cachedTextPathGeometry(content, path, { ...transform }, { ...transform })).toBe(first);
    expect(
      cachedTextPathGeometry(
        content,
        path,
        { ...transform, x: 500, y: 300 },
        { ...transform, x: 500, y: 300 },
      ),
    ).toBe(first);
    expect(cachedTextPathGeometry(content, path, { ...transform, x: 1 }, transform)).not.toBe(
      first,
    );
  });
  it('hides glyphs for a collapsed animated path and recovers when it expands', () => {
    const content = {} as HTMLElement;
    const path = createPathElement({ d: 'M0 0 L100 0', viewBoxWidth: 100, viewBoxHeight: 100 });
    const target = createDefaultTransform({ x: 0, y: 0, width: 100, height: 100 });
    const collapsed = cachedTextPathGeometry(content, path, { ...target, width: 0 }, target);
    expect(collapsed.length).toBe(0);
    expect(collapsed.sample(0)).toBeNull();
    expect(cachedTextPathGeometry(content, path, target, target).length).toBeGreaterThan(0);
  });
  it('includes letter spacing in each glyph advance', () => {
    expect(textPathAdvance(30, 50, 8)).toBe(28);
    expect(() => textPathAdvance(30, 35, -8)).toThrow(/invalid/);
  });
  it('places RTL words in visual reverse order while preserving their widths', () => {
    const path = createPathElement({ d: 'M0 0 L100 0', viewBoxWidth: 100, viewBoxHeight: 100 });
    const transform = createDefaultTransform({ x: 0, y: 0, width: 100, height: 100 });
    const geometry = cachedTextPathGeometry({} as HTMLElement, path, transform, transform);
    const words = layoutDirectionalPathUnits(geometry, [20, 5, 30], 0, 'start', true);
    expect(words[0]!.x).toBeGreaterThan(words[2]!.x);
    expect(words.map((word) => word?.width)).toEqual([20, 5, 30]);
  });
  it('uses the currently sampled gradient rather than the authored stop positions', () => {
    const content = {} as HTMLElement;
    const authored = createDefaultGradient();
    const sampled = {
      ...authored,
      stops: authored.stops.map((stop, index) => (index ? stop : { ...stop, offset: 0.25 })),
    };
    setTextGradientSource(content, sampled);
    expect(resolveTextPathPaint(content, authored)).toBe(sampled);
    expect(resolveTextPathPaint(content, '#ffffff')).toBe('#ffffff');
  });
  it('explicitly rejects unverified count/roll, crawl and transform FX combinations', () => {
    const text = createTextElement();
    expect(() => assertTextPathFxSupported(text)).not.toThrow();
    expect(() =>
      assertTextPathFxSupported({
        ...text,
        textAnimation: { ...text.textAnimation, type: 'roll-up' },
      }),
    ).not.toThrow();
    expect(() =>
      assertTextPathFxSupported({
        ...text,
        textAnimation: { ...text.textAnimation, type: 'count-up' },
      }),
    ).not.toThrow();
    expect(() =>
      assertTextPathFxSupported({
        ...text,
        textAnimation: { ...text.textAnimation, type: 'rise', split: 'word' },
      }),
    ).toThrow(/grapheme splitting/);
  });
  it('rejects overlong or unsupported bound updates before rendering them', () => {
    const compiled = {
      id: 'title',
      name: 'Title',
      element: createTextElement(),
      bindings: [{ dataKey: 'headline', targetProperty: 'content' }],
      textPath: { sourceLayerId: 'path', startOffset: 0, alignment: 'start' },
    } as unknown as CompiledLayer;
    expect(resolveBoundElement(compiled, { headline: 'NEWS' })).toMatchObject({ content: 'NEWS' });
    expect(() => resolveBoundElement(compiled, { headline: 'A'.repeat(513) })).toThrow(
      /512 graphemes/,
    );
    expect(() => resolveBoundElement(compiled, { headline: 'مرحبا' })).toThrow(
      /contextual-shaping/,
    );
    expect(resolveBoundElement(compiled, { headline: 'NEWS' })).toMatchObject({ content: 'NEWS' });
  });
  it('skips a text path layer that is not mounted or sampled yet instead of throwing', () => {
    const layer = {
      id: 'kicker',
      element: createTextElement(),
      textPath: { sourceLayerId: 'arc', startOffset: 0, alignment: 'start' },
    };
    const descriptor = { layers: [layer] } as unknown as CompiledGraphicDescriptor;
    expect(() => applyCompiledTextPaths(descriptor, new Map(), new Map())).not.toThrow();
  });
  it('names the layer when a text path source is missing', () => {
    const layer = {
      id: 'kicker',
      element: createTextElement(),
      textPath: { sourceLayerId: 'arc', startOffset: 0, alignment: 'start' },
    };
    const descriptor = { layers: [layer] } as unknown as CompiledGraphicDescriptor;
    const state = {} as CompiledLayerVisualState;
    const host = { querySelector: () => ({}) } as unknown as HTMLElement;
    expect(() =>
      applyCompiledTextPaths(
        descriptor,
        new Map([
          ['arc', state],
          ['kicker', state],
        ]),
        new Map([['kicker', host]]),
      ),
    ).toThrow(/source is unavailable for kicker/);
  });
  it('maps a CSS linear gradient to the SVG vector the CSS gradient line would have', () => {
    // 90deg runs left to right through the box centre; stops at 0 and 1 cover the full width.
    const flat = svgLinearGradient(40, 20, 90, [
      { color: 'red', offset: 0 },
      { color: 'blue', offset: 1 },
    ]);
    expect(flat.x1).toBeCloseTo(0);
    expect(flat.x2).toBeCloseTo(40);
    expect(flat.y1).toBeCloseTo(10);
    expect(flat.y2).toBeCloseTo(10);
    // Stops outside 0..1 narrow or extend the vector and rescale the offsets into 0..1.
    const outside = svgLinearGradient(40, 20, 90, [
      { color: 'red', offset: 1.5 },
      { color: 'white', offset: 2 },
      { color: 'blue', offset: 2.5 },
    ]);
    expect(outside.x1).toBeCloseTo(60);
    expect(outside.x2).toBeCloseTo(100);
    expect(outside.stops.map((stop) => stop.offset)).toEqual([0, 0.5, 1]);
    // A tilted line is as long as the box projected onto it.
    const tilted = svgLinearGradient(30, 40, 0, [
      { color: 'red', offset: 0 },
      { color: 'blue', offset: 1 },
    ]);
    expect(Math.hypot(tilted.x2 - tilted.x1, tilted.y2 - tilted.y1)).toBeCloseTo(40);
  });
  it('puts the baseline where Chromium paints it inside a line box with leading', () => {
    // Negative leading: 56px line, 53 + 14 content area; half-leading -5.5 floors to -6.
    expect(lineBoxBaseline(53, 14, 56)).toBe(47);
    // Positive leading is split evenly, rounding down.
    expect(lineBoxBaseline(40.4, 10.2, 61)).toBe(40 + 5);
    // A line height equal to the content area leaves the baseline at the ascent.
    expect(lineBoxBaseline(53, 14, 67)).toBe(53);
  });
});
