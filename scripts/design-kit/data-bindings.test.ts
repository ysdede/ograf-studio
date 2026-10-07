import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { compileDataSchema, compileDescriptor } from '../../packages/codegen/src/index';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';
import {
  expandRuntimeCollections,
  runtimeCollectionItemSelection,
} from '../../packages/ograf-runtime/src/runtimeCollections';
import { call, connection, kitDirectory } from './kit';
import Ajv from 'ajv';
const scenarioPath = path.join(kitDirectory, 'templates/data-scenario.template.json');

function boundText(
  layer: Parameters<typeof resolveBoundElement>[0],
  data: Record<string, unknown>,
) {
  const element = resolveBoundElement(layer, data);
  if (element.type !== 'text') throw new Error('Expected a resolved text element');
  return element;
}

function representativePayload() {
  return {
    presenter: { name: 'HOST NAME', role: 'Presenter' },
    score: 0,
    enabled: false,
    caption: 'On air',
    ratio: 0.5,
    duration: 0,
    percentage: 0,
    accent: '#abcdef',
    wash: {
      type: 'linear',
      angle: 0,
      stops: [
        { offset: 0, color: '#000000', opacity: 0 },
        { offset: 1, color: '#ffffff', opacity: 1 },
      ],
    },
    portrait: 'https://example.invalid/host.png',
    logoPath: 'assets/logo.svg',
    status: 'live',
    flags: ['captions'],
    rows: [{ label: 'FIRST', score: 0 }],
  };
}

