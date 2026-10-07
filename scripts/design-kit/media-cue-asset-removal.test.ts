import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { call, connection } from './kit';
import { createMediaCue } from '../../packages/scene-model/src/index';

describe('asset removal and Media Cue source references', () => {
  it('shows dry-run asset removal leaves a cue reference, validation catches it, and session stays unchanged', async () => {
    const connected = await connection();
    const sessionId = `cue-asset-removal-${randomUUID()}`;
    let revision = 0;
    const apply = async (operations: unknown[], mode: 'apply' | 'dry-run' = 'apply') => {
      const result = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        mode,
        operations,
      });
      if (mode === 'apply') {
        expect(result.validation.valid, JSON.stringify(result.validation.errors)).toBe(true);
        revision = result.revision;
      }
      return result;
    };

    try {
      const created = await call(connected.client, 'create_project', {
        sessionId,
        name: 'Cue asset reference audit',
      });
      revision = created.revision;
      const initial = (await call(connected.client, 'get_project', { sessionId })).project;
      const composition = initial.compositions[0];
      const assetResult = await apply([
        {
          type: 'add_asset',
          compositionId: composition.id,
          name: 'Tone',
          mimeType: 'audio/wav',
          data: 'UklGRiQAAABX',
        },
      ]);
      const assetId = assetResult.summary.generatedIds.find((x: any) => x.kind === 'asset').id;
      const cue = createMediaCue({
        name: 'Cue holding asset reference',
        sources: [
          { id: 'tone', name: 'Tone', kind: 'clip', mediaType: 'audio', src: `asset:${assetId}` },
        ],
        activeSourceId: 'tone',
      });
      await apply([{ type: 'add_media_cue', compositionId: composition.id, cue }]);
      const before = await call(connected.client, 'get_project', { sessionId });
      expect(before.project.compositions[0].assets.some((asset: any) => asset.id === assetId)).toBe(
        true,
      );
      expect(before.project.compositions[0].mediaCues[0].sources[0].src).toBe(`asset:${assetId}`);

      for (const force of [false, true]) {
        const dryRun = await apply(
          [{ type: 'remove_asset', compositionId: composition.id, assetId, force }],
          'dry-run',
        );

        // The authoring operation does not treat Media Cue sources as remove_asset consumers.
        // The project validator does independently detect the dangling asset reference.
        expect(
          dryRun.project.compositions[0].assets.some((asset: any) => asset.id === assetId),
        ).toBe(false);
        expect(dryRun.project.compositions[0].mediaCues[0].sources[0].src).toBe(`asset:${assetId}`);
        expect(dryRun.validation.valid).toBe(false);
        expect(dryRun.validation.errors.join(' ')).toMatch(
          /media cue .* references a missing asset/i,
        );

        const after = await call(connected.client, 'get_project', { sessionId });
        expect(after.revision).toBe(before.revision);
        expect(after.project).toEqual(before.project);
      }
    } finally {
      await connected.close();
    }
  });

  it('catches retained nested object/array asset defaults for either removal policy without committing', async () => {
    const connected = await connection();
    const sessionId = 'nested-asset-removal-' + randomUUID();
    let revision = 0;
    const apply = async (operations: unknown[], mode: 'apply' | 'dry-run' = 'apply') => {
      const result = await call(connected.client, 'apply_operations', {
        sessionId,
        expectedRevision: revision,
        mode,
        operations,
      });
      if (mode === 'apply') {
        expect(result.validation.valid, JSON.stringify(result.validation.errors)).toBe(true);
        revision = result.revision;
      }
      return result;
    };
    try {
      const created = await call(connected.client, 'create_project', {
        sessionId,
        name: 'Nested asset default audit',
      });
      revision = created.revision;
      const added = await apply([
        { type: 'add_asset', name: 'Logo', mimeType: 'image/svg+xml', data: 'PHN2Zz48L3N2Zz4=' },
      ]);
      const assetId = added.project.compositions[0].assets[0].id;
      const reference = 'asset:' + assetId;
      const portrait = {
        key: 'portrait',
        fieldType: 'image-url',
        defaultValue: reference,
        required: false,
      };
      await apply([
        {
          type: 'add_data_field',
          fieldType: 'object',
          key: 'person',
          defaultValue: { portrait: reference },
          properties: [portrait],
        },
        {
          type: 'add_data_field',
          fieldType: 'array',
          key: 'people',
          defaultValue: [{ portrait: reference }],
          items: {
            key: 'person',
            fieldType: 'object',
            defaultValue: { portrait: reference },
            properties: [portrait],
          },
        },
      ]);
      const before = await call(connected.client, 'get_project', { sessionId });
      for (const force of [false, true]) {
        const projected = await apply([{ type: 'remove_asset', assetId, force }], 'dry-run');
        const comp = projected.project.compositions[0];
        expect(comp.assets).toEqual([]);
        expect(
          comp.dataFields.find((field: any) => field.key === 'person').defaultValue.portrait,
        ).toBe(reference);
        expect(
          comp.dataFields.find((field: any) => field.key === 'people').defaultValue[0].portrait,
        ).toBe(reference);
        expect(projected.validation.valid).toBe(false);
        expect(projected.validation.errors).toEqual(
          expect.arrayContaining([
            expect.stringMatching(/data field "person"\.portrait.*references a missing asset/),
            expect.stringMatching(/data field "people"\[0\]\.portrait.*references a missing asset/),
          ]),
        );
        const after = await call(connected.client, 'get_project', { sessionId });
        expect(after.revision).toBe(before.revision);
        expect(after.project).toEqual(before.project);
      }
    } finally {
      await connected.close();
    }
  });
});
