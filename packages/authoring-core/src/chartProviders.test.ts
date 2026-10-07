import { describe, expect, it } from 'vitest';
import {
  createChartLayer,
  createLayerKeyframe,
  createProject,
  createRendererPluginSnapshot,
  defaultTransformFor,
} from '@ograf-editor/scene-model';
import { AuthoringSession } from './session';

function fixture() {
  const project = createProject();
  const plugin = createRendererPluginSnapshot({
    manifest: {
      schemaVersion: 1,
      apiVersion: 1,
      kind: 'chart',
      id: 'test.chart',
      version: '1.0.0',
      name: 'Chart provider',
      presets: ['bar'],
      license: 'MIT',
    },
    source:
      'export default {apiVersion:1,create(){return {renderAtFrame(){},update(){},dispose(){}}}};',
    licenseText: 'Test plugin license',
  });
  project.compositions[0]!.rendererPlugins = [plugin];
  const provider = {
    id: plugin.manifest.id,
    version: plugin.manifest.version,
    sha256: plugin.sha256,
  };
  return { project, plugin, provider };
}

describe('explicit chart renderer provider authoring', () => {
  it.each([undefined, null])(
    'rejects provider %j chart creation atomically without an implicit fallback',
    (provider) => {
      const { project } = fixture();
      const session = new AuthoringSession(project);
      const before = session.snapshot();
      expect(() =>
        session.apply({
          expectedRevision: 0,
          operations: [
            { type: 'add_layer', kind: 'rectangle' },
            { type: 'add_layer', kind: 'chart', element: { provider } },
          ],
        }),
      ).toThrow('explicit pinned renderer provider');
      expect(session.snapshot()).toEqual(before);
    },
  );

  it('rejects a provider not present in this composition instead of selecting another version', () => {
    const { project, provider } = fixture();
    const session = new AuthoringSession(project);
    expect(() =>
      session.apply({
        expectedRevision: 0,
        operations: [
          {
            type: 'add_layer',
            kind: 'chart',
            element: { provider: { ...provider, version: '2.0.0' } },
          },
        ],
      }),
    ).toThrow('pinned catalog');
    expect(session.revision).toBe(0);
  });

  it('creates a chart from an exact pin and rejects clearing it or changing to an unsupported preset', () => {
    const { project, provider } = fixture();
    const session = new AuthoringSession(project);
    const created = session.apply({
      expectedRevision: 0,
      operations: [{ type: 'add_layer', id: 'chart', kind: 'chart', element: { provider } }],
    });
    expect(created.validation.errors).toEqual([]);
    expect(created.project.compositions[0]!.layers[0]!.element).toMatchObject({ provider });
    for (const patch of [{ provider: null }, { provider: undefined }, { preset: 'pie' }]) {
      expect(() =>
        session.apply({
          expectedRevision: 1,
          operations: [{ type: 'update_element', layerId: 'chart', patch }],
        }),
      ).toThrow(/explicit pinned|does not support/);
      expect(session.snapshot().project).toEqual(created.project);
      expect(session.revision).toBe(1);
    }
  });

  it('keeps an unassigned legacy chart editable and repairs it only through an explicit reference', () => {
    const { project, provider } = fixture();
    const chart = createChartLayer();
    chart.keyframes = [createLayerKeyframe(0, defaultTransformFor('chart'))];
    project.compositions[0]!.layers = [chart];
    const session = new AuthoringSession(project);
    expect(session.snapshot().validation.valid).toBe(true);
    expect(session.snapshot().validation.warnings.join(' ')).toContain(
      'no assigned chart renderer',
    );
    const edited = session.apply({
      expectedRevision: 0,
      operations: [{ type: 'update_element', layerId: chart.id, patch: { fontSize: 36 } }],
    });
    expect(edited.project.compositions[0]!.layers[0]!.element).toMatchObject({
      fontSize: 36,
      provider: null,
    });
    const repaired = session.apply({
      expectedRevision: 1,
      operations: [{ type: 'update_element', layerId: chart.id, patch: { provider } }],
    });
    expect(repaired.validation.errors).toEqual([]);
    expect(repaired.validation.warnings.join(' ')).not.toContain('no assigned chart renderer');
    expect(repaired.project.compositions[0]!.layers[0]!.element).toMatchObject({ provider });
  });
});
