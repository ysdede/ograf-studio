import { describe, expect, it, vi } from 'vitest';
import { textLayoutFitsBox } from './textLayout';
import {
  applyTextStrokeStyle,
  calculateTextSqueezeScale,
  findFittedFontSize,
  lottieBackingSizeForLayer,
} from './renderElement';

describe('text squeeze scaling', () => {
  it('calculates independent horizontal and vertical glyph scales', () => {
    expect(
      calculateTextSqueezeScale({
        boxWidth: 600,
        boxHeight: 120,
        naturalWidth: 300,
        naturalHeight: 80,
      }),
    ).toEqual({ scaleX: 2, scaleY: 1.5, degenerate: false });
  });
});

describe('text stroke rendering', () => {
  it('paints the outline behind the glyph fill with portable authored values', () => {
    const style = {} as CSSStyleDeclaration;

    applyTextStrokeStyle(style, '#101820', 4);

    expect(style.webkitTextStrokeColor).toBe('#101820');
    expect(style.webkitTextStrokeWidth).toBe('4px');
    expect(style.paintOrder).toBe('stroke fill');
  });

  it('retains stroke colour and paint order at zero width for later animation', () => {
    const style = {} as CSSStyleDeclaration;

    applyTextStrokeStyle(style, '#ffcc00', 0);

    expect(style.webkitTextStrokeColor).toBe('#ffcc00');
    expect(style.webkitTextStrokeWidth).toBe('0px');
    expect(style.paintOrder).toBe('stroke fill');
  });
});

describe('text fitting', () => {
  it('keeps an already fitting authored size with one layout probe', () => {
    const fits = vi.fn(() => true);
    expect(
      findFittedFontSize({
        mode: 'shrink-to-fit',
        authoredFontSize: 32.37,
        minFontSize: 12,
        fits,
      }),
    ).toEqual({ fontSize: 32.37, ratio: 1, degenerate: false });
    expect(fits).toHaveBeenCalledTimes(1);
  });

  it('returns a strictly contained fit after font-size quantization', () => {
    // Model a browser layout quantum at the last fitting font size.
    const fits = (size: number) =>
      textLayoutFitsBox(
        {
          left: 0,
          top: 0,
          right: Math.ceil(size * 2 * 64) / 64,
          bottom: 30,
          width: Math.ceil(size * 2 * 64) / 64,
          height: 30,
          lines: 1,
        },
        100,
        30,
      );
    const result = findFittedFontSize({
      mode: 'fit-to-width',
      authoredFontSize: 48,
      minFontSize: 24,
      fits,
    });
    expect(result.degenerate).toBe(false);
    expect(result.fontSize).toBeLessThanOrEqual(50);
    expect(fits(result.fontSize)).toBe(true);
  });

  it('keeps shrink-to-fit below the authored size and above its legibility floor', () => {
    const result = findFittedFontSize({
      mode: 'shrink-to-fit',
      authoredFontSize: 80,
      minFontSize: 40,
      fits: (fontSize) => fontSize <= 52.35,
    });

    expect(result.fontSize).toBe(52.3);
    expect(result.ratio).toBeCloseTo(52.3 / 80);
    expect(result.degenerate).toBe(false);
  });

  it('preserves the authored shrink-to-fit ceiling exactly when it fits', () => {
    const result = findFittedFontSize({
      mode: 'shrink-to-fit',
      authoredFontSize: 52,
      minFontSize: 30,
      fits: (fontSize) => fontSize <= 52,
    });

    expect(result).toEqual({ fontSize: 52, ratio: 1, degenerate: false });
  });

  it('preserves a fractional authored shrink-to-fit size when it fits', () => {
    const result = findFittedFontSize({
      mode: 'shrink-to-fit',
      authoredFontSize: 52.05,
      minFontSize: 30,
      fits: (fontSize) => fontSize <= 52.05,
    });

    expect(result).toEqual({ fontSize: 52.05, ratio: 1, degenerate: false });
  });
  it('allows fit-to-width to grow beyond the authored size and fill the limiting axis', () => {
    const result = findFittedFontSize({
      mode: 'fit-to-width',
      authoredFontSize: 48,
      minFontSize: 24,
      fits: (fontSize) => fontSize <= 137.65,
    });

    expect(result.fontSize).toBe(137.6);
    expect(result.ratio).toBeGreaterThan(1);
    expect(result.degenerate).toBe(false);
  });

  it('marks an unfit result at the mode floor as degenerate', () => {
    expect(
      findFittedFontSize({
        mode: 'fit-to-width',
        authoredFontSize: 48,
        minFontSize: 24,
        fits: () => false,
      }),
    ).toEqual({ fontSize: 0.1, ratio: 0.1 / 48, degenerate: true });
  });
});

describe('fit-to-width measurable search boundary', () => {
  it('finds a real fit when the fractional search floor has no glyph geometry', () => {
    const result = findFittedFontSize({
      mode: 'fit-to-width',
      authoredFontSize: 48,
      minFontSize: 18,
      fits: (size) => size >= 1 && size <= 37.65,
      measurable: (size) => size >= 1,
    });
    expect(result).toEqual({ fontSize: 37.6, ratio: 37.6 / 48, degenerate: false });
  });
  it('does not skip a narrow feasible interval above the measurable threshold', () => {
    const fits = (size: number) => size >= 0.5 && size <= 0.6;
    const result = findFittedFontSize({
      mode: 'fit-to-width',
      authoredFontSize: 48,
      minFontSize: 18,
      fits,
      measurable: (size) => size >= 0.5,
    });
    expect(fits(result.fontSize)).toBe(true);
    expect(result.degenerate).toBe(false);
  });
  it('keeps the validated subpixel boundary when decimal rounding loses glyph geometry', () => {
    const result = findFittedFontSize({
      mode: 'fit-to-width',
      authoredFontSize: 1.55,
      minFontSize: 1,
      fits: (size) => size >= 1.51 && size <= 1.55,
      measurable: (size) => size >= 1.51,
    });
    expect(result.fontSize).toBe(1.55);
    expect(result.degenerate).toBe(false);
    expect(result.fontSize >= 1.51 && result.fontSize <= 1.55).toBe(true);
  });
});

describe('Lottie backing size', () => {
  it('uses the maximum lifecycle, property-track, and local-loop dimensions', () => {
    expect(
      lottieBackingSizeForLayer({
        keyframes: [
          { transform: { width: 1, height: 1 } },
          { transform: { width: 320, height: 90 } },
        ],
        animationTracks: {
          width: [{ value: 400.2 }],
          height: [{ value: 120.1 }],
        },
        loop: {
          tracks: {
            width: [{ value: 384 }],
            height: [{ value: 144.4 }],
          },
        },
      }),
    ).toEqual({ width: 401, height: 145 });
  });

  it('caps pathological authored maxima to a bounded backing allocation', () => {
    const size = lottieBackingSizeForLayer({
      keyframes: [{ transform: { width: 1_000_000_000, height: 1_000_000_000 } }],
      animationTracks: {},
      loop: null,
    });
    expect(size).toEqual({ width: 4096, height: 4096 });
  });
});
