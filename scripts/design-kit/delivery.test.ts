import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildExportArtifactsWithRuntime } from '../../packages/codegen/src/buildExportArtifacts';
import { getExportProfile } from '../../packages/codegen/src/exportProfiles';
import { call, connection, kitDirectory, repo } from './kit';

describe('native delivery contract', () => {
  it('authors the scenario and derives profile identity, flags and action durations without changing source', async () => {
    const c = await connection();
    const sessionId = `delivery-${randomUUID()}`;
    try {
      const created = await call(c.client, 'create_project', { sessionId });
      const operations = JSON.parse(
        await fs.readFile(
          path.join(kitDirectory, 'templates/delivery-scenario.template.json'),
          'utf8',
        ),
      );
      const edited = await call(c.client, 'apply_operations', {
        sessionId,
        expectedRevision: created.revision,
        operations,
      });
      expect(edited.validation.valid).toBe(true);
      const source = edited.project;
      const comp = source.compositions[0];
      const before = JSON.stringify(source);
      for (const [profile, real, nonReal, suffix] of [
        ['realtime', true, false, '-rt'],
        ['non-realtime', false, true, '-nrt'],
        ['dual', true, true, ''],
      ] as const) {
        const artifacts = buildExportArtifactsWithRuntime(
          source,
          comp,
          '// static compilation probe only',
          getExportProfile(profile),
        );
        expect(artifacts.valid, artifacts.errors.join('; ')).toBe(true);
        expect(artifacts.manifest).toMatchObject({
          id: `delivery-contract-example${suffix}`,
          supportsRealTime: real,
          supportsNonRealTime: nonReal,
          version: '1.0.0',
          stepCount: 1,
        });
        expect(artifacts.manifest.renderRequirements?.[0]).toMatchObject({
          resolution: { width: { exact: 1920 }, height: { exact: 1080 } },
          frameRate: { exact: 60 },
          accessToPublicInternet: { exact: false },
        });
        const durations = artifacts.manifest.actionDurations!;
        expect(durations.find((action) => action.type === 'updateAction')?.duration).toBe(150);
        expect(durations.find((action) => action.type === 'playAction')?.steps?.[0]?.duration).toBe(
          Math.round((comp.transitions[0].durationFrames / 60) * 1000),
        );
        expect(durations.find((action) => action.type === 'stopAction')?.duration).toBe(
          Math.round((comp.transitions.at(-1).durationFrames / 60) * 1000),
        );
        expect(artifacts.manifest.customActions?.map((action) => action.id)).toContain(
          'refresh-score',
        );
      }
      expect(JSON.stringify(source)).toBe(before);
      expect((await call(c.client, 'get_project', { sessionId })).revision).toBe(edited.revision);
    } finally {
      await c.close();
    }
  });

  it('rejects unsupported mode declarations in dry-run without changing the project', async () => {
    const c = await connection();
    try {
      const current = await call(c.client, 'get_project', { sessionId: 'editor' });
      const preview = await call(c.client, 'apply_operations', {
        sessionId: 'editor',
        expectedRevision: current.revision,
        mode: 'dry-run',
        operations: [
          { type: 'set_project_metadata', supportsRealTime: false, supportsNonRealTime: false },
        ],
      });
      expect(preview.validation.valid).toBe(false);
      expect(preview.validation.errors.join('; ')).toMatch(
        /must support real-time, non-real-time, or both/,
      );
      const after = await call(c.client, 'get_project', { sessionId: 'editor' });
      expect(after.revision).toBe(current.revision);
      expect(after.project).toEqual(current.project);
    } finally {
      await c.close();
    }
  });

  it('fails certification/save/export closed without a connected browser and writes no artifacts', async () => {
    const c = await connection();
    const output = path.join(repo, 'design-kit/reports', `disconnected-delivery-${randomUUID()}`);
    try {
      await expect(call(c.client, 'certify_project', { profile: 'dual' })).rejects.toThrow(
        /Certification requires OGraf Studio/,
      );
      await expect(
        call(c.client, 'save_project', { path: output + '.ogs', confirm: true }),
      ).rejects.toThrow(/Certification requires OGraf Studio/);
      await expect(
        call(c.client, 'export_package', {
          path: output + '.ograf.zip',
          confirm: true,
          profile: 'dual',
        }),
      ).rejects.toThrow(/Capture requires OGraf Studio/);
      for (const suffix of ['.ogs', '.ograf.zip'])
        expect(
          await fs.stat(output + suffix).then(
            () => true,
            () => false,
          ),
        ).toBe(false);
      await expect(
        call(c.client, 'save_project', { path: output + '.json', confirm: true }),
      ).rejects.toThrow(/must end in .ogs/);
      await expect(
        call(c.client, 'export_package', { path: output + '.zip', confirm: true }),
      ).rejects.toThrow(/must end in .ograf.zip/);
      await expect(
        call(c.client, 'save_project', { path: output + '.ogs', confirm: false }),
      ).rejects.toThrow();
    } finally {
      await c.close();
    }
  });

  it('removes action loop/text consumers and rolls back a missing action batch', async () => {
    const c = await connection();
    try {
      const seed = await call(c.client, 'get_project', { sessionId: 'editor' });
      const added = await call(c.client, 'apply_operations', {
        expectedRevision: seed.revision,
        operations: [
          { type: 'add_custom_action', actionId: 'pulse' },
          { type: 'add_layer', kind: 'text', name: 'Action text' },
          {
            type: 'set_layer_loop',
            layerName: 'Action text',
            activation: { type: 'customAction', customActionId: 'pulse' },
            durationFrames: 12,
            repeatCount: 1,
          },
          {
            type: 'update_element',
            layerName: 'Action text',
            patch: {
              textAnimation: {
                type: 'fade',
                split: 'grapheme',
                durationFrames: 12,
                replayOnUpdate: false,
                customActionId: 'pulse',
                cursor: 'none',
                cursorBlinkFrames: 12,
              },
            },
          },
        ],
      });
      expect(added.validation.valid).toBe(true);
      const removed = await call(c.client, 'apply_operations', {
        expectedRevision: added.revision,
        operations: [{ type: 'remove_custom_action', actionId: 'pulse' }],
      });
      expect(removed.validation.valid).toBe(true);
      const layer = removed.project.compositions[0].layers.find(
        (entry: any) => entry.name === 'Action text',
      );
      expect(layer.loop).toBeNull();
      expect(layer.element.textAnimation.customActionId).toBeNull();
      await expect(
        call(c.client, 'apply_operations', {
          expectedRevision: removed.revision,
          operations: [
            { type: 'set_project_metadata', name: 'Rejected metadata' },
            { type: 'remove_custom_action', actionId: 'missing' },
          ],
        }),
      ).rejects.toThrow(/Custom action not found/);
      const after = await call(c.client, 'get_project', {});
      expect(after.revision).toBe(removed.revision);
      expect(after.project).toEqual(removed.project);
    } finally {
      await c.close();
    }
  });
});
