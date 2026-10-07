import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { call, connection, kitDirectory } from './kit';
import { compileDescriptor } from '../../packages/codegen/src/index';
import { resolveBoundEffects } from '../../packages/ograf-runtime/src/renderElement';

describe('native paint and effects contract through MCP', () => {
  it('reorders only shared group effects while retaining member-specific slots and tracks atomically', async () => {
    const connected = await connection();
    const sessionId = `group-effects-${randomUUID()}`;
    let revision = 0;
    const apply = async (operations: unknown[]) => {
      const result = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        operations,
      });
      revision = result.revision;
      return result;
    };
    const project = async () =>
      (await call(connected.client, 'get_project', { sessionId })).project;
    try {
      revision = (await call(connected.client, 'create_project', { sessionId })).revision;
      await apply(
        ['First', 'Second'].map((name) => ({ type: 'add_layer', kind: 'rectangle', name })),
      );
      const layers = (await project()).compositions[0].layers;
      const ids: string[] = layers.map((layer: any) => layer.id);
      await apply([{ type: 'group_layers', layerIds: ids }]);
      const groupId = (await project()).compositions[0].layers[0].groupId;
      expect(groupId).toBeTruthy();
      const add = async (selector: object, effectType: string) => {
        const result = await apply([{ type: 'add_effect', ...selector, effectType }]);
        return result.results[0].id;
      };
      const sharedA = await add({ groupId }, 'glow');
      const privateFirst = await add({ layerId: ids[0] }, 'blur');
      const privateSecond = await add({ layerId: ids[1] }, 'blur');
      const sharedB = await add({ groupId }, 'glow');
      await apply(
        ids.map((layerId) => ({
          type: 'set_property_track',
          layerId,
          property: `effects.${sharedA}.radius`,
          keys: [
            { frame: 0, value: 2 },
            { frame: 8, value: 12 },
          ],
        })),
      );
      const before = (await project()).compositions[0].layers;
      await apply([{ type: 'reorder_effects', groupId, effectIds: [sharedB, sharedA] }]);
      const after = (await project()).compositions[0].layers;
      for (let i = 0; i < ids.length; i++) {
        const original = before.find((layer: any) => layer.id === ids[i]);
        const actual = after.find((layer: any) => layer.id === ids[i]);
        const expected = original.effects.stack.map((effect: any) =>
          effect.id === sharedA ? sharedB : effect.id === sharedB ? sharedA : effect.id,
        );
        expect(actual.effects.stack.map((effect: any) => effect.id)).toEqual(expected);
        expect(actual.animationTracks).toEqual(original.animationTracks);
        expect(
          actual.effects.stack.findIndex(
            (effect: any) => effect.id === [privateFirst, privateSecond][i],
          ),
        ).toBe(
          original.effects.stack.findIndex(
            (effect: any) => effect.id === [privateFirst, privateSecond][i],
          ),
        );
      }
      const stable = JSON.stringify(await project());
      for (const effectIds of [
        [sharedA, sharedA],
        [sharedA, privateFirst],
      ]) {
        await expect(apply([{ type: 'reorder_effects', groupId, effectIds }])).rejects.toThrow();
        expect(JSON.stringify(await project())).toBe(stable);
      }
    } finally {
      await connected.close();
    }
  });

  it('applies the human scenario with IDs resolved from native state and validates atomic references', async () => {
    const connected = await connection();
    const sessionId = `paint-effects-${randomUUID()}`;
    let revision = 0;
    const apply = async (operations: unknown[]) => {
      const result = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        operations,
      });
      revision = result.revision;
      return result;
    };
    const project = async () =>
      (await call(connected.client, 'get_project', { sessionId })).project;

    try {
      const created = await call(connected.client, 'create_project', { sessionId });
      revision = created.revision;
      await apply([
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'Paint target',
          element: { fill: '#334455' },
        },
        {
          type: 'add_layer',
          kind: 'text',
          name: 'Text target',
          element: { content: 'Outline', color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 0 },
        },
      ]);
      const seeded = await project();
      const composition = seeded.compositions[0];
      const paintLayer = composition.layers.find((layer: any) => layer.name === 'Paint target');
      const textLayer = composition.layers.find((layer: any) => layer.name === 'Text target');
      expect(paintLayer?.id).toBeTruthy();
      expect(textLayer?.id).toBeTruthy();

      const scenario = JSON.parse(
        await fs.readFile(
          path.join(kitDirectory, 'templates/paint-effects-scenario.template.json'),
          'utf8',
        ),
      );
      const resolved = scenario.map((operation: any) => ({
        ...operation,
        ...(operation.layerId === '$layer:paint-target' ? { layerId: paintLayer.id } : {}),
        ...(operation.layerId === '$layer:text-target' ? { layerId: textLayer.id } : {}),
      }));
      const addEffectIndex = resolved.findIndex(
        (operation: any) => operation.type === 'add_effect',
      );
      const beforeEffect = resolved.slice(0, addEffectIndex + 1);
      const applied = await apply(beforeEffect);
      const effectResult = applied.results.find(
        (entry: any) => entry.index === addEffectIndex && entry.type === 'add_effect',
      );
      expect(effectResult).toMatchObject({ layerId: paintLayer.id, name: 'Accent halo' });
      expect(effectResult.id).toBeTruthy();
      expect(effectResult.properties.radius).toBe(`effects.${effectResult.id}.radius`);

      const afterEffect = resolved.slice(addEffectIndex + 1).map((operation: any) => ({
        ...operation,
        ...(operation.effectId === '$effect:accent-halo' ? { effectId: effectResult.id } : {}),
      }));
      await apply(afterEffect);
      let current = await project();
      const currentComposition = current.compositions[0];
      const currentPaint = currentComposition.layers.find(
        (layer: any) => layer.id === paintLayer.id,
      );
      const currentText = currentComposition.layers.find((layer: any) => layer.id === textLayer.id);
      expect(currentPaint.element.fill).toMatchObject({
        type: 'linear',
        angle: 20,
        stops: [
          { offset: 0, color: '#123456', opacity: 1 },
          { offset: 1, color: '#89ABCD', opacity: 0.8 },
        ],
      });
      expect(currentText.element).toMatchObject({ strokeColor: '#FFFFFF', strokeWidth: 2 });
      expect(currentPaint.blendMode).toBe('multiply');
      const glow = currentPaint.effects.stack.find((effect: any) => effect.id === effectResult.id);
      expect(glow).toMatchObject({ enabled: false, blendMode: 'screen', blendOpacity: 0.6 });

      await apply([
        {
          type: 'set_property_track',
          layerId: paintLayer.id,
          property: `effects.${effectResult.id}.radius`,
          keys: [{ frame: 0, value: 256, easing: 'linear' }],
        },
      ]);
      current = await project();
      const withTrack = current.compositions[0].layers.find(
        (layer: any) => layer.id === paintLayer.id,
      );
      expect(withTrack.animationTracks[`effects.${effectResult.id}.radius`]).toContainEqual(
        expect.objectContaining({ frame: 0, value: 256 }),
      );
      await apply([
        { type: 'add_data_field', fieldType: 'number', key: 'glowRadius', defaultValue: 20 },
        {
          type: 'set_layer_bindings',
          layerId: paintLayer.id,
          bindings: [
            { fieldKey: 'glowRadius', targetProperty: `effects.${effectResult.id}.radius` },
          ],
        },
      ]);
      current = await project();
      const boundPaint = current.compositions[0].layers.find(
        (layer: any) => layer.id === paintLayer.id,
      );
      expect(boundPaint.bindings).toContainEqual(
        expect.objectContaining({
          targetProperty: `effects.${effectResult.id}.radius`,
        }),
      );

      const compiled = compileDescriptor(current.compositions[0]);
      const compiledPaint = compiled.layers.find((layer) => layer.id === paintLayer.id)!;
      const effects = resolveBoundEffects(compiledPaint, { glowRadius: 42 });
      expect(effects.stack!.find((effect) => effect.id === effectResult.id)!.params.radius).toBe(
        42,
      );
      // Duplicate must remap owned tracks/bindings to a fresh native ID.
      await apply([
        { type: 'duplicate_effect', layerId: paintLayer.id, effectId: effectResult.id },
      ]);
      current = await project();
      const duplicatedLayer = current.compositions[0].layers.find(
        (layer: any) => layer.id === paintLayer.id,
      );
      const copiedGlow = duplicatedLayer.effects.stack.find(
        (effect: any) => effect.type === glow.type && effect.id !== effectResult.id,
      );
      expect(copiedGlow).toBeTruthy();
      expect(copiedGlow.id).not.toBe(effectResult.id);
      expect(copiedGlow.params).toEqual(glow.params);
      const copiedKeys = duplicatedLayer.animationTracks[`effects.${copiedGlow.id}.radius`];
      const originalKeys = duplicatedLayer.animationTracks[`effects.${effectResult.id}.radius`];
      expect(copiedKeys.map(({ id, ...key }: any) => key)).toEqual(
        originalKeys.map(({ id, ...key }: any) => key),
      );
      expect(
        copiedKeys.every(
          (key: any) => !originalKeys.some((original: any) => original.id === key.id),
        ),
      ).toBe(true);
      expect(duplicatedLayer.bindings).toContainEqual(
        expect.objectContaining({
          fieldId: duplicatedLayer.bindings.find(
            (binding: any) => binding.targetProperty === `effects.${effectResult.id}.radius`,
          ).fieldId,
          targetProperty: `effects.${copiedGlow.id}.radius`,
        }),
      );
      const orderedIds = duplicatedLayer.effects.stack.map((effect: any) => effect.id).reverse();
      const tracksBeforeReorder = structuredClone(duplicatedLayer.animationTracks);
      await apply([{ type: 'reorder_effects', layerId: paintLayer.id, effectIds: orderedIds }]);
      current = await project();
      const reorderedLayer = current.compositions[0].layers.find(
        (layer: any) => layer.id === paintLayer.id,
      );
      expect(reorderedLayer.effects.stack.map((effect: any) => effect.id)).toEqual(orderedIds);
      expect(reorderedLayer.animationTracks).toEqual(tracksBeforeReorder);
      const beforeBadStack = JSON.stringify(current);
      for (const operation of [
        { type: 'duplicate_effect', layerId: paintLayer.id, effectId: 'missing-effect' },
        {
          type: 'reorder_effects',
          layerId: paintLayer.id,
          effectIds: [...orderedIds, orderedIds[0]],
        },
      ]) {
        await expect(apply([operation])).rejects.toThrow();
        expect(JSON.stringify(await project())).toBe(beforeBadStack);
      }

      const stableRevision = revision;
      const beforeInvalid = JSON.stringify(await project());
      const outOfRange = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: stableRevision,
        mode: 'dry-run',
        operations: [
          {
            type: 'set_property_track',
            layerId: paintLayer.id,
            property: `effects.${effectResult.id}.radius`,
            keys: [{ frame: 1, value: 256.01 }],
          },
        ],
      });
      expect(outOfRange.validation.valid).toBe(false);
      expect(outOfRange.validation.errors.join(' ')).toMatch(/effect key.*must be 0–256/);
      expect(outOfRange.revision).toBe(stableRevision);
      expect(JSON.stringify(await project())).toBe(beforeInvalid);

      await expect(
        apply([
          {
            type: 'set_property_track',
            layerId: paintLayer.id,
            property: 'fill.stops[2].offset',
            keys: [{ frame: 2, value: 0.5 }],
          },
        ]),
      ).rejects.toThrow();
      expect(JSON.stringify(await project())).toBe(beforeInvalid);
      const missingEffect = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: stableRevision,
        mode: 'dry-run',
        operations: [
          {
            type: 'set_property_track',
            layerId: paintLayer.id,
            property: 'effects.not-a-native-effect.radius',
            keys: [{ frame: 3, value: 4 }],
          },
        ],
      });
      expect(missingEffect.validation.valid).toBe(false);
      expect(missingEffect.validation.errors.join(' ')).toMatch(/missing numeric effect parameter/);
      expect(missingEffect.revision).toBe(stableRevision);
      expect(JSON.stringify(await project())).toBe(beforeInvalid);

      await expect(
        apply([
          { type: 'set_layer_flags', layerId: paintLayer.id, blendMode: 'screen' },
          {
            type: 'set_layer_bindings',
            layerId: paintLayer.id,
            bindings: [
              { fieldKey: 'missingField', targetProperty: `effects.${effectResult.id}.radius` },
            ],
          },
        ]),
      ).rejects.toThrow();
      expect(JSON.stringify(await project())).toBe(beforeInvalid);
    } finally {
      await connected.close();
    }
  });
});
