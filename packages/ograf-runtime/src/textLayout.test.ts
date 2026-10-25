import { describe, expect, it } from 'vitest';
import { textLayoutFitsBox, textRectangleUnion } from './textLayout';
const rect = (left: number, top: number, width: number, height: number) => ({
  left,
  top,
  right: left + width,
  bottom: top + height,
  width,
  height,
});

describe('full text geometry', () => {
  it('measures the union of adjacent rich runs rather than the longest fragment', () => {
    expect(
      textRectangleUnion(
        [rect(100, 20, 70, 30), rect(170, 22, 60, 28)],
        { left: 100, top: 20 },
        36,
      ),
    ).toEqual({ left: 0, top: 0, right: 130, bottom: 30, width: 130, height: 30, lines: 1 });
  });
  it('retains separate wrapped lines and the authored line grid', () => {
    expect(
      textRectangleUnion([rect(100, 20, 70, 55), rect(100, 68, 60, 55)], { left: 100, top: 20 }, 48)
        .lines,
    ).toBe(2);
  });
  it('rejects shifted bounds even when scalar dimensions fit', () => {
    const shifted = textRectangleUnion([rect(0, -5, 100, 50)], { left: 0, top: 0 });
    expect(shifted.height).toBe(50);
    expect(textLayoutFitsBox(shifted, 100, 50)).toBe(false);
    expect(
      textLayoutFitsBox(textRectangleUnion([rect(0, 5, 100, 50)], { left: 0, top: 0 }), 100, 50),
    ).toBe(false);
  });
  it.each([
    ['left', -1 / 64, 0, 100, 50],
    ['top', 0, -3 / 64, 100, 50],
    ['right', 0, 0, 100 + 1 / 64, 50],
    ['bottom', 0, 0, 100, 50 + 1 / 64],
    ['observed Turkish headline', 0, 0, 100 + 27 / 64, 50],
    ['observed wide headline', 0, 0, 100 + 16 / 64, 50],
  ])('rejects browser-quantized overflow at %s', (_edge, left, top, width, height) => {
    const bounds = textRectangleUnion(
      [rect(Number(left), Number(top), Number(width), Number(height))],
      { left: 0, top: 0 },
    );
    expect(textLayoutFitsBox(bounds, 100, 50)).toBe(false);
  });
  it('allows only numerical noise within 0.001 CSS pixels at all edges', () => {
    const bounds = textRectangleUnion([rect(-0.0005, -0.0005, 100.001, 50.001)], {
      left: 0,
      top: 0,
    });
    expect(textLayoutFitsBox(bounds, 100, 50)).toBe(true);
    expect(
      textLayoutFitsBox(
        textRectangleUnion([rect(0, 0, 100.0011, 50)], { left: 0, top: 0 }),
        100,
        50,
      ),
    ).toBe(false);
  });
  it('accounts for both stroke edges and squeeze scale', () => {
    const exact = textRectangleUnion([rect(1, 1, 98, 48)], { left: 0, top: 0 });
    expect(textLayoutFitsBox(exact, 100, 50, 2)).toBe(true);
    expect(textLayoutFitsBox(exact, 100, 50, 4)).toBe(false);
    expect(textLayoutFitsBox(exact, 100, 50, 4, 0.5, 0.5)).toBe(true);
  });
});
