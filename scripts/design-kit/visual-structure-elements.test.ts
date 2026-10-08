import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { call, connection, kitDirectory } from './kit';

const visualScenarioPath = path.join(
  kitDirectory,
  'templates/visual-structure-scenario.template.json',
);
const elementsScenarioPath = path.join(kitDirectory, 'templates/elements-scenario.template.json');

async function readJson(file: string) {
  return JSON.parse(await fs.readFile(file, 'utf8'));
}

async function createSession(name: string) {
  const conn = await connection();
  const sessionId = `${name}-${randomUUID()}`;
  const created = await call(conn.client, 'create_project', { sessionId, name });
  return { conn, sessionId, project: created.project, revision: created.revision };
}

async function apply(
  conn: any,
  sessionId: string,
  expectedRevision: number,
  operations: unknown[],
) {
  const result = await call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision,
    operations,
    mode: 'apply',
  });
  expect(result.validation.valid, JSON.stringify(result.validation.errors)).toBe(true);
  return result;
}

describe('visual structure and native element MCP contracts', () => {
  it('executes the raw visual structure scenario and distinguishes folders from canvas groups', async () => {
    const scenario = await readJson(visualScenarioPath);
    const state = await createSession('visual-structure');
    try {
      const compositionId = state.project.compositions[0].id;
      const setup = await apply(
        state.conn,
        state.sessionId,
        state.revision,
        scenario.operations.slice(0, 5).map((operation: any) => ({ ...operation, compositionId })),
      );
      let revision = setup.revision;
      const setupComposition = setup.project.compositions[0];
      expect(setupComposition).toMatchObject({
        width: 1280,
        height: 720,
        frameRate: 25,
        backgroundColor: 'transparent',
      });
      expect(setupComposition.layout).toMatchObject({
        showRulers: true,
        showActionSafe: true,
        showTitleSafe: true,
        showCenterMarker: true,
        snappingEnabled: true,
        snapToGuides: true,
        boundsMode: 'allow',
        overflowPreview: 'visible',
      });
      const panel = setupComposition.layers.find((layer: any) => layer.name === 'Panel');
      const headline = setupComposition.layers.find((layer: any) => layer.name === 'Headline');
      const guideId = setupComposition.layout.guides[0].id;
      expect(panel).toBeDefined();
      expect(headline).toBeDefined();
      expect(panel.keyframes[0].transform).toMatchObject({
        x: 41,
        y: 80,
        width: 500,
        height: 180,
        rotation: 2.5,
        opacity: 0.85,
        transformOriginX: 0.25,
        transformOriginY: 0.75,
      });
      const ids = new Map<string, string>([
        ['Panel', panel.id],
        ['Headline', headline.id],
      ]);
      let canvasGroupId: string | null = null;
      let timelineGroupId: string | null = null;
      let current: any = setup;

      for (const rawOperation of scenario.operations.slice(5)) {
        const operation = structuredClone(rawOperation) as any;
        operation.compositionId = compositionId;
        if (operation.type === 'group_layers' || operation.type === 'create_timeline_group') {
          operation.layerIds = [ids.get('Panel'), ids.get('Headline')];
        } else if (
          operation.type === 'set_layer_semantics' ||
          operation.type === 'set_layer_flags' ||
          operation.type === 'set_layer_layout'
        ) {
          operation.layerId = ids.get(operation.layerName);
          delete operation.layerName;
          if (operation.parentId) operation.parentId = ids.get('Panel');
        } else if (
          operation.type === 'rename_timeline_group' ||
          operation.type === 'set_timeline_group_color' ||
          operation.type === 'ungroup_timeline_group'
        ) {
          operation.groupId =
            timelineGroupId ?? current.project.compositions[0].layout.timelineFolders[0].id;
        } else if (operation.type === 'ungroup_layers') {
          operation.layerIds = [ids.get('Panel'), ids.get('Headline')];
        } else if (operation.type === 'reorder_layers') {
          operation.layerIds = [ids.get('Headline'), ids.get('Panel')];
        } else if (
          operation.type === 'update_canvas_guide' ||
          operation.type === 'remove_canvas_guide'
        ) {
          operation.guideId = guideId;
        } else if (operation.type === 'rename_layer' || operation.type === 'remove_layer') {
          const layerId = ids.get(operation.layerName);
          operation.layerId = layerId;
          delete operation.layerName;
        }

        current = await apply(state.conn, state.sessionId, revision, [operation]);
        revision = current.revision;
        const composition = current.project.compositions[0];
        if (operation.type === 'group_layers') {
          canvasGroupId = composition.layers.find((layer: any) => layer.id === panel.id).groupId;
          expect(canvasGroupId).toBeTruthy();
          expect(composition.layers.find((layer: any) => layer.id === headline.id).groupId).toBe(
            canvasGroupId,
          );
        }
        if (operation.type === 'set_layer_layout') {
          if (operation.layerId === panel.id) {
            expect(
              composition.layers.find((layer: any) => layer.id === panel.id).clipChildren,
            ).toBe(true);
          } else {
            expect(composition.layers.find((layer: any) => layer.id === headline.id).parentId).toBe(
              panel.id,
            );
          }
        }
        if (operation.type === 'set_layer_semantics') {
          expect(
            composition.layers.find((layer: any) => layer.id === headline.id).semantics,
          ).toMatchObject({
            role: 'headline',
            tags: ['primary'],
            description: 'Primary on-air headline',
          });
        }
        if (operation.type === 'set_layer_flags') {
          expect(composition.layers.find((layer: any) => layer.id === panel.id)).toMatchObject({
            isVisible: true,
            isGuide: true,
            isMaskOnly: false,
            blendMode: 'screen',
          });
        }
        if (operation.type === 'create_timeline_group') {
          timelineGroupId = composition.layout.timelineFolders[0].id;
          expect(composition.layout.timelineFolders[0]).toMatchObject({
            name: 'Lower third',
            color: '#2468ac',
          });
          expect(composition.layers.find((layer: any) => layer.id === panel.id).groupId).toBe(
            canvasGroupId,
          );
        }
        if (operation.type === 'rename_timeline_group') {
          expect(composition.layout.timelineFolders[0].name).toBe('Title rows');
        }
        if (operation.type === 'set_timeline_group_color') {
          expect(composition.layout.timelineFolders[0].color).toBe('#b44620');
        }
        if (operation.type === 'ungroup_timeline_group') {
          expect(composition.layout.timelineFolders).toEqual([]);
          expect(composition.layers.find((layer: any) => layer.id === panel.id).groupId).toBe(
            canvasGroupId,
          );
        }
        if (operation.type === 'ungroup_layers') {
          expect(composition.layers.every((layer: any) => layer.groupId === null)).toBe(true);
        }
        if (operation.type === 'reorder_layers') {
          expect(composition.layers.map((layer: any) => layer.id)).toEqual([headline.id, panel.id]);
        }
        if (operation.type === 'update_canvas_guide') {
          expect(composition.layout.guides[0].position).toBe(334);
        }
        if (operation.type === 'rename_layer') {
          expect(composition.layers.find((layer: any) => layer.id === panel.id).name).toBe(
            'Temporary panel',
          );
          ids.set('Temporary panel', panel.id);
        }
      }

      const finalComposition = current.project.compositions[0];
      expect(finalComposition.layout.guides).toEqual([]);
      expect(finalComposition.layers.map((layer: any) => layer.name)).toEqual(['Headline']);
      expect(finalComposition.layers[0].parentId).toBeNull();
      expect(finalComposition.layers[0].keyframes[0].transform).toMatchObject({
        x: 64,
        y: 112,
        width: 420,
        height: 72,
        opacity: 1,
      });
      expect(scenario.expectedModelBehavior.grouping).toContain('persistent groupId');

      // A valid first edit followed by a missing native reference must leave revision and model unchanged.
      await expect(
        apply(state.conn, state.sessionId, revision, [
          { type: 'rename_layer', compositionId, layerId: headline.id, name: 'Would roll back' },
          { type: 'remove_layer', compositionId, layerId: 'missing-native-layer' },
        ]),
      ).rejects.toThrow();
      const unchanged = await call(state.conn.client, 'get_project', {
        sessionId: state.sessionId,
      });
      expect(unchanged.revision).toBe(revision);
      expect(unchanged.project.compositions[0].layers[0].name).toBe('Headline');
    } finally {
      await state.conn.close();
    }
  });

  it('applies every exposed element kind with live asset/pattern IDs and accepts opacity endpoints', async () => {
    const scenario = await readJson(elementsScenarioPath);
    const state = await createSession('element-contract');
    try {
      const compositionId = state.project.compositions[0].id;
      const addedAsset = await apply(state.conn, state.sessionId, state.revision, [
        { ...scenario.operations[0], compositionId },
      ]);
      let revision = addedAsset.revision;
      const asset = addedAsset.project.compositions[0].assets.find(
        (item: any) => item.name === 'pixel-source.svg',
      );
      expect(asset).toBeDefined();

      const rawPattern = scenario.operations.find(
        (operation: any) => operation.type === 'set_tiling_pattern',
      );
      const patternResult = await apply(state.conn, state.sessionId, revision, [
        { ...rawPattern, compositionId },
      ]);
      revision = patternResult.revision;
      const patternId = patternResult.project.compositions[0].patterns[0].id;
      const layerOperations = scenario.operations.filter(
        (operation: any) => operation.type === 'add_layer',
      );
      const materializedOperations = layerOperations.map((source: any) => {
        const operation = structuredClone(source);
        operation.compositionId = compositionId;
        if (operation.kind === 'image') operation.element.src = `asset:${asset.id}`;
        if (operation.kind === 'image-sequence') operation.element.frames = [`asset:${asset.id}`];
        if (operation.kind === 'pattern') operation.element.patternId = patternId;
        return operation;
      });
      const appliedLayers = await apply(
        state.conn,
        state.sessionId,
        revision,
        materializedOperations,
      );
      const composition = appliedLayers.project.compositions[0];
      const byName = new Map<string, any>(
        composition.layers.map((layer: any) => [layer.name, layer]),
      );
      expect(layerOperations.map((operation: any) => operation.kind)).toEqual([
        'rectangle',
        'ellipse',
        'text',
        'image',
        'path',
        'pattern',
        'image-sequence',
        'lottie',
        'shader',
      ]);
      expect(byName.get('Zero alpha shape').keyframes[0].transform).toMatchObject({
        width: 1,
        height: 1,
        opacity: 0,
      });
      expect(byName.get('Opaque shape').keyframes[0].transform.opacity).toBe(1);
      expect(byName.get('Image asset').element.src).toBe(`asset:${asset.id}`);
      expect(byName.get('Pattern copy').element.patternId).toBe(patternId);
      expect(byName.get('Embedded frames').element.frames).toEqual([`asset:${asset.id}`]);
      expect(byName.get('Embedded Lottie').element.animationData).toMatchObject({
        v: '5.13.0',
        fr: 25,
        ip: 0,
        op: 1,
        w: 1,
        h: 1,
        layers: [],
      });
      expect(byName.get('Shader paint').element).toMatchObject({
        type: 'rectangle',
        fill: { type: 'shader' },
      });
      expect(
        composition.layers.filter((layer: any) => layer.element.type === 'pattern').length,
      ).toBe(2);
      expect(scenario.unsupportedDirectAddLayerKind.reason).toContain(
        'absent from the current add_layer.kind MCP enum',
      );

      const revisionBeforeInvalidKind = appliedLayers.revision;
      await expect(
        apply(state.conn, state.sessionId, revisionBeforeInvalidKind, [
          { type: 'add_layer', compositionId, kind: 'audio', name: 'Not exposed by this schema' },
        ]),
      ).rejects.toThrow();
      const afterInvalidKind = await call(state.conn.client, 'get_project', {
        sessionId: state.sessionId,
      });
      expect(afterInvalidKind.revision).toBe(revisionBeforeInvalidKind);
      expect(afterInvalidKind.project.compositions[0].layers).toHaveLength(
        composition.layers.length,
      );
    } finally {
      await state.conn.close();
    }
  });

  it('rejects invalid canvas/transform bounds without committing any preceding operation', async () => {
    const state = await createSession('structure-bounds');
    try {
      const compositionId = state.project.compositions[0].id;
      const layerAdded = await apply(state.conn, state.sessionId, state.revision, [
        { type: 'add_layer', compositionId, kind: 'text', name: 'Stable' },
      ]);
      const layerId = layerAdded.project.compositions[0].layers[0].id;
      const revision = layerAdded.revision;
      await expect(
        apply(state.conn, state.sessionId, revision, [
          { type: 'rename_layer', compositionId, layerId, name: 'Would roll back' },
          { type: 'set_composition', compositionId, width: 0 },
        ]),
      ).rejects.toThrow();
      await expect(
        apply(state.conn, state.sessionId, revision, [
          { type: 'rename_layer', compositionId, layerId, name: 'Would roll back' },
          {
            type: 'add_layer',
            compositionId,
            kind: 'rectangle',
            name: 'Invalid alpha',
            transform: { opacity: 1.01 },
          },
        ]),
      ).rejects.toThrow();
      const unchanged = await call(state.conn.client, 'get_project', {
        sessionId: state.sessionId,
      });
      expect(unchanged.revision).toBe(revision);
      expect(unchanged.project.compositions[0].layers[0].name).toBe('Stable');
      expect(unchanged.project.compositions[0].layers).toHaveLength(1);
    } finally {
      await state.conn.close();
    }
  });
});
