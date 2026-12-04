import { describe, expect, it } from 'vitest';
import { createMediaPaint, createProject, createRectangleLayer } from '@ograf-editor/scene-model';
import { buildExportArtifactsWithRuntime } from './buildExportArtifacts';

describe('scene renderer export', () => {
  const source = 'export function createScene3d() {} // fixture-renderer-bytes';
  function sample(includeScene: boolean) {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createRectangleLayer();
    composition.layers.push(layer);
    if (layer.element.type !== 'rectangle') throw new Error('Expected a rectangle');
    if (includeScene)
      layer.element.fill = createMediaPaint({
        source: { kind: 'live', tag: 'Background' },
        scene3d: {
          apiVersion: 1,
          provider: 'fixture.scene',
          preset: 'demo',
          enterMs: 600,
          exitMs: 400,
        },
      });
    return { project, composition };
  }

  it('includes only the renderer that a scene uses', () => {
    const { project, composition } = sample(true);
    const result = buildExportArtifactsWithRuntime(
      project,
      composition,
      'class GraphicElement {}',
      undefined,
      [{ id: 'fixture.scene', source }],
    );
    expect(result.errors.filter((error) => /fixture\.scene/.test(error))).toEqual([]);
    expect(result.resources.find((resource) => resource.data === source)?.path).toMatch(
      /^scene-renderers\//,
    );
    expect(result.mainJs).toContain('registerSceneRenderer');
  });

  it('leaves conventional exports identical with or without an installed renderer', () => {
    const { project, composition } = sample(false);
    expect(
      buildExportArtifactsWithRuntime(project, composition, 'class GraphicElement {}', undefined, [
        { id: 'fixture.scene', source },
      ]),
    ).toEqual(buildExportArtifactsWithRuntime(project, composition, 'class GraphicElement {}'));
  });

  it('reports a missing package before certifying a scene export', () => {
    const { project, composition } = sample(true);
    const result = buildExportArtifactsWithRuntime(project, composition, 'class GraphicElement {}');
    expect(result.errors).toContain('3D scene renderer fixture.scene is not installed.');
  });
});
