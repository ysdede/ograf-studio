import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { compileDescriptor } from '../../packages/codegen/src/compileDescriptor';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';
import { call, connection, kitDirectory } from './kit';

describe('native advanced rendering contract through MCP', () => {
  it('resolves scenario IDs from native state, samples shader/light values, and rejects invalid references atomically', async () => {
    const connected = await connection();
    const sessionId = `advanced-rendering-${randomUUID()}`;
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
        { type: 'add_layer', kind: 'rectangle', name: 'Path source', element: { fill: '#FFFFFF' } },
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'Alpha source',
          element: { fill: '#FFFFFF' },
        },
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'Alpha target',
          element: { fill: '#778899' },
        },
        { type: 'add_layer', kind: 'rectangle', name: 'Path target', element: { fill: '#445566' } },
        { type: 'add_layer', kind: 'rectangle', name: 'Clip parent', element: { fill: '#223344' } },
        { type: 'add_layer', kind: 'rectangle', name: 'Clip child', element: { fill: '#AABBCC' } },
        { type: 'add_layer', kind: 'rectangle', name: 'Light sweep', element: { fill: '#FFFFFF' } },
        { type: 'add_layer', kind: 'rectangle', name: 'Shader fill', element: { fill: '#FFFFFF' } },
      ]);
      const composition = (await project()).compositions[0];
      const layerId = (name: string) => {
        const layer = composition.layers.find((candidate: any) => candidate.name === name);
        if (!layer?.id) throw new Error(`Seed layer missing: ${name}`);
        return layer.id;
      };
      const ids = {
        pathSource: layerId('Path source'),
        alphaSource: layerId('Alpha source'),
        alphaTarget: layerId('Alpha target'),
        pathTarget: layerId('Path target'),
        clipParent: layerId('Clip parent'),
        clipChild: layerId('Clip child'),
        lightSweep: layerId('Light sweep'),
        shaderFill: layerId('Shader fill'),
      };
      const scenario = JSON.parse(
        await fs.readFile(
          path.join(kitDirectory, 'templates/advanced-rendering-scenario.template.json'),
          'utf8',
        ),
      );
      const layerReferences: Record<string, string> = {
        '$layer:path-source': ids.pathSource,
        '$layer:alpha-source': ids.alphaSource,
        '$layer:alpha-target': ids.alphaTarget,
        '$layer:path-target': ids.pathTarget,
        '$layer:clip-parent': ids.clipParent,
        '$layer:clip-child': ids.clipChild,
        '$layer:light-sweep': ids.lightSweep,
        '$layer:shader-fill': ids.shaderFill,
      };
      // Parent and mask-source references need the same native-ID resolution as targets.
      const resolved = JSON.parse(JSON.stringify(scenario), (_key, value) => {
        if (typeof value !== 'string' || !value.startsWith('$layer:')) return value;
        const id = layerReferences[value];
        if (!id) throw new Error('Unknown scenario layer reference: ' + value);
        return id;
      });
      const patternIndex = resolved.findIndex(
        (operation: any) => operation.type === 'set_tiling_pattern',
      );
      const lightingIndex = resolved.findIndex(
        (operation: any) => operation.type === 'set_layer_lighting',
      );
      const patternApplied = await apply(resolved.slice(0, patternIndex + 1));
      const patternResult = patternApplied.results.find(
        (entry: any) => entry.index === patternIndex && entry.type === 'set_tiling_pattern',
      );
      expect(patternResult?.id).toBeTruthy();
      const patternId = patternResult.id;
      await apply(resolved.slice(patternIndex + 1, lightingIndex));
      const linked = {
        ...resolved[lightingIndex],
        link: { ...resolved[lightingIndex].link, patternId },
      };
      await apply([linked, ...resolved.slice(lightingIndex + 1)]);

      const current = (await project()).compositions[0];
      const byId = (id: string) => current.layers.find((layer: any) => layer.id === id);
      const pathSource = byId(ids.pathSource);
      const alphaSource = byId(ids.alphaSource);
      expect(pathSource.element.type).toBe('path');
      expect(pathSource.element.stretchInsets).toEqual({
        left: 24,
        right: 24,
        top: 16,
        bottom: 16,
      });
      expect(byId(ids.alphaTarget).mask).toMatchObject({
        sourceLayerId: ids.alphaSource,
        mode: 'alpha',
        inverted: false,
      });
      expect(alphaSource.isMaskOnly).toBe(true);
      expect(byId(ids.pathTarget).mask).toMatchObject({
        sourceLayerId: ids.pathSource,
        mode: 'path',
        inverted: true,
      });
      expect(pathSource.isMaskOnly).toBe(false);
      expect(byId(ids.clipParent).clipChildren).toBe(true);
      expect(byId(ids.clipChild)).toMatchObject({
        parentId: ids.clipParent,
        constraints: { horizontal: 'left-right', vertical: 'top-bottom' },
      });
      expect(
        current.patterns.find((pattern: any) => pattern.id === patternId)?.lighting,
      ).toMatchObject({ cycleFrames: 120, intensity: 1, glow: 1.2 });
      expect(byId(ids.lightSweep).lighting).toMatchObject({
        patternId,
        role: 'glow',
        cyclesPerLoop: 2,
      });
      expect(
        current.layers.some(
          (layer: any) => layer.element.type === 'pattern' && layer.element.patternId === patternId,
        ),
      ).toBe(true);

      const shaderLayer = byId(ids.shaderFill);
      const generated = current.dataFields.find(
        (field: any) =>
          field.generatedShaderParameter?.layerId === ids.shaderFill &&
          field.generatedShaderParameter?.name === 'glow',
      );
      expect(generated).toMatchObject({ key: expect.any(String), type: 'number', defaultValue: 1 });
      expect(shaderLayer.bindings).toContainEqual(
        expect.objectContaining({ fieldId: generated.id, targetProperty: 'fill.parameters.glow' }),
      );
      const sample = await call(connected.client, 'sample_tracks', {
        sessionId,
        frames: [0, 6, 12],
        layerIds: [ids.shaderFill],
        properties: ['fill.parameters.glow'],
        loopElapsedFrame: 30,
      });
      const sampledShaderFrames = sample.frames.map((frame: any) => ({
        frame: frame.frame,
        layer: frame.layers.find((layer: any) => layer.layerId === ids.shaderFill),
      }));
      expect(
        sampledShaderFrames.map((entry: any) => entry.layer.properties['fill.parameters.glow']),
      ).toEqual([1, 1.25, 1.5]);
      const lightSample = await call(connected.client, 'sample_tracks', {
        sessionId,
        frames: [0],
        layerIds: [ids.lightSweep],
        properties: ['opacity'],
        loopElapsedFrame: 30,
      });
      const sampledLight = lightSample.frames[0].layers.find(
        (layer: any) => layer.layerId === ids.lightSweep,
      );
      expect(sampledLight.lighting).toMatchObject({ patternId, role: 'glow', sourceLoopFrame: 30 });
      const descriptor = compileDescriptor(current);
      const runtimeLayer = descriptor.layers.find((layer: any) => layer.id === ids.shaderFill);
      expect(runtimeLayer).toBeDefined();
      if (!runtimeLayer) throw new Error('Compiled shader layer missing');
      expect(resolveBoundElement(runtimeLayer, { [generated.key]: 0.4 })).toMatchObject({
        type: 'rectangle',
        fill: { type: 'shader', parameters: { glow: 0.4 } },
      });
      const lottie = current.layers.find((layer: any) => layer.name === 'Self-contained Lottie');
      expect(lottie?.element).toMatchObject({
        type: 'lottie',
        speed: 1,
        animationData: { fr: 25, ip: 0, op: 50, layers: [] },
      });

      const stableRevision = revision;
      const beforeInvalid = JSON.stringify(await project());
      await expect(
        apply([
          {
            type: 'set_layer_mask',
            layerId: ids.pathSource,
            sourceLayerId: ids.pathTarget,
            mode: 'path',
            inverted: false,
            hideSource: false,
          },
        ]),
      ).rejects.toThrow(/cyclic mask/);
      expect(revision).toBe(stableRevision);
      expect(JSON.stringify(await project())).toBe(beforeInvalid);
      await expect(
        apply([
          {
            type: 'set_layer_mask',
            layerId: ids.pathTarget,
            sourceLayerId: 'missing-source',
            mode: 'path',
            inverted: false,
            hideSource: false,
          },
        ]),
      ).rejects.toThrow();
      expect(JSON.stringify(await project())).toBe(beforeInvalid);
      await expect(
        apply([
          {
            type: 'set_layer_layout',
            layerId: ids.clipParent,
            parentId: ids.clipChild,
          },
        ]),
      ).rejects.toThrow(/cycle/);
      expect(JSON.stringify(await project())).toBe(beforeInvalid);
      await expect(
        apply([
          {
            type: 'set_tiling_pattern',
            patternId,
            patch: { lighting: { intensity: 4.01 } },
            createLayer: false,
          },
        ]),
      ).rejects.toThrow();
      expect(JSON.stringify(await project())).toBe(beforeInvalid);
    } finally {
      await connected.close();
    }
  });
});
