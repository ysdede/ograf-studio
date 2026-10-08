import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { call, connection } from './kit';
import { compileDescriptor } from '../../packages/codegen/src/index';

describe('native asset, lifecycle, and property-key surgery through MCP', () => {
  it('checks guarded asset cleanup, lifecycle timing edits, and key movement atomically', async () => {
    const connected = await connection();
    const sessionId = `native-surgery-${randomUUID()}`;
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
    const rejected = async (operations: unknown[]) => {
      const before = await project();
      await expect(apply(operations)).rejects.toThrow();
      expect(await project()).toEqual(before);
      expect((await call(connected.client, 'get_project', { sessionId })).revision).toBe(revision);
    };

    try {
      const created = await call(connected.client, 'create_project', {
        sessionId,
        name: 'Native surgery contract',
      });
      revision = created.revision;
      await apply([
        { type: 'add_lifecycle_step', name: 'HOLD' },
        { type: 'add_lifecycle_step', name: 'HOLD TWO' },
        { type: 'add_layer', kind: 'rectangle', name: 'Panel', element: { fill: '#224466' } },
      ]);
      const assetResult = await apply([
        {
          type: 'add_asset',
          name: 'Logo',
          mimeType: 'image/svg+xml',
          packagePath: 'assets/logo.svg',
          data: 'PHN2Zz48L3N2Zz4=',
        },
      ]);
      const assetId = assetResult.summary.generatedIds.find((x: any) => x.kind === 'asset').id;
      await apply([
        {
          type: 'add_layer',
          kind: 'image',
          name: 'Logo image',
          element: { src: `asset:${assetId}` },
        },
      ]);
      let comp = (await project()).compositions[0];
      const start = comp.keyframes.find((x: any) => x.role === 'start');
      const hold = comp.keyframes.find((x: any) => x.role === 'step');
      const holdTwo = comp.keyframes.find((x: any) => x.name === 'HOLD TWO');
      expect(start).toBeDefined();
      expect(hold).toBeDefined();
      expect(holdTwo).toBeDefined();
      const panel = comp.layers.find((x: any) => x.name === 'Panel');
      const logo = comp.layers.find((x: any) => x.name === 'Logo image');
      await apply([
        {
          type: 'update_asset',
          assetId,
          name: 'Station logo',
          packagePath: null,
          licenseName: 'Internal',
        },
      ]);
      comp = (await project()).compositions[0];
      expect(comp.assets.find((x: any) => x.id === assetId)).toMatchObject({
        name: 'Station logo',
        licenseName: 'Internal',
      });
      expect(comp.assets.find((x: any) => x.id === assetId).packagePath).toBeUndefined();
      expect(comp.layers.find((x: any) => x.id === logo.id).element.src).toBe(`asset:${assetId}`);
      await rejected([{ type: 'update_asset', assetId: 'missing', name: 'No-op' }]);
      await rejected([{ type: 'remove_asset', assetId }]);
      const forcedAsset = await apply([{ type: 'remove_asset', assetId, force: true }]);
      comp = (await project()).compositions[0];
      expect(comp.assets.some((x: any) => x.id === assetId)).toBe(false);
      expect(comp.layers.find((x: any) => x.id === logo.id).element.src).toBeNull();
      expect(forcedAsset.summary.affectedLayerIds).toContain(logo.id);

      await apply([{ type: 'rename_lifecycle_keyframe', keyframeId: hold.id, name: 'MAIN' }]);
      comp = (await project()).compositions[0];
      expect(comp.keyframes.find((x: any) => x.id === hold.id).name).toBe('MAIN');
      await rejected([{ type: 'rename_lifecycle_keyframe', keyframeId: hold.id, name: '   ' }]);
      const initialFrames = comp.transitions.map((x: any) => x.durationFrames);
      const holdFrame = initialFrames[0];
      await apply([{ type: 'move_lifecycle_keyframe', keyframeId: hold.id, frame: holdFrame + 2 }]);
      comp = (await project()).compositions[0];
      expect(comp.transitions[0].durationFrames).toBe(holdFrame + 2);
      expect(comp.transitions[1].durationFrames).toBe(initialFrames[1] - 2);
      await apply([{ type: 'move_lifecycle_keyframe', keyframeId: hold.id, frame: 0 }]);
      comp = (await project()).compositions[0];
      expect(comp.transitions[0].durationFrames).toBe(1);
      expect(comp.transitions[1].durationFrames).toBeGreaterThanOrEqual(1);
      await apply([{ type: 'move_lifecycle_keyframe', keyframeId: hold.id, frame: holdFrame + 2 }]);
      await rejected([{ type: 'move_lifecycle_keyframe', keyframeId: 'missing-step', frame: 5 }]);

      // A native key at frame 0 makes retime effects observable in the compiled descriptor.
      await apply([
        {
          type: 'set_property_track',
          layerId: panel.id,
          property: 'opacity',
          keys: [
            { frame: 0, value: 0 },
            { frame: holdFrame + 2, value: 1 },
          ],
        },
      ]);
      let descriptor = compileDescriptor((await project()).compositions[0]);
      const compiledPanel = descriptor.layers.find((x: any) => x.id === panel.id)!;
      expect(compiledPanel.animationTracks.opacity!.map((x: any) => x.frame)).toEqual([
        0,
        holdFrame + 2,
      ]);
      // Native rounding can collapse distinct authored poses; transport success is not validation.
      const beforeCompressed = await project();
      const compressed = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        mode: 'dry-run',
        operations: [{ type: 'retime_animation_phase', phase: 'in', targetFrames: 1 }],
      });
      expect(compressed.validation.valid).toBe(false);
      expect(compressed.validation.errors.join(' ')).toMatch(/multiple keys at frame 1/);
      expect(await project()).toEqual(beforeCompressed);
      expect((await call(connected.client, 'get_project', { sessionId })).revision).toBe(revision);
      const retimed = await apply([
        { type: 'retime_animation_phase', phase: 'in', targetFrames: 64 },
      ]);
      expect(retimed.summary.warnings.join(' ')).toMatch(
        /IN fit to 64 frames; .* property keys retimed/i,
      );
      descriptor = compileDescriptor((await project()).compositions[0]);
      expect(
        descriptor.layers
          .find((x: any) => x.id === panel.id)!
          .animationTracks.opacity!.map((x: any) => x.frame),
      ).toEqual([0, 64]);
      await rejected([{ type: 'retime_animation_phase', phase: 'unknown', targetFrames: 8 }]);

      comp = (await project()).compositions[0];
      const panelLayer = comp.layers.find((x: any) => x.id === panel.id);
      const opacityKeys = panelLayer.animationTracks.opacity;
      await rejected([
        {
          type: 'move_property_key',
          layerId: panel.id,
          property: 'opacity',
          keyframeId: opacityKeys[0].id,
          frame: opacityKeys[1].frame,
        },
      ]);
      await apply([
        {
          type: 'move_property_key',
          layerId: panel.id,
          property: 'opacity',
          keyframeId: opacityKeys[1].id,
          frame: 65,
        },
      ]);
      comp = (await project()).compositions[0];
      expect(
        comp.layers
          .find((x: any) => x.id === panel.id)!
          .animationTracks.opacity!.map((x: any) => x.frame),
      ).toEqual([0, 65]);
      descriptor = compileDescriptor((await project()).compositions[0]);
      expect(
        descriptor.layers
          .find((x: any) => x.id === panel.id)!
          .animationTracks.opacity!.map((x: any) => x.frame),
      ).toEqual([0, 65]);
      await rejected([
        {
          type: 'move_property_key',
          layerId: panel.id,
          property: 'opacity',
          keyframeId: 'missing-key',
          frame: 10,
        },
      ]);

      // Removing a pausable step merges its inbound/outbound transition durations and leaves authored keys in place.
      await apply([
        {
          type: 'set_property_track',
          layerId: panel.id,
          property: 'opacity',
          replace: false,
          keys: [{ frame: 64, value: 0.5 }],
        },
      ]);
      const beforeRemoval = (await project()).compositions[0];
      const keysBeforeRemoval = beforeRemoval.layers.find((x: any) => x.id === panel.id)
        .animationTracks.opacity;
      const inbound = beforeRemoval.transitions.find((x: any) => x.toKeyframeId === hold.id);
      const outbound = beforeRemoval.transitions.find((x: any) => x.fromKeyframeId === hold.id);
      const removeStep = await apply([{ type: 'remove_lifecycle_step', keyframeId: hold.id }]);
      comp = (await project()).compositions[0];
      expect(comp.keyframes.some((x: any) => x.id === hold.id)).toBe(false);
      expect(comp.transitions.every((x: any) => x.durationFrames >= 1)).toBe(true);
      expect(
        comp.transitions.find(
          (x: any) =>
            x.fromKeyframeId === inbound.fromKeyframeId && x.toKeyframeId === outbound.toKeyframeId,
        ),
      ).toMatchObject({
        durationFrames: inbound.durationFrames + outbound.durationFrames,
        easing: outbound.easing,
      });
      expect(comp.layers.find((x: any) => x.id === panel.id).animationTracks.opacity).toEqual(
        keysBeforeRemoval,
      );
      expect(comp.keyframes.some((x: any) => x.id === holdTwo.id)).toBe(true);
      expect(removeStep.summary.affectedFrames.length).toBeGreaterThan(0);
      expect(removeStep.summary.warnings.join(' ')).toMatch(
        /keys? remain(?:s)? at that authored frame/i,
      );
      await rejected([{ type: 'remove_lifecycle_step', keyframeId: start.id }]);
      await rejected([{ type: 'remove_lifecycle_step', keyframeId: 'missing-step' }]);
    } finally {
      await connected.close();
    }
  });
});
