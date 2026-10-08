import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { call, connection, kitDirectory } from './kit';
import { compileDescriptor } from '../../packages/codegen/src/index';
import { resolveBoundEffects } from '../../packages/ograf-runtime/src/renderElement';

describe('native CSS shadow recipe through MCP', () => {
  it('uses returned paths for tracks and data, and rejects invalid stack edits atomically', async () => {
    const conn = await connection();
    const sessionId = 'box-shadow-' + randomUUID();
    let revision = 0;
    const apply = async (operations: unknown[]) => {
      const result = await call(conn.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        operations,
      });
      revision = result.revision;
      return result;
    };
    const project = async () => (await call(conn.client, 'get_project', { sessionId })).project;
    try {
      revision = (await call(conn.client, 'create_project', { sessionId })).revision;
      await apply([
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'Reference panel',
          transform: { x: 96, y: 820, width: 1050, height: 156 },
          element: { fill: '#f3f0e8' },
        },
      ]);
      const recipe = JSON.parse(
        await fs.readFile(
          path.join(kitDirectory, 'templates/css-box-shadow.operation.template.json'),
          'utf8',
        ),
      );
      const result = await apply([{ ...recipe, layerName: 'Reference panel' }]);
      const effect = result.results.find((entry: any) => entry.type === 'add_effect');
      expect(effect.id).toBeTruthy();
      expect(Object.keys(effect.properties).sort()).toEqual([
        'blur',
        'color',
        'offsetX',
        'offsetY',
        'opacity',
        'spread',
      ]);
      await apply([
        {
          type: 'set_property_track',
          layerName: 'Reference panel',
          property: effect.properties.blur,
          keys: [
            { frame: 0, value: 0 },
            { frame: 24, value: 18 },
          ],
        },
        {
          type: 'set_property_track',
          layerName: 'Reference panel',
          property: effect.properties.spread,
          keys: [
            { frame: 0, value: 0 },
            { frame: 24, value: 2 },
          ],
        },
        { type: 'add_data_field', fieldType: 'number', key: 'shadowBlur', defaultValue: 18 },
        { type: 'add_data_field', fieldType: 'color', key: 'shadowColor', defaultValue: '#000000' },
        {
          type: 'set_layer_bindings',
          layerName: 'Reference panel',
          bindings: [
            { fieldKey: 'shadowBlur', targetProperty: effect.properties.blur },
            { fieldKey: 'shadowColor', targetProperty: effect.properties.color },
          ],
        },
      ]);
      const authored = await project();
      const panel = authored.compositions[0].layers.find(
        (layer: any) => layer.name === 'Reference panel',
      );
      expect(panel.effects.stack[0]).toMatchObject({
        id: effect.id,
        type: 'box-shadow',
        enabled: true,
        params: { offsetX: 0, offsetY: 5, blur: 18, spread: 0, color: '#000000', opacity: 0.14 },
      });
      expect(panel.animationTracks[effect.properties.blur]).toHaveLength(2);
      expect(panel.animationTracks[effect.properties.spread]).toHaveLength(2);
      const sampled = await call(conn.client, 'sample_tracks', {
        sessionId,
        layerIds: [panel.id],
        frames: [24],
        properties: [effect.properties.blur, effect.properties.spread],
      });
      expect(sampled.frames[0].layers[0].properties).toEqual({
        [effect.properties.blur]: 18,
        [effect.properties.spread]: 2,
      });
      const compiled = compileDescriptor(authored.compositions[0]);
      const resolved = resolveBoundEffects(
        compiled.layers.find((layer) => layer.id === panel.id)!,
        { shadowBlur: 42, shadowColor: '#112233' },
      );
      expect(resolved.stack!.find((entry) => entry.id === effect.id)!.params).toMatchObject({
        blur: 42,
        color: '#112233',
      });
      for (const invalid of [
        {
          type: 'update_effect',
          layerName: 'Reference panel',
          effectId: effect.id,
          patch: { blendMode: 'screen' },
        },
        { ...recipe, layerName: 'Reference panel', index: 0 },
        {
          type: 'update_effect',
          layerName: 'Reference panel',
          effectId: effect.id,
          patch: { params: { blur: 256.01 } },
        },
      ]) {
        const before = JSON.stringify(await project());
        await expect(apply([invalid])).rejects.toThrow();
        expect(JSON.stringify(await project())).toBe(before);
      }
      expect((await call(conn.client, 'validate_project', { sessionId })).validation.valid).toBe(
        true,
      );
    } finally {
      await conn.close();
    }
  });
});
