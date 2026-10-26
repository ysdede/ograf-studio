import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFieldDefinition, createProject } from '@ograf-editor/scene-model';
import { buildNodosPresetDefinition } from './nodosPreset';
import {
  fieldStructureForNodosType,
  loadNodosTypes,
  useNodosTypes,
  type NodosTypeList,
} from './nodosTypes';

const scalar = (base: string) => ({ base, element: 'None', fixedLength: 0 });
const TYPES: NodosTypeList = {
  objects: [
    {
      name: 'nos.fb.vec4',
      isStruct: true,
      attributes: { builtin: '' },
      fields: ['x', 'y', 'z', 'w'].map((name) => ({
        name,
        type: scalar('Float'),
        deprecated: false,
        dynamic: false,
      })),
    },
    {
      name: 'test.Lineup',
      isStruct: false,
      attributes: {},
      fields: [
        { name: 'title', type: scalar('String'), deprecated: false, dynamic: false },
        {
          name: 'side',
          type: { ...scalar('Byte'), enum: 'test.Side' },
          deprecated: false,
          dynamic: false,
        },
        {
          name: 'tint',
          type: { ...scalar('Obj'), object: 'nos.fb.vec4' },
          deprecated: false,
          dynamic: false,
        },
        {
          name: 'scores',
          type: { base: 'Vector', element: 'Int', fixedLength: 0 },
          deprecated: false,
          dynamic: false,
        },
      ],
    },
    {
      name: 'nos.sys.vulkan.Texture',
      isStruct: false,
      attributes: { resource: '' },
      fields: [{ name: 'handle', type: scalar('ULong'), deprecated: false, dynamic: false }],
    },
    {
      name: 'nos.Dict',
      isStruct: false,
      attributes: {},
      fields: [
        {
          name: 'entries',
          type: { base: 'Vector', element: 'Obj', object: 'nos.DictEntry', fixedLength: 0 },
          deprecated: false,
          dynamic: false,
        },
      ],
    },
  ],
  enums: [
    { name: 'test.Side', isUnion: false, values: ['Left', 'Right'] },
    { name: 'test.Contents', isUnion: true, values: ['NONE', 'A'] },
  ],
};

vi.mock('./agentBridge', () => ({
  requestNodosTypes: async () => ({ ok: true, ...TYPES }),
}));

describe('Nodos types for data fields', () => {
  beforeEach(async () => {
    await loadNodosTypes('localhost:50052');
  });

  it('offers the structs, tables and enums a field can hold', () => {
    expect(useNodosTypes.getState().choices).toEqual(['nos.fb.vec4', 'test.Lineup', 'test.Side']);
  });

  it('gives a field the structure of its Nodos type', () => {
    const lineup = fieldStructureForNodosType('test.Lineup', 'lineup');
    expect(lineup.type).toBe('object');
    expect(lineup.nodosType).toBe('test.Lineup');
    expect(lineup.properties.map((property) => [property.key, property.type])).toEqual([
      ['title', 'text'],
      ['side', 'select'],
      ['tint', 'object'],
      ['scores', 'array'],
    ]);
    expect(lineup.properties[1]!.options.map((option) => option.value)).toEqual(['Left', 'Right']);
    expect(
      lineup.properties[2]!.properties.map((property) => [property.key, property.type]),
    ).toEqual([
      ['x', 'number'],
      ['y', 'number'],
      ['z', 'number'],
      ['w', 'number'],
    ]);
    expect(lineup.properties[3]!.items?.type).toBe('integer');
    expect(lineup.defaultValue).toEqual({
      title: '',
      side: 'Left',
      tint: { x: 0, y: 0, z: 0, w: 0 },
      scores: [],
    });
    expect(fieldStructureForNodosType('test.Side', 'side')).toMatchObject({
      type: 'select',
      defaultValue: 'Left',
    });
  });

  it('gives a tagged field a Nodos pin of its type', () => {
    const project = createProject();
    const main = project.compositions[0]!;
    main.dataFields = [
      {
        ...createFieldDefinition('object', { key: 'tint' }),
        ...fieldStructureForNodosType('nos.fb.vec4', 'tint'),
      },
    ];
    const pin = buildNodosPresetDefinition(main, { displayName: 'News', category: 'OGraf' }).node
      .pins[4]!;
    expect(pin).toMatchObject({
      name: 'tint',
      type_name: 'nos.fb.vec4',
      data: { x: 0, y: 0, z: 0, w: 0 },
    });
  });
});
