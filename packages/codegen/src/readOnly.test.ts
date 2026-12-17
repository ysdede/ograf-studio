import { describe, expect, it } from 'vitest';
import { createFieldDefinition, createProject } from '@ograf-editor/scene-model';
import { validateManifest } from '@ograf-editor/validation';
import { buildExportArtifactsWithRuntime } from './buildExportArtifacts';
import { getExportProfile } from './exportProfiles';

type Property = {
  readOnly?: true;
  default?: unknown;
  properties?: Record<string, Property>;
  items?: Property;
};

function build(patch: (project: ReturnType<typeof createProject>) => void) {
  const project = createProject({ supportsNonRealTime: false });
  patch(project);
  return buildExportArtifactsWithRuntime(
    project,
    project.compositions[0]!,
    'class GraphicElement {}',
    getExportProfile('realtime'),
  );
}

describe('read-only data fields', () => {
  it('exports JSON Schema readOnly for a field and keeps its default byte for byte', () => {
    const config = { version: 1, slots: [{ id: 'main', box: [0, 0, 640, 400] }] };
    const result = build((project) => {
      project.compositions[0]!.dataFields = [
        createFieldDefinition('object', {
          key: 'layout',
          readOnly: true,
          defaultValue: config as never,
        }),
        createFieldDefinition('text', { key: 'title' }),
      ];
    });
    expect(result.valid, result.errors.join('\n')).toBe(true);
    const properties = (result.manifest.schema as { properties: Record<string, Property> })
      .properties;
    expect(properties.layout!.readOnly).toBe(true);
    expect(properties.title).not.toHaveProperty('readOnly');
    expect(JSON.stringify(properties.layout!.default)).toBe(JSON.stringify(config));
    expect(validateManifest(result.manifest).valid).toBe(true);
  });

  it('marks nested object properties and array items', () => {
    const result = build((project) => {
      project.compositions[0]!.dataFields = [
        createFieldDefinition('object', {
          key: 'group',
          properties: [
            createFieldDefinition('text', { key: 'fixed', readOnly: true }),
            createFieldDefinition('text', { key: 'free' }),
          ],
        }),
        createFieldDefinition('array', {
          key: 'rows',
          items: createFieldDefinition('text', { key: 'item', readOnly: true }),
        }),
      ];
    });
    const properties = (result.manifest.schema as { properties: Record<string, Property> })
      .properties;
    expect(properties.group!.properties!.fixed!.readOnly).toBe(true);
    expect(properties.group!.properties!.free).not.toHaveProperty('readOnly');
    expect(properties.rows!.items!.readOnly).toBe(true);
    expect(properties.group).not.toHaveProperty('readOnly');
  });

  it('adds nothing for a project without read-only fields', () => {
    const result = build((project) => {
      project.compositions[0]!.dataFields = [createFieldDefinition('text', { key: 'title' })];
    });
    expect(JSON.stringify(result.manifest.schema)).not.toContain('readOnly');
  });
});
