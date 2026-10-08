import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { call, connection, kitDirectory } from './kit';
import { compileDescriptor } from '../../packages/codegen/src/index';
import {
  createProject,
  createLayerOfKind,
  createFieldDefinition,
} from '../../packages/scene-model/src/index';
import {
  expandRuntimeCollections,
  runtimeCollectionItemSelection,
  isRuntimeCollectionLayerActive,
} from '../../packages/ograf-runtime/src/runtimeCollections';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';

import { applyCompiledAutoLayout } from '../../packages/ograf-runtime/src/autoLayoutRendering';
import { sampleCompiledLayerVisualState } from '../../packages/ograf-runtime/src/loopRendering';

const scenarioPath = path.join(kitDirectory, 'templates/repetition-layout-scenario.template.json');
const canonicalExamplePath = path.join(kitDirectory, 'examples/data-collection.design.json');

async function scenario() {
  return JSON.parse(await fs.readFile(scenarioPath, 'utf8'));
}

async function createSession() {
  const conn = await connection();
  const sessionId = `repeat-layout-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const created = await call(conn.client, 'create_project', {
    sessionId,
    name: 'Repeated data test',
  });
  return { conn, sessionId, project: created.project, revision: created.revision };
}

async function apply(
  conn: any,
  sessionId: string,
  revision: number,
  operations: unknown[],
  mode = 'apply',
) {
  return call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision: revision,
    operations,
    mode,
  });
}

describe('repetition and layout native contract', () => {
  it('lays out MCP-authored children through compilation and runtime with hug, clamp and hidden boundaries', async () => {
    const state = await createSession();
    try {
      const created = await apply(state.conn, state.sessionId, state.revision, [
        {
          type: 'add_layer',
          name: 'layout-panel',
          kind: 'rectangle',
          transform: { x: 100, y: 200, width: 500, height: 80 },
        },
        {
          type: 'add_layer',
          name: 'layout-name',
          kind: 'rectangle',
          transform: { width: 120, height: 30 },
        },
        {
          type: 'add_layer',
          name: 'layout-flag',
          kind: 'rectangle',
          transform: { width: 40, height: 20 },
        },
      ]);
      const ids = Object.fromEntries(
        created.project.compositions[0].layers.map((layer: any) => [layer.name, layer.id]),
      );
      const layoutOperations = [
        { type: 'set_layer_layout', layerId: 'layout-name', parentId: 'layout-panel' },
        { type: 'set_layer_layout', layerId: 'layout-flag', parentId: 'layout-panel' },
        {
          type: 'set_layer_layout',
          layerId: 'layout-panel',
          autoLayout: {
            direction: 'horizontal',
            gap: 12,
            paddingLeft: 16,
            paddingRight: 20,
            paddingTop: 10,
            paddingBottom: 10,
            align: 'center',
            hugWidth: true,
            collapseHidden: true,
          },
        },
      ].map((operation) => ({
        ...operation,
        layerId: ids[operation.layerId],
        ...('parentId' in operation ? { parentId: ids[operation.parentId!] } : {}),
      }));
      const seeded = await apply(state.conn, state.sessionId, created.revision, layoutOperations);
      const measured = (project: any) => {
        const descriptor = compileDescriptor(project.compositions[0]);
        const states = new Map(
          descriptor.layers.map((layer) => [layer.id, sampleCompiledLayerVisualState(layer, 0)]),
        );
        applyCompiledAutoLayout(descriptor, states);
        return states;
      };
      const full = measured(seeded.project);
      expect(full.get(ids['layout-panel'])!.transform).toMatchObject({ width: 208, height: 80 });
      expect(full.get(ids['layout-name'])!.transform).toMatchObject({ x: 116, y: 225 });
      expect(full.get(ids['layout-flag'])!.transform).toMatchObject({ x: 248, y: 230 });
      const bounded = await apply(state.conn, state.sessionId, seeded.revision, [
        { type: 'set_layer_flags', layerId: ids['layout-flag'], isVisible: false },
        { type: 'set_layer_layout', layerId: ids['layout-panel'], autoLayout: { maxWidth: 140 } },
      ]);
      const collapsed = measured(bounded.project);
      expect(collapsed.get(ids['layout-panel'])!.transform.width).toBe(140);
      expect(collapsed.get(ids['layout-name'])!.transform).toMatchObject({ x: 116, y: 225 });
      expect(collapsed.get(ids['layout-flag'])!.transform.x).not.toBe(248);
    } finally {
      await state.conn.close();
    }
  });

  it('exercises the raw native scenario through MCP and confirms runtime collection structure', async () => {
    const raw = await scenario();
    const canonical = JSON.parse(await fs.readFile(canonicalExamplePath, 'utf8'));
    const state = await createSession();
    try {
      const composition = state.project.compositions[0];
      const canonicalField = canonical.batches[0].operations.find(
        (operation: any) => operation.type === 'add_data_field',
      );
      const fieldOperation = raw.operations.find(
        (operation: any) => operation.type === 'add_data_field',
      );
      expect(
        fieldOperation.items.properties.map((item: any) => [item.key, item.fieldType]),
      ).toEqual(canonicalField.items.properties.map((item: any) => [item.key, item.fieldType]));
      const initial = await apply(
        state.conn,
        state.sessionId,
        state.revision,
        raw.operations
          .filter((operation: any) => ['add_data_field', 'add_layer'].includes(operation.type))
          .map((operation: any) => ({ ...operation, compositionId: composition.id })),
      );
      let revision = initial.revision;
      const authored = initial.project.compositions[0];
      const rowLayers = authored.layers.filter((layer: any) =>
        ['row-label', 'row-value'].includes(layer.name),
      );
      const layerIdByName = new Map(rowLayers.map((layer: any) => [layer.name, layer.id]));
      let grouped: any;
      for (const sourceOperation of raw.operations.filter(
        (operation: any) => !['add_data_field', 'add_layer'].includes(operation.type),
      )) {
        const operation = structuredClone(sourceOperation) as any;
        operation.compositionId = composition.id;
        if (operation.type === 'group_layers') {
          operation.layerIds = rowLayers.map((layer: any) => layer.id);
        } else if (operation.type === 'set_layer_bindings') {
          operation.layerId = layerIdByName.get(operation.layerName);
          delete operation.layerName;
        } else if (operation.type === 'create_runtime_collection') {
          operation.layerIds = rowLayers.map((layer: any) => layer.id);
        }
        grouped = await apply(state.conn, state.sessionId, revision, [operation]);
        revision = grouped.revision;
      }
      expect(grouped.project.compositions[0].runtimeCollections[0]).toMatchObject({
        capacity: 3,
        overflow: 'truncate',
        sortDirection: 'descending',
        pageSize: 2,
      });
      expect(grouped.project.compositions[0].dataFields[0].constraints.maxItems).toBe(3);
      expect(grouped.validation.valid).toBe(true);
      const collectionId = grouped.project.compositions[0].runtimeCollections[0].id;
      const minimum = await apply(state.conn, state.sessionId, revision, [
        {
          type: 'update_data_field',
          fieldId: grouped.project.compositions[0].dataFields[0].id,
          defaultValue: grouped.project.compositions[0].dataFields[0].defaultValue.slice(0, 1),
        },
        {
          type: 'update_runtime_collection',
          compositionId: composition.id,
          collectionId,
          capacity: 1,
          pageSize: 1,
        },
      ]);
      expect(minimum.validation.valid).toBe(true);
      expect(minimum.project.compositions[0].dataFields[0].constraints.maxItems).toBe(1);
      const maximum = await apply(state.conn, state.sessionId, minimum.revision, [
        {
          type: 'update_runtime_collection',
          compositionId: composition.id,
          collectionId,
          capacity: 100,
          pageSize: 100,
        },
      ]);
      expect(maximum.validation.valid).toBe(true);
      expect(maximum.project.compositions[0].runtimeCollections[0].capacity).toBe(100);
      expect(maximum.project.compositions[0].dataFields[0].constraints.maxItems).toBe(100);
    } finally {
      await state.conn.close();
    }
  });

  it('maps displayed slots to sorted source indices and stable object keys', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const item = createFieldDefinition('object', {
      id: 'item-field-id',
      key: 'item',
      label: 'Item',
      required: true,
      properties: [
        createFieldDefinition('text', { id: 'name-field-id', key: 'name', label: 'Name' }),
        createFieldDefinition('integer', { id: 'score-field-id', key: 'score', label: 'Score' }),
        createFieldDefinition('text', { id: 'id-field-id', key: 'id', label: 'ID' }),
      ],
    });
    const field = createFieldDefinition('array', {
      id: 'field-id',
      key: 'rows',
      label: 'Rows',
      required: true,
      defaultValue: [],
      constraints: { maxItems: 3 },
      items: item,
    });
    const layer = createLayerOfKind('text');
    layer.id = 'layer-id';
    layer.name = 'row';
    layer.groupId = 'row-group';
    layer.bindings = [{ fieldId: field.id, sourcePath: ['name'], targetProperty: 'content' }];
    composition.layers = [layer];
    composition.dataFields = [field];
    composition.runtimeCollections = [
      {
        id: 'collection-id',
        name: 'Rows',
        fieldId: field.id,
        prototypeLayerIds: [layer.id],
        offsetPerItem: { x: 0, y: 20 },
        capacity: 2,
        overflow: 'truncate',
        itemKeyPath: ['id'],
        sortPath: ['score'],
        sortDirection: 'descending',
        pageSize: 2,
        page: 0,
      },
    ];
    const data = {
      rows: [
        { id: 'a', name: 'Ada', score: 5 },
        { id: 'b', name: 'Bea', score: 9 },
        { id: 'c', name: 'Cy', score: 7 },
      ],
    };
    const expanded = expandRuntimeCollections(compileDescriptor(composition));
    expect(expanded.layers).toHaveLength(2);
    expect(runtimeCollectionItemSelection(expanded.layers[0]!, data)).toEqual({
      index: 1,
      key: 'b',
    });
    expect(runtimeCollectionItemSelection(expanded.layers[1]!, data)).toEqual({
      index: 2,
      key: 'c',
    });
    expect(resolveBoundElement(expanded.layers[0]!, data)).toMatchObject({ content: 'Bea' });
    composition.runtimeCollections[0]!.page = 1;
    const nextPage = expandRuntimeCollections(compileDescriptor(composition));
    // Capacity is allocated at compile time; data selects the active displayed slots at runtime.
    expect(nextPage.layers).toHaveLength(2);
    expect(
      nextPage.layers.filter((layer) => isRuntimeCollectionLayerActive(layer, data)),
    ).toHaveLength(1);
    expect(isRuntimeCollectionLayerActive(nextPage.layers[1]!, data)).toBe(false);
    expect(runtimeCollectionItemSelection(nextPage.layers[0]!, data)).toEqual({
      index: 0,
      key: 'a',
    });
  });

  it('creates finite repeats and component copies as independent authored layer groups', async () => {
    const state = await createSession();
    try {
      const composition = state.project.compositions[0];
      const first = await apply(state.conn, state.sessionId, state.revision, [
        {
          type: 'add_layer',
          compositionId: composition.id,
          kind: 'text',
          name: 'label',
          element: { content: 'A' },
        },
      ]);
      const layer = first.project.compositions[0].layers[0];
      const repeated = await apply(state.conn, state.sessionId, first.revision, [
        {
          type: 'create_repeater',
          compositionId: composition.id,
          layerIds: [layer.id],
          items: [
            { label: 'A', data: {} },
            { label: 'B', data: {} },
          ],
          direction: 'vertical',
          gap: 32,
        },
        {
          type: 'save_component',
          compositionId: composition.id,
          layerIds: [layer.id],
          name: 'Label component',
        },
      ]);
      expect(repeated.project.compositions[0].layers.length).toBeGreaterThan(1);
      const component = repeated.project.compositions[0].components[0];
      const instance = await apply(state.conn, state.sessionId, repeated.revision, [
        {
          type: 'instantiate_component',
          compositionId: composition.id,
          componentId: component.id,
          linked: false,
          offset: { x: 120, y: 0 },
        },
      ]);
      const groups = new Set(
        instance.project.compositions[0].layers.map((item: any) => item.groupId),
      );
      expect(groups.size).toBeGreaterThan(1);
      const laidOut = await apply(state.conn, state.sessionId, instance.revision, [
        {
          type: 'set_layer_layout',
          compositionId: composition.id,
          layerId: layer.id,
          autoLayout: {
            direction: 'vertical',
            gap: 8.5,
            paddingTop: 2,
            align: 'center',
            hugWidth: true,
            hugHeight: true,
            minWidth: 0,
            maxWidth: 0,
            collapseHidden: true,
          },
        },
      ]);
      const authoredLayer = laidOut.project.compositions[0].layers.find(
        (item: any) => item.id === layer.id,
      );
      expect(authoredLayer.autoLayout.direction).toBe('vertical');
      expect(Number.isInteger(authoredLayer.autoLayout.gap)).toBe(true);
    } finally {
      await state.conn.close();
    }
  });

  it('rejects invalid capacity and missing array references atomically', async () => {
    const state = await createSession();
    try {
      const composition = state.project.compositions[0];
      const field = {
        type: 'add_data_field',
        compositionId: composition.id,
        fieldType: 'array',
        key: 'rows',
        items: {
          key: 'item',
          fieldType: 'object',
          properties: [{ key: 'label', fieldType: 'text' }],
        },
      };
      const initial = await apply(state.conn, state.sessionId, state.revision, [field]);
      const layers = await apply(state.conn, state.sessionId, initial.revision, [
        { type: 'add_layer', compositionId: composition.id, kind: 'text', name: 'one' },
        { type: 'add_layer', compositionId: composition.id, kind: 'text', name: 'two' },
      ]);
      const layerIds = layers.project.compositions[0].layers.map((item: any) => item.id);
      const grouped = await apply(state.conn, state.sessionId, layers.revision, [
        { type: 'group_layers', compositionId: composition.id, layerIds },
      ]);
      const groupedRevision = grouped.revision;
      await expect(
        apply(state.conn, state.sessionId, groupedRevision, [
          {
            type: 'create_runtime_collection',
            compositionId: composition.id,
            fieldKey: 'rows',
            layerIds,
            offsetPerItem: { x: 0, y: 0 },
            capacity: 3,
          },
          {
            type: 'update_runtime_collection',
            compositionId: composition.id,
            collectionId: 'missing-collection',
            capacity: 2,
          },
        ]),
      ).rejects.toThrow();
      const before = await call(state.conn.client, 'get_project', { sessionId: state.sessionId });
      expect(before.revision).toBe(groupedRevision);
      for (const capacity of [0, 101]) {
        await expect(
          apply(state.conn, state.sessionId, groupedRevision, [
            {
              type: 'create_runtime_collection',
              compositionId: composition.id,
              fieldKey: 'rows',
              layerIds,
              offsetPerItem: { x: 0, y: 0 },
              capacity,
            },
          ]),
        ).rejects.toThrow();
        const after = await call(state.conn.client, 'get_project', { sessionId: state.sessionId });
        expect(after.revision).toBe(groupedRevision);
        expect(after.project.compositions[0].runtimeCollections).toHaveLength(0);
      }
    } finally {
      await state.conn.close();
    }
  });
});
