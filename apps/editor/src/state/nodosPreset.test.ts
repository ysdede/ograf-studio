import { describe, expect, it, vi } from 'vitest';
import { createHash } from 'node:crypto';
import { createFieldDefinition, createProject } from '@ograf-editor/scene-model';
import { createProjectSet } from './projectSet';
import {
  buildNodosPresetDefinition,
  buildNodosRendererPage,
  NODOS_ELECTRONODE_CLASS,
  NODOS_RENDERER_PAGE,
  nodosPresetName,
  nodosTemplatePresetName,
} from './nodosPreset';

function composition() {
  const project = createProject();
  const main = project.compositions[0]!;
  main.width = 1920;
  main.height = 1080;
  main.frameRate = 29.97;
  return main;
}

describe('Nodos preset', () => {
  it.each([
    ['project UUID', createProject().id],
    ['template UUID', createProjectSet('Test', createProject()).templates[0]!.id],
    ['Unicode', '時計-İstanbul-📈'],
    ['long identity', 'template-long-identity-'.repeat(1000)],
  ])('sends a bounded complete preset accepted by the server for %s', async (_label, id) => {
    const name = nodosTemplatePresetName(id);
    expect(name).toHaveLength(79);
    expect(name).toBe(`ograf.template_${createHash('sha256').update(id, 'utf8').digest('hex')}`);
    // Load the real server contract without making the editor TypeScript project own server sources.
    const { nodosSendMessageSchema } = await vi.importActual<{
      nodosSendMessageSchema: { parse(value: unknown): unknown };
    }>('../../../mcp-server/src/nodos/nodosPresets');
    const request = {
      type: 'nodos.send',
      requestId: 'contract-check',
      address: 'localhost:50052',
      preset: {
        ...buildNodosPresetDefinition(composition(), {
          displayName: 'Display name',
          category: 'OGraf',
        }),
        name,
      },
      files: [{ path: NODOS_RENDERER_PAGE, base64: 'eA==' }],
    };
    expect(nodosSendMessageSchema.parse(request)).toEqual(request);
  });
  it('gives distinct template identities distinct sync classes without slug collisions', () => {
    expect(nodosTemplatePresetName('template-a')).not.toBe(nodosTemplatePresetName('template_a'));
    expect(nodosTemplatePresetName('template-a')).toBe(nodosTemplatePresetName('template-a'));
    expect(nodosTemplatePresetName('template-a')).toMatch(/^ograf\.[A-Za-z0-9_]+$/);
  });
  it('names the preset from its display name, in the ograf namespace', () => {
    expect(nodosPresetName('Lower Third — Breaking')).toBe('ograf.Lower_Third_Breaking');
    expect(nodosPresetName('Şampiyon')).toBe('ograf.Sampiyon');
    expect(nodosPresetName('   ')).toBe('ograf.graphic');
  });

  it('defines an ElectroNode preset that loads the renderer page at the composition size', () => {
    const preset = buildNodosPresetDefinition(composition(), {
      displayName: 'Lower Third',
      category: 'OGraf|News',
    });
    expect(preset.name).toBe('ograf.Lower_Third');
    expect(preset.menu_info).toEqual({ display_name: 'Lower Third', category: 'OGraf|News' });
    expect(preset.node.class_name).toBe(NODOS_ELECTRONODE_CLASS);
    expect(preset.node.display_name).toBe('Lower Third');
    expect(preset.node.pins).toEqual([
      { name: 'URL', type_name: 'string', data: NODOS_RENDERER_PAGE },
      { name: 'Width', type_name: 'uint', data: 1920 },
      { name: 'Height', type_name: 'uint', data: 1080 },
      { name: 'FrameRate', type_name: 'uint', data: 30 },
    ]);
  });

  it('gives every data field a pin holding its default, in the Nodos type it travels as', () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('text', {
        key: 'headline',
        label: 'Headline',
        description: 'Main line',
        defaultValue: 'Breaking',
      }),
      createFieldDefinition('number', { key: 'scale', defaultValue: 1.5 }),
      createFieldDefinition('integer', { key: 'count', defaultValue: 3 }),
      createFieldDefinition('boolean', { key: 'live', defaultValue: true }),
      createFieldDefinition('select-multiple', { key: 'tags', defaultValue: ['a', 'b'] }),
    ];
    const pins = buildNodosPresetDefinition(main, {
      displayName: 'News',
      category: 'OGraf',
    }).node.pins.slice(4);
    expect(pins).toEqual([
      {
        name: 'headline',
        display_name: 'Headline',
        description: 'Main line',
        type_name: 'string',
        show_as: 'PROPERTY',
        can_show_as: 'INPUT_PIN_OR_PROPERTY',
        data: 'Breaking',
      },
      expect.objectContaining({ name: 'scale', type_name: 'double', data: 1.5 }),
      expect.objectContaining({ name: 'count', type_name: 'int', data: 3 }),
      expect.objectContaining({ name: 'live', type_name: 'bool', data: true }),
      expect.objectContaining({
        name: 'tags',
        type_name: 'string',
        show_as: 'INPUT_PIN',
        data: '["a","b"]',
      }),
    ]);
  });

  it('refuses a data field named like a pin every ElectroNode has', () => {
    const main = composition();
    main.dataFields = [createFieldDefinition('text', { key: 'Width', defaultValue: 'x' })];
    expect(() =>
      buildNodosPresetDefinition(main, { displayName: 'News', category: 'OGraf' }),
    ).toThrow(/Rename the data field "Width"/);
  });

  it('passes changed data pins to the graphic and decodes JSON fields', () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('text', { key: 'headline', defaultValue: 'Breaking' }),
      createFieldDefinition('select-multiple', { key: 'tags', defaultValue: [] }),
    ];
    const page = buildNodosRendererPage('News', main);
    expect(page).toContain('window.nodos?.onData(');
    expect(page).toContain('graphic.updateAction({ data })');
    expect(page).toContain('const jsonFields = new Set(["tags"]);');
  });

  it('plays the graphic with its default data and keeps the data from closing the script', () => {
    const main = composition();
    main.dataFields = [
      createFieldDefinition('text', { key: 'headline', defaultValue: '</script><b>' }),
    ];
    const page = buildNodosRendererPage('News', main);
    expect(page).toContain("import Graphic from './main.js';");
    expect(page).toContain('"renderType":"realtime"');
    expect(page).toContain('"resolution":{"width":1920,"height":1080}');
    expect(page).toContain('"headline":"\\u003c/script>\\u003cb>"');
    expect(page).not.toContain('</script><b>');
    expect(page).toContain('graphic.playAction({ delta: 1 })');
  });
});
