import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { call, connection } from './kit';

async function createSession(name: string) {
  const conn = await connection();
  const sessionId = `${name}-${randomUUID()}`;
  const created = await call(conn.client, 'create_project', { sessionId, name });
  return { conn, sessionId, project: created.project, revision: created.revision };
}

async function apply(
  conn: Awaited<ReturnType<typeof connection>>,
  sessionId: string,
  expectedRevision: number,
  operations: unknown[],
) {
  return call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision,
    operations,
    mode: 'apply',
  });
}

describe('component lifecycle and runtime collection removal through native MCP', () => {
  it('renames, updates, and explicitly refreshes linked instances; removing the definition detaches but preserves layers', async () => {
    const state = await createSession('component-lifecycle');
    try {
      const compositionId = state.project.compositions[0].id;
      const added = await apply(state.conn, state.sessionId, state.revision, [
        { type: 'add_layer', compositionId, kind: 'text', name: 'Source title' },
      ]);
      const sourceLayer = added.project.compositions[0].layers.find(
        (layer: any) => layer.name === 'Source title',
      );
      expect(sourceLayer).toBeDefined();

      const saved = await apply(state.conn, state.sessionId, added.revision, [
        { type: 'save_component', compositionId, layerIds: [sourceLayer.id], name: 'Display card' },
      ]);
      const definition = saved.project.compositions[0].components[0];
      expect(definition.layers[0].name).toBe('Source title');

      const inserted = await apply(state.conn, state.sessionId, saved.revision, [
        {
          type: 'instantiate_component',
          compositionId,
          componentId: definition.id,
          linked: true,
          offset: { x: 90, y: 35 },
        },
      ]);
      const linkedLayers = inserted.project.compositions[0].layers.filter(
        (layer: any) => layer.componentLink?.componentId === definition.id,
      );
      expect(linkedLayers).toHaveLength(definition.layers.length);
      const instanceId = linkedLayers[0].componentLink.instanceId;
      const oldInstanceLayerIds = linkedLayers.map((layer: any) => layer.id);
      expect(linkedLayers[0].componentLink).toMatchObject({
        componentId: definition.id,
        instanceId,
      });

      const renamed = await apply(state.conn, state.sessionId, inserted.revision, [
        { type: 'rename_component', compositionId, componentId: definition.id, name: 'Score card' },
      ]);
      expect(renamed.project.compositions[0].components[0].name).toBe('Score card');
      // Renaming the saved definition does not silently rewrite already materialized instances.
      expect(
        renamed.project.compositions[0].layers.find(
          (layer: any) => layer.id === oldInstanceLayerIds[0],
        )?.name,
      ).toBe('Display card — Source title');

      const instanceEdit = await apply(state.conn, state.sessionId, renamed.revision, [
        {
          type: 'rename_layer',
          compositionId,
          layerId: oldInstanceLayerIds[0],
          name: 'Local instance edit',
        },
      ]);
      const sourceUpdated = await apply(state.conn, state.sessionId, instanceEdit.revision, [
        { type: 'rename_layer', compositionId, layerId: sourceLayer.id, name: 'Source title v2' },
        {
          type: 'update_component_from_layers',
          compositionId,
          componentId: definition.id,
          layerIds: [sourceLayer.id],
        },
      ]);
      const updatedDefinition = sourceUpdated.project.compositions[0].components[0];
      expect(updatedDefinition.name).toBe('Score card');
      expect(updatedDefinition.layers[0].name).toBe('Source title v2');
      expect(
        sourceUpdated.project.compositions[0].layers.find(
          (layer: any) => layer.id === oldInstanceLayerIds[0],
        )?.name,
      ).toBe('Local instance edit');

      const refreshed = await apply(state.conn, state.sessionId, sourceUpdated.revision, [
        {
          type: 'refresh_component_instances',
          compositionId,
          componentId: definition.id,
          instanceIds: [instanceId],
        },
      ]);
      const currentInstanceLayers = refreshed.project.compositions[0].layers.filter(
        (layer: any) => layer.componentLink?.instanceId === instanceId,
      );
      expect(currentInstanceLayers).toHaveLength(definition.layers.length);
      expect(currentInstanceLayers.map((layer: any) => layer.id)).not.toEqual(oldInstanceLayerIds);
      expect(currentInstanceLayers[0].name).toBe('Score card — Source title v2');
      expect(currentInstanceLayers[0].componentLink).toMatchObject({
        componentId: definition.id,
        instanceId,
      });
      expect(
        refreshed.project.compositions[0].layers.some(
          (layer: any) => layer.id === oldInstanceLayerIds[0],
        ),
      ).toBe(false);

      const removed = await apply(state.conn, state.sessionId, refreshed.revision, [
        { type: 'remove_component', compositionId, componentId: definition.id },
      ]);
      const survivingLayers = removed.project.compositions[0].layers.filter((layer: any) =>
        currentInstanceLayers.some((current: any) => current.id === layer.id),
      );
      expect(removed.project.compositions[0].components).toEqual([]);
      expect(survivingLayers).toHaveLength(currentInstanceLayers.length);
      expect(survivingLayers.every((layer: any) => layer.componentLink === null)).toBe(true);
    } finally {
      await state.conn.close();
    }
  });

  it('removes only the runtime collection record and rolls back a batch with a missing collection reference', async () => {
    const state = await createSession('collection-removal');
    try {
      const compositionId = state.project.compositions[0].id;
      const authored = await apply(state.conn, state.sessionId, state.revision, [
        {
          type: 'add_data_field',
          compositionId,
          fieldType: 'array',
          key: 'rows',
          required: true,
          constraints: { maxItems: 3 },
          defaultValue: [],
          items: {
            key: 'row',
            fieldType: 'object',
            properties: [{ key: 'label', fieldType: 'text' }],
          },
        },
        { type: 'add_layer', compositionId, kind: 'text', name: 'Row label' },
        { type: 'add_layer', compositionId, kind: 'text', name: 'Row value' },
      ]);
      const layerIds = authored.project.compositions[0].layers.map((layer: any) => layer.id);
      const grouped = await apply(state.conn, state.sessionId, authored.revision, [
        { type: 'group_layers', compositionId, layerIds },
      ]);
      const created = await apply(state.conn, state.sessionId, grouped.revision, [
        {
          type: 'create_runtime_collection',
          compositionId,
          name: 'Rows',
          fieldKey: 'rows',
          layerIds,
          offsetPerItem: { x: 0, y: 48 },
          capacity: 3,
          overflow: 'truncate',
        },
      ]);
      const collection = created.project.compositions[0].runtimeCollections[0];
      const beforeFailureRevision = created.revision;

      await expect(
        apply(state.conn, state.sessionId, beforeFailureRevision, [
          { type: 'remove_runtime_collection', compositionId, collectionId: collection.id },
          {
            type: 'remove_runtime_collection',
            compositionId,
            collectionId: 'missing-native-collection',
          },
        ]),
      ).rejects.toThrow();
      const unchanged = await call(state.conn.client, 'get_project', {
        sessionId: state.sessionId,
      });
      expect(unchanged.revision).toBe(beforeFailureRevision);
      expect(
        unchanged.project.compositions[0].runtimeCollections.map((item: any) => item.id),
      ).toEqual([collection.id]);

      const removed = await apply(state.conn, state.sessionId, beforeFailureRevision, [
        { type: 'remove_runtime_collection', compositionId, collectionId: collection.id },
      ]);
      const result = removed.project.compositions[0];
      expect(result.runtimeCollections).toEqual([]);
      expect(result.layers.map((layer: any) => layer.id)).toEqual(layerIds);
      expect(result.dataFields[0].key).toBe('rows');
      // Removal deletes the expansion record; it does not delete the data field or prototype layers.
      expect(result.dataFields[0].constraints.maxItems).toBe(3);
    } finally {
      await state.conn.close();
    }
  });
});
