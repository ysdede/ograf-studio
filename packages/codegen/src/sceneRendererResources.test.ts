import { describe, expect, it } from 'vitest';
import { rendererPackageSha256 } from '@ograf-editor/scene-model';
import { loadSceneRendererPackages } from './sceneRendererResources';

describe('trusted scene renderer installation', () => {
  const bytes = new TextEncoder().encode('export async function createScene3d() {}');
  const entry = { id: 'example.scene', apiVersion: 1, sha256: rendererPackageSha256(bytes) };

  it('loads only the module selected by the index', async () => {
    const resolved: string[] = [];
    const result = await loadSceneRendererPackages([entry], async (path) => {
      resolved.push(path);
      return bytes;
    });
    expect(resolved).toEqual(['example.scene/renderer.js']);
    expect(result).toEqual([{ id: entry.id, source: new TextDecoder().decode(bytes) }]);
  });

  it('rejects an unknown version and package bytes that do not match the index', async () => {
    await expect(
      loadSceneRendererPackages([{ ...entry, apiVersion: 2 }], async () => bytes),
    ).rejects.toThrow('Invalid Studio scene renderer entry');
    await expect(
      loadSceneRendererPackages([entry], async () => new Uint8Array([1])),
    ).rejects.toThrow('Package digest mismatch');
  });
});