describe('native data-field and binding contract through MCP', () => {
  it('covers every field type, compiled payload boundaries, binding values, and field-reference lifecycle', async () => {
    const connected = await connection();
    const sessionId = `data-bindings-${randomUUID()}`;
    let revision = 0;
    const apply = async (operations: unknown[]) => {
      const result = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        operations,
      });
      expect(result.validation.valid, JSON.stringify(result.validation.errors)).toBe(true);
      revision = result.revision;
      return result;
    };
    const project = async () =>
      (await call(connected.client, 'get_project', { sessionId })).project;
    const rejectedApply = async (operations: unknown[]) => {
      const before = await project();
      await expect(apply(operations)).rejects.toThrow();
      expect(await project()).toEqual(before);
      expect((await call(connected.client, 'get_project', { sessionId })).revision).toBe(revision);
    };

    try {
      const created = await call(connected.client, 'create_project', {
        sessionId,
        name: 'Data contract regression',
      });
      revision = created.revision;
      const operations = JSON.parse(await fs.readFile(scenarioPath, 'utf8')) as any[];
      await apply(operations);

      const moreFields = [
        {
          type: 'add_data_field',
          fieldType: 'textarea',
          key: 'caption',
          defaultValue: 'On air',
          constraints: { minLength: 0, maxLength: 80 },
        },
        {
          type: 'add_data_field',
          fieldType: 'number',
          key: 'ratio',
          defaultValue: 0.5,
          constraints: { minimum: 0, maximum: 1, step: 0.1 },
        },
        {
          type: 'add_data_field',
          fieldType: 'duration-ms',
          key: 'duration',
          defaultValue: 0,
          constraints: { minimum: 0, maximum: 60000, step: 1 },
        },
        {
          type: 'add_data_field',
          fieldType: 'percentage',
          key: 'percentage',
          defaultValue: 0,
          constraints: { minimum: 0, maximum: 100, step: 1 },
        },
        { type: 'add_data_field', fieldType: 'color', key: 'accent', defaultValue: '#abcdef' },
        {
          type: 'add_data_field',
          fieldType: 'gradient',
          key: 'wash',
          defaultValue: {
            type: 'linear',
            angle: 0,
            stops: [
              { offset: 0, color: '#000000', opacity: 0 },
              { offset: 1, color: '#ffffff', opacity: 1 },
            ],
          },
        },
        {
          type: 'add_data_field',
          fieldType: 'image-url',
          key: 'portrait',
          defaultValue: 'https://example.invalid/host.png',
          fileExtensions: ['png'],
        },
        {
          type: 'add_data_field',
          fieldType: 'file-path',
          key: 'logoPath',
          defaultValue: 'assets/logo.svg',
          fileExtensions: ['svg'],
        },
        {
          type: 'add_data_field',
          fieldType: 'select',
          key: 'status',
          defaultValue: 'live',
          options: [
            { value: 'live', label: 'LIVE' },
            { value: 'hold', label: 'HOLD' },
          ],
        },
        {
          type: 'add_data_field',
          fieldType: 'select-multiple',
          key: 'flags',
          defaultValue: ['captions'],
          options: [
            { value: 'captions', label: 'Captions' },
            { value: 'clock', label: 'Clock' },
          ],
          constraints: { minItems: 0, maxItems: 2 },
        },
        {
          type: 'add_data_field',
          fieldType: 'array',
          key: 'rows',
          defaultValue: [{ label: 'FIRST', score: 0 }],
          constraints: { minItems: 0, maxItems: 4 },
          items: {
            key: 'row',
            fieldType: 'object',
            required: true,
            defaultValue: { label: 'FIRST', score: 0 },
            properties: [
              {
                key: 'label',
                fieldType: 'text',
                required: true,
                defaultValue: 'FIRST',
                constraints: { minLength: 1, maxLength: 12 },
              },
              {
                key: 'score',
                fieldType: 'integer',
                required: true,
                defaultValue: 0,
                constraints: { minimum: 0, maximum: 999 },
              },
            ],
          },
        },
      ];
      await apply(moreFields);
      await apply([
        {
          type: 'add_layer',
          kind: 'text',
          name: 'Row label',
          element: {
            content: 'Row fallback',
            fontFamily: 'Arial, sans-serif',
            fontSize: 20,
            minFontSize: 16,
            color: '#ffffff',
          },
        },
        { type: 'add_layer', kind: 'rectangle', name: 'Row marker', element: { fill: '#334455' } },
      ]);
      let comp = (await project()).compositions[0];
      const rowLabel = comp.layers.find((candidate: any) => candidate.name === 'Row label');
      const rowMarker = comp.layers.find((candidate: any) => candidate.name === 'Row marker');
      await apply([
        { type: 'group_layers', layerIds: [rowLabel.id, rowMarker.id] },
        {
          type: 'set_layer_bindings',
          layerId: rowLabel.id,
          bindings: [{ fieldKey: 'rows', targetProperty: 'content', sourcePath: ['label'] }],
        },
        {
          type: 'create_runtime_collection',
          fieldKey: 'rows',
          layerIds: [rowLabel.id, rowMarker.id],
          capacity: 4,
          offsetPerItem: { x: 0, y: 32 },
          itemKeyPath: ['label'],
          sortPath: ['score'],
          sortDirection: 'descending',
        },
      ]);

      // Exercise omitted type defaults, then update a field without changing its ID.
      await apply([{ type: 'add_data_field', fieldType: 'text', key: 'defaultProbe' }]);
      comp = (await project()).compositions[0];
      const types = new Set(comp.dataFields.map((field: any) => field.type));
      expect([...types].sort()).toEqual(
        [
          'array',
          'boolean',
          'color',
          'duration-ms',
          'file-path',
          'gradient',
          'image-url',
          'integer',
          'number',
          'object',
          'percentage',
          'select',
          'select-multiple',
          'text',
          'textarea',
        ].sort(),
      );
      expect(comp.dataFields.find((field: any) => field.key === 'defaultProbe')).toMatchObject({
        defaultValue: '',
        required: false,
      });
      expect(
        comp.dataFields
          .find((field: any) => field.key === 'rows')
          .items.properties.map((field: any) => field.key),
      ).toEqual(['label', 'score']);

      const schema = compileDataSchema(comp);
      const ajv = new Ajv({ allErrors: true, strict: false });
      const validate = ajv.compile(schema);
      const normal = representativePayload();
      expect(validate(normal)).toBe(true);
      expect(
        validate({
          ...normal,
          presenter: { name: 'N'.repeat(32), role: '' },
          score: 999,
          ratio: 1,
          duration: 60000,
          percentage: 100,
        }),
      ).toBe(true);
      expect(validate({ ...normal, presenter: { name: 'N'.repeat(33), role: '' } })).toBe(false);
      expect(validate({ ...normal, presenter: { name: '', role: 'Presenter' } })).toBe(false);
      expect(validate({ ...normal, presenter: { name: null, role: 'Presenter' } })).toBe(false);
      expect(validate({ ...normal, presenter: { role: 'Presenter' } })).toBe(false);
      expect(
        validate({ ...normal, presenter: { name: 'HOST NAME', role: 'Presenter' }, score: 1.5 }),
      ).toBe(false);
      expect(validate({ ...normal, accent: '#ABCDEF' })).toBe(false);
      expect(validate({ ...normal, status: 'other' })).toBe(false);
      expect(validate({ ...normal, flags: ['unknown'] })).toBe(false);
      expect(
        validate({
          ...normal,
          rows: Array.from({ length: 5 }, (_, index) => ({ label: `R${index}`, score: 0 })),
        }),
      ).toBe(false);
      // Zero and false are valid values, not missing-value sentinels.
      expect(validate({ ...normal, score: 0, enabled: false })).toBe(true);

      let descriptor = compileDescriptor(comp);
      const layer = (name: string) =>
        descriptor.layers.find(
          (candidate) =>
            candidate.id === comp.layers.find((authored: any) => authored.name === name).id,
        )!;
      const boundName = layer('Presenter name');
      const boundScore = layer('Score value');
      const boundState = layer('On-air state');
      expect(boundName.bindings[0]).toMatchObject({ dataKey: 'presenter', sourcePath: ['name'] });
      expect(boundText(boundName, normal).content).toBe('HOST NAME');
      expect(boundText(boundScore, normal).content).toBe('0');
      expect(boundText(boundState, normal).content).toBe('OFF');
      expect(boundText(boundState, { ...normal, enabled: true }).content).toBe('ON');
      // Falsy replacement values are valid map results, not fallback sentinels.
      // This uses the actual MCP-authored compiled binding with only its map varied.
      for (const mappedValue of [0, false, '']) {
        const mappedLayer = structuredClone(boundState);
        mappedLayer.bindings[0]!.valueMap = { true: mappedValue };
        expect(boundText(mappedLayer, { ...normal, enabled: true }).content).toBe(
          String(mappedValue),
        );
      }
      expect(boundText(boundName, {}).content).toBe('Authored fallback');
      expect(boundText(boundName, { presenter: { name: '', role: 'Presenter' } }).content).toBe('');
      expect(boundText(boundName, { presenter: { name: null, role: 'Presenter' } }).content).toBe(
        'null',
      );

      // Array schemas remain recursive, while the collection selects each source item before
      // object-key sourcePath resolution. The resulting index is the original payload index.
      const rowData = {
        rows: [
          { label: 'FIRST', score: 0 },
          { label: 'SECOND', score: 4 },
          { label: 'THIRD', score: 9 },
        ],
      };
      expect(validate({ ...normal, ...rowData })).toBe(true);
      const expanded = expandRuntimeCollections(descriptor);
      const rowSlots = expanded.layers.filter(
        (candidate: any) =>
          candidate.collectionItem?.collectionId === expanded.collections?.[0]?.id &&
          candidate.collectionItem?.prototypeLayerId === rowLabel.id,
      );
      expect(rowSlots).toHaveLength(4);
      const firstSlot = rowSlots.find((candidate: any) => candidate.collectionItem.slot === 0)!;
      expect(runtimeCollectionItemSelection(firstSlot, rowData)).toEqual({
        index: 2,
        key: 'THIRD',
      });
      expect(boundText(firstSlot, rowData).content).toBe('THIRD');
      expect(
        expanded.layers.find((candidate: any) => candidate.id === firstSlot.id)?.collectionItem
          ?.slot,
      ).toBe(0);

      const score = comp.dataFields.find((field: any) => field.key === 'score');
      await apply([
        { type: 'update_data_field', fieldId: score.id, key: 'points', label: 'Points' },
      ]);
      comp = (await project()).compositions[0];
      expect(comp.dataFields.find((field: any) => field.key === 'points').id).toBe(score.id);
      descriptor = compileDescriptor(comp);
      const renamedScore = layer('Score value');
      expect(renamedScore.bindings[0]!.dataKey).toBe('points');
      expect(boundText(renamedScore, { points: 0 }).content).toBe('0');

      // Build a non-default array field without a runtime collection so its nested
      // item schema and type-specific values can be replaced through real MCP calls.
      await apply([
        {
          type: 'add_data_field',
          fieldType: 'array',
          key: 'typeResetProbe',
          defaultValue: [{ caption: 'LEGACY' }],
          required: false,
          options: [{ value: 'legacy', label: 'Legacy' }],
          constraints: { minItems: 1, maxItems: 3 },
          fileExtensions: ['json'],
          items: {
            key: 'entry',
            fieldType: 'object',
            required: true,
            properties: [
              { key: 'caption', fieldType: 'text', required: false, defaultValue: 'LEGACY' },
            ],
          },
        },
      ]);
      comp = (await project()).compositions[0];
      const typeResetProbe = comp.dataFields.find((field: any) => field.key === 'typeResetProbe')!;
      expect(typeResetProbe.items.properties).toHaveLength(1);
      expect(typeResetProbe.fileExtensions).toEqual(['json']);

      const changedProbeToObject = await apply([
        {
          type: 'update_data_field',
          fieldId: typeResetProbe.id,
          fieldType: 'object',
          properties: [
            { key: 'caption', fieldType: 'text', required: false, defaultValue: 'LEGACY' },
          ],
        },
      ]);
      expect(
        changedProbeToObject.validation.valid,
        JSON.stringify(changedProbeToObject.validation.errors),
      ).toBe(true);
      comp = (await project()).compositions[0];
      const objectProbe = comp.dataFields.find((field: any) => field.id === typeResetProbe.id)!;
      expect(objectProbe).toMatchObject({
        id: typeResetProbe.id,
        type: 'object',
        defaultValue: {},
        options: [],
        constraints: {},
        fileExtensions: [],
        items: null,
      });
      expect(objectProbe.properties.map((field: any) => field.key)).toEqual(['caption']);

      const changedProbeToText = await apply([
        {
          type: 'update_data_field',
          fieldId: typeResetProbe.id,
          fieldType: 'text',
        },
      ]);
      expect(changedProbeToText.validation.valid).toBe(true);
      comp = (await project()).compositions[0];
      expect(comp.dataFields.find((field: any) => field.id === typeResetProbe.id)).toMatchObject({
        id: typeResetProbe.id,
        key: 'typeResetProbe',
        type: 'text',
        defaultValue: '',
        options: [],
        constraints: {},
        fileExtensions: [],
        properties: [],
        items: null,
      });

      // Changing a bound scalar type retains native identity and binding, while
      // replacing its default and compiled operator payload contract.
      const scoreBeforeTypeChange = comp.dataFields.find((field: any) => field.key === 'points')!;
      const scoreLayerBeforeTypeChange = comp.layers.find(
        (candidate: any) => candidate.name === 'Score value',
      )!;
      expect(scoreLayerBeforeTypeChange.bindings[0].fieldId).toBe(scoreBeforeTypeChange.id);

      const changedScore = await apply([
        {
          type: 'update_data_field',
          fieldId: scoreBeforeTypeChange.id,
          fieldType: 'text',
        },
      ]);
      expect(changedScore.validation.valid, JSON.stringify(changedScore.validation.errors)).toBe(
        true,
      );
      comp = (await project()).compositions[0];
      const scoreAfterTypeChange = comp.dataFields.find((field: any) => field.key === 'points')!;
      expect(scoreAfterTypeChange).toMatchObject({
        id: scoreBeforeTypeChange.id,
        key: 'points',
        type: 'text',
        required: true,
        defaultValue: '',
        options: [],
        constraints: {},
        fileExtensions: [],
        properties: [],
        items: null,
      });
      const scoreLayerAfterTypeChange = comp.layers.find(
        (candidate: any) => candidate.name === 'Score value',
      )!;
      expect(scoreLayerAfterTypeChange.bindings[0]).toMatchObject({
        fieldId: scoreBeforeTypeChange.id,
        targetProperty: 'content',
      });
      descriptor = compileDescriptor(comp);
      const reboundScore = layer('Score value');
      expect(reboundScore.bindings[0]!.dataKey).toBe('points');
      expect(boundText(reboundScore, { points: 'NINETY NINE' }).content).toBe('NINETY NINE');
      const { score: _oldScore, ...payloadWithoutOldScore } = representativePayload();
      const textScoreSchema = new Ajv({ allErrors: true, strict: false }).compile(
        compileDataSchema(comp),
      );
      expect(textScoreSchema({ ...payloadWithoutOldScore, points: '99' })).toBe(true);
      expect(textScoreSchema({ ...payloadWithoutOldScore, points: 99 })).toBe(false);

      // A failed type change of a collection source must preserve the entire model
      // and revision, even though the operation reaches the field mutation branch first.
      const rowsBeforeBlockedChange = comp.dataFields.find((field: any) => field.key === 'rows')!;
      const projectBeforeBlockedChange = await project();
      const revisionBeforeBlockedChange = revision;
      await expect(
        apply([
          {
            type: 'update_data_field',
            fieldId: rowsBeforeBlockedChange.id,
            fieldType: 'text',
          },
        ]),
      ).rejects.toThrow(
        /Remove the runtime collection before changing its field away from object-item array data/,
      );
      expect(revision).toBe(revisionBeforeBlockedChange);
      expect(await project()).toEqual(projectBeforeBlockedChange);
      const retainedRows = (await project()).compositions[0].dataFields.find(
        (field: any) => field.id === rowsBeforeBlockedChange.id,
      )!;
      expect(retainedRows).toMatchObject({ type: 'array', key: 'rows' });
      expect((await project()).compositions[0].runtimeCollections[0].fieldId).toBe(
        rowsBeforeBlockedChange.id,
      );

      await rejectedApply([{ type: 'add_data_field', fieldType: 'made-up', key: 'bad' }]);
      await rejectedApply([{ type: 'add_data_field', fieldType: 'text', key: 'points' }]);
      await rejectedApply([
        {
          type: 'add_data_field',
          fieldType: 'array',
          key: 'tooMany',
          constraints: { maxItems: 101 },
        },
      ]);
      await rejectedApply([
        {
          type: 'set_layer_bindings',
          layerName: 'Score value',
          bindings: [{ fieldId: 'missing-field', targetProperty: 'content' }],
        },
      ]);
      await rejectedApply([
        { type: 'update_data_field', fieldId: 'missing-field', label: 'No such field' },
      ]);

      const enabled = comp.dataFields.find((field: any) => field.key === 'enabled');
      await rejectedApply([{ type: 'remove_data_field', fieldId: enabled.id }]);
      const forced = await apply([{ type: 'remove_data_field', fieldId: enabled.id, force: true }]);
      expect(forced.summary.clearedBindings).toEqual(
        expect.arrayContaining([
          expect.objectContaining({ layerName: 'On-air state', fieldId: enabled.id }),
        ]),
      );
      comp = (await project()).compositions[0];
      expect(comp.dataFields.some((field: any) => field.id === enabled.id)).toBe(false);
      expect(
        comp.layers.find((candidate: any) => candidate.name === 'On-air state').bindings,
      ).toEqual([]);
    } finally {
      await connected.close();
    }
  });
});
