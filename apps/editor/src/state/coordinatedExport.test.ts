import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getExportProfile } from '@ograf-editor/codegen';
import { createTransitionLogicNewsExample } from '../examples/transitionLogicNews';

const mocks = vi.hoisted(() => ({ certify: vi.fn() }));
vi.mock('./ografCompatibility', () => ({ certifyExportArtifacts: mocks.certify }));

import {
  buildCoordinatedProjectSetArtifacts,
  createCertifiedCoordinatedPackage,
} from './coordinatedExport';

describe('coordinated news package assembly', () => {
  beforeEach(() => {
    mocks.certify.mockReset();
    mocks.certify.mockResolvedValue({ valid: true, errors: [], checks: [] });
  });

  it('compiles the news templates and shared scene without mutating the editable set', () => {
    const set = createTransitionLogicNewsExample(1_760_000_000_000);
    const before = structuredClone(set);
    const artifacts = buildCoordinatedProjectSetArtifacts(set);
    expect(artifacts.errors).toEqual([]);
    expect(artifacts.valid).toBe(true);
    expect(artifacts.transitionDescriptor).toMatchObject({
      width: 1920,
      height: 1080,
      frameRate: 50,
      definition: set.transitionLogic,
    });
    expect(artifacts.transitionDescriptor!.templates.map((template) => template.id)).toEqual(
      set.templates.map((template) => template.id),
    );
    expect(artifacts.transitionDescriptor!.sharedInstances.map((instance) => instance.id)).toEqual(
      set.transitionLogic!.sharedInstances.map((instance) => instance.id),
    );
    expect(artifacts.mainJs).toContain('exportedTransitionDescriptor');
    expect(set).toEqual(before);
  });

  it('packages exactly the manifest, module and resources accepted by certification', async () => {
    const set = createTransitionLogicNewsExample(1_760_000_000_000);
    const packaged = await createCertifiedCoordinatedPackage(set);
    expect(mocks.certify).toHaveBeenCalledExactlyOnceWith(packaged.artifacts);
    const zip = await JSZip.loadAsync(await packaged.blob.arrayBuffer());
    const files = Object.values(zip.files)
      .filter((file) => !file.dir)
      .map((file) => file.name);
    expect(files.sort()).toEqual(
      [
        packaged.artifacts.manifestFileName,
        'main.js',
        ...packaged.artifacts.resources.map((resource) => resource.path),
      ].sort(),
    );
    expect(await zip.file('main.js')!.async('string')).toBe(packaged.artifacts.mainJs);
    expect(
      JSON.parse(await zip.file(packaged.artifacts.manifestFileName)!.async('string')),
    ).toEqual(packaged.artifacts.manifest);
    for (const resource of packaged.artifacts.resources) {
      expect(await zip.file(resource.path)!.async(resource.base64 ? 'base64' : 'string')).toBe(
        resource.data,
      );
    }
    expect(packaged.compatibility.valid).toBe(true);
  });

  it('applies an output profile to the compiled package without rewriting the project identity', () => {
    const set = createTransitionLogicNewsExample(1_760_000_000_000);
    const before = structuredClone(set);
    const artifacts = buildCoordinatedProjectSetArtifacts(set, getExportProfile('non-realtime'));
    expect(artifacts.errors).toEqual([]);
    expect(artifacts.manifest).toMatchObject({
      id: `${set.id}-nrt`,
      supportsRealTime: false,
      supportsNonRealTime: true,
    });
    expect(set).toEqual(before);
  });

  it('rejects failed certification instead of producing a downloadable archive', async () => {
    mocks.certify.mockResolvedValue({
      valid: false,
      errors: ['Offline replay mismatch'],
      checks: [],
    });
    await expect(
      createCertifiedCoordinatedPackage(createTransitionLogicNewsExample()),
    ).rejects.toThrow(
      'Coordinated export blocked by OGraf compatibility gate: Offline replay mismatch',
    );
    expect(mocks.certify).toHaveBeenCalledTimes(1);
  });

  it('rejects unapplied definitions and missing templates before certification', async () => {
    const set = createTransitionLogicNewsExample();
    const withoutDefinition = structuredClone(set);
    delete withoutDefinition.transitionLogic;
    await expect(createCertifiedCoordinatedPackage(withoutDefinition)).rejects.toThrow(
      'Set up and apply playout transitions',
    );
    set.templates = [];
    await expect(createCertifiedCoordinatedPackage(set)).rejects.toThrow('Insert a template');
    expect(mocks.certify).not.toHaveBeenCalled();
  });
});
