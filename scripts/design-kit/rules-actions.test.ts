import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { compileDescriptor } from '../../packages/codegen/src/compileDescriptor';
import {
  RuntimeVisualRules,
  visualRuleEffectFor,
} from '../../packages/ograf-runtime/src/runtimeVisualRules';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';
import { authoringOperationSchema } from '../../packages/agent-tools/src/schemas';
import { call, connection, repo } from './kit';

const scenarioPath = path.join(repo, 'design-kit/templates/rules-actions-scenario.template.json');

describe('native visual-rules authoring contract', () => {
  it('executes the raw operation scenario through MCP and evaluates compiled rule states', async () => {
    const connected = await connection();
    const sessionId = `rules-actions-${randomUUID()}`;
    try {
      const created = await call(connected.client, 'create_project', { sessionId });
      const operations = JSON.parse(await fs.readFile(scenarioPath, 'utf8')) as any[];
      const seeded = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: created.revision,
        operations: operations.slice(0, 6),
      });
      const project = (await call(connected.client, 'get_project', { sessionId })).project;
      const composition = project.compositions[0];
      const byName = (name: string) =>
        composition.layers.find((layer: any) => layer.name === name).id;
      const fieldId = (key: string) =>
        composition.dataFields.find((field: any) => field.key === key).id;
      const ownerId = byName('Rules Owner');
      const panelId = byName('Rules Panel');
      const ruleOperation = structuredClone(operations[6]);
      const rules = ruleOperation.rules;
      rules[0].fieldId = fieldId('home');
      rules[0].compareFieldId = fieldId('away');
      rules[0].conditions[0].fieldId = fieldId('status');
      rules[0].actions[0].targetLayerId = panelId;
      rules[1].actions[0].targetLayerId = panelId;
      // This is the scenario's actual native operation shape after resolving native IDs.
      const applied = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: seeded.revision,
        // Keep the scenario's layerName selector; the native operation requires exactly one selector.
        operations: [ruleOperation],
      });
      const authored = applied.project.compositions[0];
      expect(authored.layers.find((layer: any) => layer.id === ownerId).visualRules).toHaveLength(
        2,
      );
      expect(authored.customActions.map((item: any) => item.actionId)).toContain('refresh-board');

      const descriptor = compileDescriptor(authored);
      const runtimeLayers = descriptor.layers.map((layer: any) => ({ ...layer }));
      const owner = runtimeLayers.find((layer: any) => layer.id === ownerId)!;
      const panel = runtimeLayers.find((layer: any) => layer.id === panelId)!;
      const rulesRuntime = new RuntimeVisualRules(runtimeLayers, authored.frameRate);
      const update = (data: Record<string, unknown>) => {
        rulesRuntime.update(data, Number.NEGATIVE_INFINITY);
        rulesRuntime.publish(Number.POSITIVE_INFINITY);
      };
      update({ home: 2, away: 1, status: 'LIVE' });
      expect(resolveBoundElement(panel, { home: 2, away: 1, status: 'LIVE' })).toMatchObject({
        fill: '#D4AF37',
      });
      update({ home: 2, away: 1, status: 'FINAL' });
      expect(resolveBoundElement(panel, { home: 2, away: 1, status: 'FINAL' })).not.toMatchObject({
        fill: '#D4AF37',
      });

      const [customRule] = rulesRuntime.eventFired(
        'custom-action',
        {},
        { hostLayerId: owner.id, eventId: 'refresh-board' },
      );
      expect(customRule?.rule.id).toBe('refresh-event');
      expect(rulesRuntime.delayMs(customRule!)).toBe((2 / authored.frameRate) * 1000);
      rulesRuntime.run(customRule!);
      update({ home: 0, away: 0, status: '' });
      expect(visualRuleEffectFor(panel, {})).toMatchObject({ visibility: true });
    } finally {
      await connected.close();
    }
  });

  it('accepts native operator boundaries and rejects contradictory/invalid native rules atomically', async () => {
    const connected = await connection();
    const sessionId = `rules-atomic-${randomUUID()}`;
    try {
      const created = await call(connected.client, 'create_project', { sessionId });
      const seeded = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: created.revision,
        operations: [
          { type: 'add_layer', kind: 'rectangle', name: 'Owner' },
          { type: 'add_layer', kind: 'rectangle', name: 'Target' },
          {
            type: 'add_data_field',
            fieldType: 'integer',
            key: 'score',
            label: 'Score',
            defaultValue: 0,
          },
        ],
      });
      const project = () => call(connected.client, 'get_project', { sessionId });
      const before = await project();
      const ownerId = before.project.compositions[0].layers[0].id;
      const targetId = before.project.compositions[0].layers[1].id;
      const fieldId = before.project.compositions[0].dataFields[0].id;
      const baseRule = {
        id: 'inclusive-range',
        name: 'Inclusive range',
        enabled: true,
        trigger: 'data',
        fieldId,
        sourcePath: [],
        operator: 'between',
        value: [1, 4],
        actions: [
          {
            type: 'property',
            targetProperty: 'fill',
            value: '#00AACC',
            targetLayerId: targetId,
            transitionFrames: 0,
          },
        ],
      };
      expect(
        authoringOperationSchema.safeParse({
          type: 'set_layer_visual_rules',
          layerId: ownerId,
          rules: [baseRule],
        }).success,
      ).toBe(true);
      const applied = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: seeded.revision,
        operations: [{ type: 'set_layer_visual_rules', layerId: ownerId, rules: [baseRule] }],
      });
      const descriptor = compileDescriptor(applied.project.compositions[0]);
      const runtimeLayers = descriptor.layers.map((layer: any) => ({ ...layer }));
      const panel = runtimeLayers.find((layer: any) => layer.id === targetId)!;
      const rulesRuntime = new RuntimeVisualRules(
        runtimeLayers,
        applied.project.compositions[0].frameRate,
      );
      const evaluate = (score: number) => {
        const data = { score };
        rulesRuntime.update(data, Number.NEGATIVE_INFINITY);
        rulesRuntime.publish(Number.POSITIVE_INFINITY);
        return resolveBoundElement(panel, data);
      };
      expect(evaluate(1)).toMatchObject({ fill: '#00AACC' });
      expect(evaluate(4)).toMatchObject({ fill: '#00AACC' });
      expect(evaluate(5)).not.toMatchObject({ fill: '#00AACC' });

      const invalidRules = [
        { ...baseRule, actions: [{ type: 'toggle-visibility', targetLayerId: targetId }] },
        { ...baseRule, fieldId: 'missing-field' },
        {
          ...baseRule,
          actions: [{ type: 'visibility', visible: true, targetLayerId: 'missing-layer' }],
        },
      ];
      for (let index = 0; index < invalidRules.length; index++) {
        const rules = invalidRules[index];
        const invalid = authoringOperationSchema.safeParse({
          type: 'set_layer_visual_rules',
          layerId: ownerId,
          rules: [rules],
        });
        if (index === 0) expect(invalid.success).toBe(false);
        await expect(
          call(connected.client, 'apply_operations', {
            sessionId,
            expectedRevision: applied.revision,
            operations: [{ type: 'set_layer_visual_rules', layerId: ownerId, rules: [rules] }],
          }),
        ).rejects.toThrow();
      }
      const after = await project();
      expect(after.revision).toBe(applied.revision);
      expect(after.project).toEqual(applied.project);
    } finally {
      await connected.close();
    }
  });
});
