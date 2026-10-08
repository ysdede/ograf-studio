import fs from 'node:fs/promises';
import path from 'node:path';
import * as z from 'zod/v4';
import { describe, expect, it } from 'vitest';
import { generateFieldContracts } from './field-contracts';
import { designPackageSchema, parseDesignPackage } from './schema';
import { buildPackage, call, connection, inspectPackage, kitDirectory } from './kit';

describe('upstream shader and backdrop design-kit support', () => {
  it('publishes native effect bounds alongside generic operation fields', () => {
    const schema = z.toJSONSchema(designPackageSchema, { io: 'input', unrepresentable: 'any' });
    const contract: any = generateFieldContracts(schema, { elementFields: {} }, '0'.repeat(64));
    expect(contract.effectCatalog?.['backdrop-blur']?.params.radius).toMatchObject({
      min: 0,
      max: 128,
      default: 12,
    });
    expect(contract.effectCatalog?.blur?.params.radius.max).toBe(256);
    expect(contract.effectCatalog?.['box-shadow']?.params.spread).toMatchObject({
      min: -256,
      max: 256,
    });
    expect(contract.effectCatalog?.shader?.params).toEqual({});
  });

  it('builds the focused example through native operations and retains rendered gates', async () => {
    const raw = await fs
      .readFile(path.join(kitDirectory, 'examples/upstream-effects.design.json'), 'utf8')
      .then(JSON.parse, () => null);
    expect(raw, 'The executable upstream-effects example must be generated').not.toBeNull();
    const pack = parseDesignPackage(raw);
    const conn = await connection();
    try {
      const built = await buildPackage(conn.client, pack);
      const layers = built.project.compositions[0].layers;
      const glass = layers.find((layer: any) => layer.name === 'Glass panel');
      expect(glass.effects.stack).toContainEqual(
        expect.objectContaining({
          type: 'backdrop-blur',
          enabled: true,
          blendMode: 'normal',
          params: { radius: 12 },
        }),
      );
      for (const name of ['Generative overlay', 'Input-reading pass']) {
        const layer = layers.find((entry: any) => entry.name === name);
        expect(layer.effects.stack).toContainEqual(
          expect.objectContaining({ type: 'shader', enabled: true }),
        );
      }
      const report = await inspectPackage(conn.client, pack, built);
      expect(report.status).toBe('NUMERIC_AND_SCHEMA_PASS');
      expect(report.evidence.visual).toBe('pending');
      expect(report.evidence.runtime).toBe('pending');
      const effectId = glass.effects.stack.find(
        (effect: any) => effect.type === 'backdrop-blur',
      ).id;
      let revision = built.revision;
      const before = JSON.stringify(built.project);
      const shader = layers
        .find((layer: any) => layer.name === 'Generative overlay')
        .effects.stack.find((effect: any) => effect.type === 'shader').shader;
      for (const operation of [
        { type: 'update_effect', layerId: glass.id, effectId, patch: { params: { radius: 129 } } },
        { type: 'update_effect', layerId: glass.id, effectId, patch: { blendMode: 'screen' } },
        {
          type: 'add_effect',
          layerId: glass.id,
          effectType: 'shader',
          patch: { blendMode: 'normal', shader },
        },
      ]) {
        await expect(
          call(conn.client, 'apply_operations', {
            sessionId: built.sessionId,
            expectedRevision: revision,
            operations: [operation],
          }),
        ).rejects.toThrow();
        const current = await call(conn.client, 'get_project', { sessionId: built.sessionId });
        expect(current.revision).toBe(revision);
        expect(JSON.stringify(current.project)).toBe(before);
      }
      const added = await call(conn.client, 'apply_operations', {
        sessionId: built.sessionId,
        expectedRevision: revision,
        operations: [
          {
            type: 'add_effect',
            layerId: glass.id,
            effectType: 'blur',
            patch: { name: 'Returned-path test', blendMode: 'normal', params: { radius: 0 } },
          },
        ],
      });
      revision = added.revision;
      const radiusPath = added.results.find((result: any) => result.type === 'add_effect')
        .properties.radius;
      await call(conn.client, 'apply_operations', {
        sessionId: built.sessionId,
        expectedRevision: revision,
        operations: [
          {
            type: 'set_property_track',
            layerId: glass.id,
            property: radiusPath,
            keys: [
              { frame: 0, value: 0 },
              { frame: 28, value: 12, easing: 'linear' },
            ],
          },
        ],
      });
      const sampled = await call(conn.client, 'sample_tracks', {
        sessionId: built.sessionId,
        layerIds: [glass.id],
        frames: [0, 14, 28],
        properties: [radiusPath],
      });
      expect(sampled.frames.map((frame: any) => frame.layers[0].properties[radiusPath])).toEqual([
        0, 6, 12,
      ]);
      await call(conn.client, 'delete_session', { sessionId: built.sessionId, confirm: true });
    } finally {
      await conn.close();
    }
  }, 30000);
});
