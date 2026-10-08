import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { describe, expect, it } from 'vitest';
import { call, connection, repo, kitDirectory } from './kit';

const artifactRoot = kitDirectory;
const sceneModel = await import('../../packages/scene-model/src/index');
const { inspectLottieAnimationData } = await import('../../packages/scene-model/src/lottie');
const assets = await import('../../packages/scene-model/src/assets');
const { validateProject } = await import('../../packages/validation/src/index');
const { createAsset, createMediaCue, createProject, mediaCueEffectiveDurationFrames } = sceneModel;
const { assetReference, dataUriByteSize, resolveAssetValue } = assets;

describe('assets and media native contract', () => {
  it('validates the raw native scenario through the native operation schema', async () => {
    const fields = JSON.parse(
      fs.readFileSync(
        path.join(artifactRoot, 'templates/assets-media-fields.template.json'),
        'utf8',
      ),
    );
    const scenario = JSON.parse(
      fs.readFileSync(
        path.join(artifactRoot, 'templates/assets-media-scenario.template.json'),
        'utf8',
      ),
    );
    const { client, close } = await connection();
    try {
      const profile = await call(client, 'apply_operations', {
        sessionId: 'editor',
        expectedRevision: 0,
        mode: 'apply',
        operations: [
          { type: 'set_project_metadata', supportsRealTime: true, supportsNonRealTime: false },
        ],
      });
      const seededAsset = await call(client, 'apply_operations', {
        sessionId: 'editor',
        expectedRevision: profile.revision,
        mode: 'apply',
        operations: [
          {
            type: 'add_asset',
            name: 'Template diagnostic resource',
            mimeType: 'audio/wav',
            data: fs
              .readFileSync(path.join(repo, 'fixtures/mcp-import/diagnostic-tone.wav'))
              .toString('base64'),
          },
        ],
      });
      const current = await call(client, 'get_project', { sessionId: 'editor' });
      const comp = current.project.compositions[0];
      const target = await call(client, 'apply_operations', {
        sessionId: 'editor',
        expectedRevision: seededAsset.revision,
        mode: 'apply',
        operations: [
          { type: 'add_layer', compositionId: comp.id, kind: 'rectangle', name: 'Template target' },
        ],
      });
      const keyframeId = target.project.compositions[0].keyframes.find(
        (entry: { role: string }) => entry.role === 'step',
      ).id;
      const resolvedOperation = structuredClone(scenario.applyOperations[0]);
      resolvedOperation.compositionId = comp.id;
      resolvedOperation.cue.sources[0].src = `asset:${seededAsset.summary.generatedIds.find((entry: { kind: string }) => entry.kind === 'asset').id}`;
      resolvedOperation.cue.activeSourceId = resolvedOperation.cue.sources[0].id;
      resolvedOperation.cue.trigger.keyframeId = keyframeId;
      resolvedOperation.cue.visual.targetLayerId = null;
      const rawOperation = resolvedOperation;
      const dryRun = await client.callTool({
        name: 'ograf_apply_operations',
        arguments: {
          sessionId: 'editor',
          expectedRevision: target.revision,
          mode: 'dry-run',
          operations: [rawOperation],
        },
      });
      expect(dryRun.isError ?? false).toBe(false);
      expect(fields.status).toBe('human-input-required');
      expect(fields.mediaCue.speed).toContain('0.1 to 16');
      expect(rawOperation.type).toBe('add_media_cue');
      expect(rawOperation.cue.sources[0].src).toMatch(/^asset:/);
    } finally {
      await close();
    }
  });

  it('inventories the actual MCP import MIME extension map', () => {
    const file = path.join(repo, 'packages/agent-tools/src/toolRecords.ts');
    const source = ts.createSourceFile(
      file,
      fs.readFileSync(file, 'utf8'),
      ts.ScriptTarget.Latest,
      true,
    );
    let entries: Array<[string, string]> = [];
    for (const statement of source.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const declaration of statement.declarationList.declarations) {
        if (declaration.name.getText(source) !== 'IMPORT_MIME_BY_EXTENSION') continue;
        if (!declaration.initializer || !ts.isObjectLiteralExpression(declaration.initializer))
          throw new Error('MIME map shape changed');
        entries = declaration.initializer.properties.map((property) => {
          if (
            !ts.isPropertyAssignment(property) ||
            !ts.isStringLiteral(property.name) ||
            !ts.isStringLiteral(property.initializer)
          )
            throw new Error('Unsupported MIME map entry');
          return [property.name.text, property.initializer.text];
        });
      }
    }
    expect(entries.length).toBeGreaterThan(0);
    expect(entries).toEqual(
      expect.arrayContaining([
        ['.png', 'image/png'],
        ['.svg', 'image/svg+xml'],
        ['.mp4', 'video/mp4'],
        ['.mp3', 'audio/mpeg'],
        ['.woff2', 'font/woff2'],
        ['.txt', 'text/plain'],
      ]),
    );
  });

  it('resolves the diagnostic WAV clip asset and derives trimmed cue duration', () => {
    const diagnosticBytes = fs.readFileSync(
      path.join(repo, 'fixtures/mcp-import/diagnostic-tone.wav'),
    );
    const asset = createAsset({
      id: 'diagnostic-audio',
      kind: 'audio',
      mimeType: 'audio/wav',
      dataUri: `data:audio/wav;base64,${diagnosticBytes.toString('base64')}`,
      byteSize: diagnosticBytes.byteLength,
      durationMs: 200,
    });
    const cue = createMediaCue({
      sources: [
        {
          id: 'clip',
          name: 'Diagnostic tone',
          kind: 'clip',
          mediaType: 'audio',
          src: assetReference(asset.id),
        },
      ],
      activeSourceId: 'clip',
      trimStartMs: 20,
      trimEndMs: 180,
      speed: 2,
    });
    const project = createProject({ supportsNonRealTime: false });
    const composition = project.compositions[0]!;
    composition.frameRate = 25;
    composition.assets.push(asset);
    composition.mediaCues.push(cue);
    const resolvedDataUri = resolveAssetValue(
      cue.sources[0]!.kind === 'clip' ? cue.sources[0]!.src : '',
      composition.assets,
    );
    expect(Buffer.from(resolvedDataUri.split(',')[1]!, 'base64')).toEqual(diagnosticBytes);
    expect(dataUriByteSize(resolvedDataUri)).toBe(diagnosticBytes.byteLength);
    expect(mediaCueEffectiveDurationFrames(cue, composition)).toBe(2);
    expect(validateProject(project).errors).toEqual([]);
    // The generated tone exercises resource and metadata contracts; no renderer playback is asserted.
  });

  it('rejects non-realtime declarations when a composition contains an audio Media Cue', () => {
    const project = createProject({ supportsNonRealTime: false });
    const composition = project.compositions[0]!;
    composition.assets.push(
      createAsset({
        id: 'tone',
        kind: 'audio',
        mimeType: 'audio/wav',
        dataUri: 'data:audio/wav;base64,AA==',
      }),
    );
    composition.mediaCues.push(
      createMediaCue({
        sources: [
          {
            id: 'clip',
            name: 'Diagnostic tone',
            kind: 'clip',
            mediaType: 'audio',
            src: 'asset:tone',
          },
        ],
        activeSourceId: 'clip',
      }),
    );
    expect(validateProject(project).errors).toEqual([]);
    project.supportsNonRealTime = true;
    expect(validateProject(project).errors.join(' ')).toContain('uses Media Cues');
  });

  it('imports actual WAV bytes through MCP and authors explicit cue timing, updates, atomic rollback and profile rejection', async () => {
    const scenario = JSON.parse(
      fs.readFileSync(
        path.join(artifactRoot, 'templates/assets-media-scenario.template.json'),
        'utf8',
      ),
    );
    const { client, close } = await connection();
    try {
      const sessionId = 'assets-media-native-contract';
      const project = await call(client, 'create_project', { sessionId });
      const composition = project.project.compositions[0];
      const fixturePath = path.join(repo, 'fixtures/mcp-import/diagnostic-tone.wav');
      const fixtureBytes = fs.readFileSync(fixturePath);
      const assetImport = await call(client, 'import_asset', {
        sessionId,
        expectedRevision: project.revision,
        path: path.join(repo, 'fixtures/mcp-import/diagnostic-tone.wav'),
      });
      const profile = await call(client, 'apply_operations', {
        sessionId,
        expectedRevision: assetImport.revision,
        mode: 'apply',
        operations: [
          { type: 'set_project_metadata', supportsRealTime: true, supportsNonRealTime: false },
        ],
      });
      const setup = await call(client, 'apply_operations', {
        sessionId,
        expectedRevision: profile.revision,
        mode: 'apply',
        operations: [
          { type: 'set_composition', compositionId: composition.id, frameRate: 25 },
          {
            type: 'add_custom_action',
            compositionId: composition.id,
            actionId: 'media.take',
            name: 'Take Media',
            description: 'Trigger diagnostic media',
          },
        ],
      });
      const current = await call(client, 'get_project', { sessionId });
      const activeComposition = current.project.compositions[0];
      const keyframeId = activeComposition.keyframes.find(
        (keyframe: { role: string }) => keyframe.role === 'step',
      ).id;
      const rawCue = scenario.applyOperations[0].cue;
      const cue = {
        ...rawCue,
        name: 'Diagnostic tone cue',
        durationFrames: 5,
        sources: [
          {
            id: 'diagnostic-tone',
            name: 'Diagnostic tone',
            kind: 'clip',
            mediaType: 'audio',
            src: `asset:${assetImport.assets[0].id}`,
          },
        ],
        activeSourceId: 'diagnostic-tone',
        trigger: { type: 'lifecycle', keyframeId },
        visual: { ...rawCue.visual, targetLayerId: null },
      };
      const added = await call(client, 'apply_operations', {
        sessionId,
        expectedRevision: setup.revision,
        mode: 'apply',
        operations: [{ ...scenario.applyOperations[0], compositionId: composition.id, cue }],
      });
      const cueId = added.summary.generatedIds.find(
        (entry: { kind: string }) => entry.kind === 'media-cue',
      ).id;
      expect(added.project).toMatchObject({ supportsRealTime: true, supportsNonRealTime: false });
      const importedAsset = added.project.compositions[0].assets.find(
        (asset: { id: string }) => asset.id === assetImport.assets[0].id,
      );
      expect(importedAsset).toMatchObject({
        mimeType: 'audio/wav',
        kind: 'audio',
        byteSize: fixtureBytes.byteLength,
      });
      expect(Buffer.from(importedAsset.dataUri.split(',')[1]!, 'base64')).toEqual(fixtureBytes);
      // MCP import embeds bytes but does not decode duration metadata (unlike the editor importer).
      expect(importedAsset.durationMs).toBeUndefined();
      const importedBytes = Buffer.from(importedAsset.dataUri.split(',')[1]!, 'base64');
      expect(importedBytes.subarray(0, 4).toString()).toBe('RIFF');
      expect(importedBytes.subarray(8, 12).toString()).toBe('WAVE');
      expect(importedBytes.readUInt16LE(20)).toBe(1); // PCM
      expect(importedBytes.readUInt32LE(40) / importedBytes.readUInt32LE(28)).toBe(0.2);
      const nativeComposition = added.project.compositions[0];
      const nativeCue = nativeComposition.mediaCues[0];
      expect(mediaCueEffectiveDurationFrames(nativeCue, nativeComposition)).toBe(5);
      expect(
        mediaCueEffectiveDurationFrames({ ...nativeCue, durationFrames: null }, nativeComposition),
      ).toBe(12);
      expect(added.project.compositions[0].mediaCues[0]).toMatchObject({
        id: cueId,
        name: 'Diagnostic tone cue',
        sources: [
          {
            id: 'diagnostic-tone',
            name: 'Diagnostic tone',
            kind: 'clip',
            mediaType: 'audio',
            src: `asset:${assetImport.assets[0].id}`,
          },
        ],
        activeSourceId: 'diagnostic-tone',
        trigger: { type: 'lifecycle', keyframeId },
        trimStartMs: 0,
        trimEndMs: null,
        durationFrames: 5,
        loop: false,
        speed: 1,
        volume: 1,
        muted: false,
        retrigger: 'restart',
        transition: {
          type: 'cut',
          durationFrames: 0,
          audio: 'follow-picture',
          onFailure: 'keep-current',
        },
        visual: { targetLayerId: null, fit: 'cover', positionX: 0.5, positionY: 0.5 },
      });

      const beforeInvalid = await call(client, 'get_project', { sessionId });
      const invalid = await client.callTool({
        name: 'ograf_apply_operations',
        arguments: {
          sessionId,
          expectedRevision: added.revision,
          mode: 'apply',
          operations: [
            {
              type: 'update_media_cue',
              compositionId: composition.id,
              cueId,
              patch: { volume: 0.4 },
            },
            { type: 'remove_media_cue', compositionId: composition.id, cueId: 'missing-cue' },
          ],
        },
      });
      expect(invalid.isError).toBe(true);
      expect(String((invalid.content as Array<{ text?: string }>)[0]?.text)).toMatch(
        /Media cue not found/,
      );
      const afterInvalid = await call(client, 'get_project', { sessionId });
      expect(afterInvalid.revision).toBe(beforeInvalid.revision);
      expect(afterInvalid.project.compositions[0].mediaCues[0].volume).toBe(
        beforeInvalid.project.compositions[0].mediaCues[0].volume,
      );

      const updated = await call(client, 'apply_operations', {
        sessionId,
        expectedRevision: added.revision,
        mode: 'apply',
        operations: [
          {
            type: 'update_media_cue',
            compositionId: composition.id,
            cueId,
            patch: {
              trigger: { type: 'customAction', actionId: 'media.take' },
              trimStartMs: 20,
              trimEndMs: 180,
              durationFrames: 5,
              loop: true,
              speed: 16,
              volume: 0,
              muted: true,
              retrigger: 'resume',
              transition: {
                type: 'crossfade',
                durationFrames: 4,
                audio: 'crossfade',
                onFailure: 'fallback',
              },
            },
          },
        ],
      });
      expect(updated.project.compositions[0].mediaCues[0]).toMatchObject({
        trimStartMs: 20,
        trimEndMs: 180,
        durationFrames: 5,
        loop: true,
        speed: 16,
        volume: 0,
        muted: true,
        retrigger: 'resume',
        trigger: { type: 'customAction', actionId: 'media.take' },
        transition: {
          type: 'crossfade',
          durationFrames: 4,
          audio: 'crossfade',
          onFailure: 'fallback',
        },
      });
      const removed = await call(client, 'apply_operations', {
        sessionId,
        expectedRevision: updated.revision,
        mode: 'apply',
        operations: [{ type: 'remove_media_cue', compositionId: composition.id, cueId }],
      });
      expect(removed.project.compositions[0].mediaCues).toEqual([]);

      const badBounds = await client.callTool({
        name: 'ograf_apply_operations',
        arguments: {
          sessionId,
          expectedRevision: removed.revision,
          mode: 'dry-run',
          operations: [
            { type: 'add_media_cue', compositionId: composition.id, cue: { ...cue, speed: 16.01 } },
          ],
        },
      });
      expect(badBounds.isError).toBe(true);
      expect(String((badBounds.content as Array<{ text?: string }>)[0]?.text)).toMatch(/16/);

      const nonRealtime = await call(client, 'apply_operations', {
        sessionId,
        expectedRevision: removed.revision,
        mode: 'dry-run',
        operations: [
          { type: 'add_media_cue', compositionId: composition.id, cue },
          { type: 'set_project_metadata', supportsRealTime: true, supportsNonRealTime: true },
        ],
      });
      // Schema-valid native edits can return validation errors; transport success is not project acceptance.
      expect(nonRealtime.validation.valid).toBe(false);
      expect(nonRealtime.validation.errors.join(' ')).toMatch(/uses Media Cues/);
      const afterProfile = await call(client, 'get_project', { sessionId });
      expect(afterProfile.revision).toBe(removed.revision);
      expect(afterProfile.project).toEqual(removed.project);
    } finally {
      await close();
    }
  });

  it('validates only the documented self-contained Lottie profile subset', () => {
    const base = { fr: 30, ip: 0, op: 60, w: 320, h: 180, layers: [] };
    expect(inspectLottieAnimationData(base).valid).toBe(true);
    expect(
      inspectLottieAnimationData({
        ...base,
        assets: [{ id: 'ext', p: 'images/frame.png' }],
      }).errors.join(' '),
    ).toMatch(/External Lottie image/);
    expect(
      inspectLottieAnimationData({ ...base, segments: [{ time: 1 }] }).errors.join(' '),
    ).toMatch(/Segmented Lottie/);
    expect(
      inspectLottieAnimationData({
        ...base,
        assets: [{ id: 'matte', layers: [{ tt: 3 }] }],
      }).errors.join(' '),
    ).toMatch(/luma mattes/);
  });
});
