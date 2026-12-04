import { describe, expect, it } from 'vitest';
import { createMediaPaint, normalizeMediaPaint, validateMediaPaint } from './mediaPaint';

describe('scene renderer documents', () => {
  it('upgrades an unversioned Hub scene and preserves operator edits', () => {
    const paint = createMediaPaint({
      source: { kind: 'live', tag: 'Background' },
      scene3d: {
        provider: 'studiofx-bc2e48b',
        preset: 'fx02-frosted-glass',
        enterMs: 600,
        exitMs: 400,
        rotationY: 25,
      },
    });
    expect(paint.scene3d).toMatchObject({ apiVersion: 1, rotationY: 25 });
    expect(normalizeMediaPaint(JSON.parse(JSON.stringify(paint)))).toEqual(paint);
  });

  it('preserves a separately installed provider and rejects unknown contract versions', () => {
    const paint = createMediaPaint({
      source: { kind: 'live', tag: 'Background' },
      scene3d: {
        apiVersion: 1,
        provider: 'example.scene',
        preset: 'demo',
        enterMs: 600,
        exitMs: 400,
      },
    });
    expect(validateMediaPaint(paint)).toEqual([]);
    expect(
      validateMediaPaint({ ...paint, scene3d: { ...paint.scene3d!, apiVersion: 2 } }),
    ).toContain('Unsupported 3D scene renderer API version');
  });
});
