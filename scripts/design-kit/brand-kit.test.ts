import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { compileDescriptor } from '../../packages/codegen/src/compileDescriptor';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';
import { call, connection, repo } from './kit';

describe('native Brand Kit regressions through MCP', () => {
  it('authors the fillable operation scenario and preserves the supplied kit name', async () => {
    const connected = await connection();
    const sessionId = `brand-kit-template-${randomUUID()}`;
    try {
      const created = await call(connected.client, 'create_project', { sessionId });
      const seeded = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: created.revision,
        operations: [
          { type: 'add_layer', kind: 'rectangle', name: 'Brand panel' },
          { type: 'add_layer', kind: 'text', name: 'Brand headline' },
        ],
      });
      const operations = JSON.parse(
        await fs.readFile(
          path.join(repo, 'design-kit/templates/brand-kit-scenario.template.json'),
          'utf8',
        ),
      );
      await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: seeded.revision,
        operations,
      });
      const project = (await call(connected.client, 'get_project', { sessionId })).project;
      const composition = project.compositions[0];
      expect(composition.designSystem.name).toBe('Harbor News Brand Kit');
      expect(
        composition.layers.find((layer: any) => layer.name === 'Brand panel').element.fill,
      ).toBe('#F04438');
      expect(
        composition.layers.find((layer: any) => layer.name === 'Brand headline').element.color,
      ).toBe('#F04438');
      expect(
        composition.designSystem.tokens.find((token: any) => token.key === 'station.brand.alert'),
      ).toMatchObject({ type: 'color', value: '#F04438' });
    } finally {
      await connected.close();
    }
  });

  it('covers token kinds, compatible links, field defaults, runtime override and pack restoration', async () => {
    const connected = await connection();
    const sessionId = `brand-kit-regression-${randomUUID()}`;
    let revision = 0;
    const snapshot = async () => call(connected.client, 'get_project', { sessionId });
    const composition = async () => (await snapshot()).project.compositions[0];
    const apply = async (operations: unknown[]) => {
      const result = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        operations,
      });
      revision = result.revision;
      return result;
    };

    try {
      await call(connected.client, 'create_project', { sessionId });
      const seeded = await apply([
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'Brand panel',
          transform: { x: 12, y: 20, width: 360, height: 96 },
          element: { fill: '#202020', strokeColor: '#101010', strokeWidth: 2, borderRadius: 4 },
        },
        {
          type: 'add_layer',
          kind: 'text',
          name: 'Brand headline',
          transform: { x: 28, y: 34, width: 280, height: 48 },
          element: {
            content: 'Original headline',
            color: '#eeeeee',
            strokeColor: '#000000',
            strokeWidth: 0,
            fontFamily: 'Georgia, serif',
            fontSize: 32,
            fontWeight: 400,
          },
        },
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'Brand gradient',
          element: {
            fill: {
              type: 'linear',
              angle: 25,
              stops: [
                { offset: 0, color: '#ffffff', opacity: 0 },
                { offset: 0.5, color: '#888888', opacity: 0.75 },
                { offset: 1, color: '#111111', opacity: 1 },
              ],
            },
          },
        },
        {
          type: 'add_layer',
          kind: 'rectangle',
          name: 'Operator accent',
          element: { fill: '#550000' },
        },
        { type: 'set_layer_semantics', layerName: 'Brand panel', patch: { role: 'container' } },
        { type: 'set_layer_semantics', layerName: 'Brand headline', patch: { role: 'headline' } },
        { type: 'set_layer_semantics', layerName: 'Operator accent', patch: { role: 'accent' } },
        {
          type: 'add_effect',
          layerName: 'Brand panel',
          effectType: 'glow',
          patch: { enabled: true, params: { radius: 2, color: '#000000', opacity: 0.25 } },
        },
        {
          type: 'add_data_field',
          fieldType: 'color',
          key: 'operatorAccent',
          defaultValue: '#550000',
        },
        {
          type: 'set_layer_bindings',
          layerName: 'Operator accent',
          bindings: [{ fieldKey: 'operatorAccent', targetProperty: 'fill' }],
        },
      ]);
      expect(seeded.revision).toBe(1);

      let current = await composition();
      const beforeHeadline = current.layers.find((layer: any) => layer.name === 'Brand headline');
      const originalTransform = structuredClone(beforeHeadline.keyframes[0].transform);
      await apply([{ type: 'apply_style_pack', stylePack: 'news' }]);
      current = await composition();
      expect(current.designSystem.name).toBe('News Brand Kit');
      expect(current.designSystem.tokens).toHaveLength(24);
      expect(
        current.layers.find((layer: any) => layer.name === 'Brand headline').element,
      ).toMatchObject({
        fontFamily: 'Arial, Helvetica, sans-serif',
        fontSize: 64,
        fontWeight: 700,
      });
      expect(
        current.dataFields.find((field: any) => field.key === 'operatorAccent').defaultValue,
      ).toBe('#E11D2E');

      await apply([
        {
          type: 'update_element',
          layerName: 'Brand headline',
          patch: { content: 'Operator revision' },
        },
        { type: 'update_transform', layerName: 'Brand headline', patch: { x: 99 } },
      ]);
      await apply([{ type: 'remove_style_pack' }]);
      current = await composition();
      const restored = current.layers.find((layer: any) => layer.name === 'Brand headline');
      expect(restored.element).toMatchObject({
        fontFamily: 'Georgia, serif',
        fontSize: 32,
        fontWeight: 400,
        content: 'Operator revision',
      });
      expect(restored.keyframes[0].transform.x).toBe(99);
      expect(restored.keyframes[0].transform.y).toBe(originalTransform.y);
      expect(
        current.dataFields.find((field: any) => field.key === 'operatorAccent').defaultValue,
      ).toBe('#550000');
      expect(current.designSystem.tokens).toHaveLength(0);

      // Text is a valid token kind but has no compatible layer target in the current contract.
      await apply([
        {
          type: 'upsert_design_token',
          key: 'station.brand.primary',
          name: 'Primary',
          tokenType: 'color',
          value: '#D02030',
        },
        {
          type: 'upsert_design_token',
          key: 'station.brand.metric',
          name: 'Metric',
          tokenType: 'number',
          value: 16,
        },
        {
          type: 'upsert_design_token',
          key: 'station.brand.caption',
          name: 'Caption',
          tokenType: 'text',
          value: 'LIVE',
        },
        {
          type: 'upsert_design_token',
          key: 'station.brand.family',
          name: 'Family',
          tokenType: 'font-family',
          value: 'Arial, sans-serif',
        },
        {
          type: 'upsert_design_token',
          key: 'station.brand.weight',
          name: 'Weight',
          tokenType: 'font-weight',
          value: 700,
        },
        {
          type: 'upsert_design_token',
          key: 'station.brand.opacity',
          name: 'Effect opacity',
          tokenType: 'number',
          value: 0.5,
        },
        {
          type: 'upsert_design_token',
          key: 'station.brand.operator-color',
          name: 'Operator color',
          tokenType: 'color',
          value: '#446688',
        },
      ]);
      current = await composition();
      const token = (key: string) =>
        current.designSystem.tokens.find((entry: any) => entry.key === key);
      const primaryId = token('station.brand.primary').id;
      const operatorColorId = token('station.brand.operator-color').id;
      const glow = current.layers
        .find((layer: any) => layer.name === 'Brand panel')
        .effects.stack.find((effect: any) => effect.type === 'glow');
      expect(glow).toBeDefined();

      await apply([
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.primary',
          targetProperty: 'fill',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.primary',
          targetProperty: 'strokeColor',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.primary',
          targetProperty: 'dropShadowColor',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.metric',
          targetProperty: 'borderRadius',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.metric',
          targetProperty: 'borderRadiusTopLeft',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.metric',
          targetProperty: 'borderRadiusTopRight',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.metric',
          targetProperty: 'borderRadiusBottomRight',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.metric',
          targetProperty: 'borderRadiusBottomLeft',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.primary',
          targetProperty: `effects.${glow.id}.color`,
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.metric',
          targetProperty: 'strokeWidth',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.metric',
          targetProperty: `effects.${glow.id}.radius`,
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand panel',
          tokenKey: 'station.brand.opacity',
          targetProperty: `effects.${glow.id}.opacity`,
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand headline',
          tokenKey: 'station.brand.primary',
          targetProperty: 'color',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand headline',
          tokenKey: 'station.brand.metric',
          targetProperty: 'fontSize',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand headline',
          tokenKey: 'station.brand.family',
          targetProperty: 'fontFamily',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand headline',
          tokenKey: 'station.brand.weight',
          targetProperty: 'fontWeight',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand gradient',
          tokenKey: 'station.brand.primary',
          targetProperty: 'fill.stops[1].color',
        },
        { type: 'update_data_field', fieldKey: 'operatorAccent', defaultTokenId: operatorColorId },
      ]);
      current = await composition();
      expect(current.dataFields.find((field: any) => field.key === 'operatorAccent')).toMatchObject(
        {
          defaultValue: '#446688',
          defaultTokenId: operatorColorId,
        },
      );

      // A token edit updates bound authored values and the linked color field default.
      await apply([
        {
          type: 'upsert_design_token',
          tokenId: primaryId,
          key: 'station.brand.primary',
          tokenType: 'color',
          value: '#33AA77',
        },
        {
          type: 'upsert_design_token',
          tokenId: operatorColorId,
          key: 'station.brand.operator-color',
          tokenType: 'color',
          value: '#1122CC',
        },
      ]);
      current = await composition();
      const gradient = current.layers.find((layer: any) => layer.name === 'Brand gradient').element
        .fill;
      expect(gradient).toMatchObject({
        angle: 25,
        stops: [
          { offset: 0, color: '#ffffff', opacity: 0 },
          { offset: 0.5, color: '#33AA77', opacity: 0.75 },
          { offset: 1, color: '#111111', opacity: 1 },
        ],
      });
      expect(
        current.dataFields.find((field: any) => field.key === 'operatorAccent').defaultValue,
      ).toBe('#1122CC');
      expect(
        current.layers.find((layer: any) => layer.name === 'Brand headline').element,
      ).toMatchObject({
        color: '#33AA77',
        fontFamily: 'Arial, sans-serif',
        fontSize: 16,
        fontWeight: 700,
      });
      expect(
        current.layers.find((layer: any) => layer.name === 'Brand panel').element,
      ).toMatchObject({
        fill: '#33AA77',
        strokeColor: '#33AA77',
        strokeWidth: 16,
        borderRadius: { topLeft: 16, topRight: 16, bottomRight: 16, bottomLeft: 16 },
      });
      expect(
        current.layers.find((layer: any) => layer.name === 'Brand panel').effects.dropShadowColor,
      ).toBe('#33AA77');
      expect(
        current.layers
          .find((layer: any) => layer.name === 'Brand panel')
          .effects.stack.find((effect: any) => effect.id === glow.id).params,
      ).toMatchObject({ color: '#33AA77', radius: 16, opacity: 0.5 });

      // The native runtime resolver retains the authored layer value when the field is omitted and uses supplied data when present.
      const descriptor = compileDescriptor(current);
      const nativeOperator = current.layers.find((layer: any) => layer.name === 'Operator accent');
      const runtimeLayer = descriptor.layers.find((layer: any) => layer.id === nativeOperator.id);
      expect(runtimeLayer).toBeDefined();
      if (!runtimeLayer) throw new Error('Compiled operator layer missing');
      expect(resolveBoundElement(runtimeLayer, {})).toMatchObject({
        type: 'rectangle',
        fill: '#550000',
      });
      expect(resolveBoundElement(runtimeLayer, { operatorAccent: '#00CCFF' })).toMatchObject({
        type: 'rectangle',
        fill: '#00CCFF',
      });

      const beforeInvalid = await snapshot();
      await expect(
        apply([
          {
            type: 'bind_design_token',
            layerName: 'Brand headline',
            tokenKey: 'station.brand.caption',
            targetProperty: 'fontFamily',
          },
        ]),
      ).rejects.toThrow(/font-family/);
      await expect(
        apply([
          {
            type: 'bind_design_token',
            layerName: 'Brand headline',
            tokenKey: 'missing.token',
            targetProperty: 'color',
          },
        ]),
      ).rejects.toThrow(/design-token key not found: missing\.token/);
      await expect(
        apply([
          {
            type: 'upsert_design_token',
            key: 'station.brand.invalid-color',
            tokenType: 'color',
            value: 'red',
          },
        ]),
      ).rejects.toThrow(/#RRGGBB/);
      // `key` alone does not update an existing token. The native contract requires tokenId.
      await expect(
        apply([
          {
            type: 'upsert_design_token',
            key: 'station.brand.primary',
            tokenType: 'color',
            value: '#FFFFFF',
          },
        ]),
      ).rejects.toThrow(/key already exists/);
      const afterInvalid = await snapshot();
      expect(afterInvalid.revision).toBe(beforeInvalid.revision);
      expect(afterInvalid.project).toEqual(beforeInvalid.project);

      // Removal requires a detach unless force=true; unbind preserves the last materialized value.
      await apply([
        {
          type: 'upsert_design_token',
          key: 'station.brand.removable',
          tokenType: 'color',
          value: '#991144',
        },
        {
          type: 'bind_design_token',
          layerName: 'Brand headline',
          tokenKey: 'station.brand.removable',
          targetProperty: 'strokeColor',
        },
      ]);
      current = await composition();
      const removable = current.designSystem.tokens.find(
        (entry: any) => entry.key === 'station.brand.removable',
      );
      const heldStroke = current.layers.find((layer: any) => layer.name === 'Brand headline')
        .element.strokeColor;
      await expect(apply([{ type: 'remove_design_token', tokenId: removable.id }])).rejects.toThrow(
        /bound by/,
      );
      await apply([
        { type: 'unbind_design_token', layerName: 'Brand headline', targetProperty: 'strokeColor' },
        { type: 'remove_design_token', tokenId: removable.id },
      ]);
      current = await composition();
      expect(
        current.layers.find((layer: any) => layer.name === 'Brand headline').element.strokeColor,
      ).toBe(heldStroke);
      expect(current.designSystem.tokens.some((entry: any) => entry.id === removable.id)).toBe(
        false,
      );
    } finally {
      await connected.close();
    }
  });
});
