import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFieldDefinition, createProject } from '@ograf-editor/scene-model';
import { getExportProfile } from '@ograf-editor/codegen';
import type { ExportArtifacts } from './ografCompatibility';

const mocks = vi.hoisted(() => ({
  createPackage: vi.fn(),
  createCoordinatedPackage: vi.fn(),
  saveBlob: vi.fn(),
}));

vi.mock('./exportPackage', () => ({
  createCertifiedProjectPackage: mocks.createPackage,
}));

vi.mock('./coordinatedExport', () => ({
  createCertifiedCoordinatedPackage: mocks.createCoordinatedPackage,
}));

vi.mock('./certifiedArtifactSave', () => ({
  chooseCertifiedArtifactWriter: vi.fn(
    async (name: string) => (blob: Blob) =>
      mocks.saveBlob(blob, name, [
        { description: 'Coordinated OGraf package', accept: { 'application/zip': ['.ograf.zip'] } },
      ]),
  ),
}));

// These tests cover the export transaction; history capture is not involved in exporting.
vi.mock('./historyStore', () => ({
  resetHistory: vi.fn(),
  runDiscreteHistoryStep: (change: () => void) => change(),
}));

vi.mock('./fileIO', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./fileIO')>();
  return { ...actual, saveBlobToFile: mocks.saveBlob };
});

import { addProjectSetTemplate, createProjectSet } from './projectSet';
import { exportProjectSetAsZip, retryCertifiedCoordinatedSave } from './projectSetExport';
import { createDefaultTransitionLogic } from './transitionLogicEditing';
import { useTransitionLogicDraftStore } from './transitionLogicDraftStore';
import { useProjectSetStore } from './projectSetStore';
import { useProjectStore } from './projectStore';

function coordinatedFixture() {
  const set = createProjectSet('Evening News', createProject({ name: 'Correspondent' }));
  set.transitionLogic = createDefaultTransitionLogic(set);
  return set;
}

describe('template-set batch export', () => {
  beforeEach(() => {
    mocks.createPackage.mockReset();
    mocks.createCoordinatedPackage.mockReset();
    mocks.saveBlob.mockReset();
    useTransitionLogicDraftStore.setState({ drafts: {} });
    useProjectSetStore.getState().clearProjectSet();
    mocks.saveBlob.mockResolvedValue('downloaded');
    mocks.createPackage.mockImplementation(async (project, composition) => ({
      artifacts: { transitionDescriptor: { templates: [] } } as unknown as ExportArtifacts,
      compatibility: { valid: true, errors: [], checks: [] },
      blob: new Blob([JSON.stringify({ project: project.name, composition: composition.name })]),
    }));
    mocks.createCoordinatedPackage.mockImplementation(async (set) => ({
      artifacts: {
        transitionDescriptor: { templates: set.templates },
      } as unknown as ExportArtifacts,
      compatibility: { valid: true, errors: [], checks: [] },
      blob: new Blob(['coordinated package']),
    }));
  });

  it('exports one standalone package per resolved template and includes an index', async () => {
    const first = createProject({ name: 'News' });
    const second = createProject({ name: 'Sports' });
    const firstComposition = first.compositions[0]!;
    const secondComposition = second.compositions[0]!;
    const firstField = createFieldDefinition('text', {
      id: 'news-headline',
      key: 'headline',
      label: 'Headline',
      defaultValue: 'Local news',
    });
    const secondField = createFieldDefinition('text', {
      id: 'sports-title',
      key: 'title',
      label: 'Title',
      defaultValue: 'Local sports',
    });
    firstComposition.dataFields.push(firstField);
    secondComposition.dataFields.push(secondField);

    let set = createProjectSet('Evening', first);
    const newsId = set.templates[0]!.id;
    set = addProjectSetTemplate(set, second);
    const sportsId = set.templates[1]!.id;
    set.controls.push({
      field: { ...firstField, id: 'shared-headline' },
      value: 'Shared headline',
      bindings: [
        {
          templateId: newsId,
          compositionId: firstComposition.id,
          fieldId: firstField.id,
          inherit: true,
        },
        {
          templateId: sportsId,
          compositionId: secondComposition.id,
          fieldId: secondField.id,
          inherit: true,
        },
      ],
    });

    const result = await exportProjectSetAsZip(set);
    expect(result.mode).toBe('independent');
    expect(result.saveResult).toBe('downloaded');
    expect(result.templates).toHaveLength(2);
    expect(mocks.createPackage).toHaveBeenCalledTimes(2);
    expect(mocks.createPackage.mock.calls[0]![0].compositions[0]!.dataFields[0]!.defaultValue).toBe(
      'Shared headline',
    );
    expect(mocks.createPackage.mock.calls[1]![0].compositions[0]!.dataFields[0]!.defaultValue).toBe(
      'Shared headline',
    );

    const blob = mocks.saveBlob.mock.calls[0]![0] as Blob;
    const outer = await JSZip.loadAsync(await blob.arrayBuffer());
    const index = JSON.parse(await outer.file('set-export.json')!.async('string')) as {
      templates: Array<{ name: string; packagePath: string }>;
    };
    expect(index.templates.map((item) => item.name)).toEqual(['News', 'Sports']);
    for (const template of index.templates) expect(outer.file(template.packagePath)).not.toBeNull();
  });

  it('does not save a partial bundle when one template fails certification', async () => {
    const set = createProjectSet('Evening', createProject({ name: 'News' }));
    mocks.createPackage.mockRejectedValueOnce(new Error('Compatibility failed'));

    await expect(exportProjectSetAsZip(set)).rejects.toThrow(
      'Template "News" could not be certified',
    );
    expect(mocks.saveBlob).not.toHaveBeenCalled();
  });

  it('routes applied Transition Logic to one coordinated package and forwards the profile', async () => {
    const set = coordinatedFixture();
    const profile = getExportProfile('non-realtime');
    const result = await exportProjectSetAsZip(set, profile);

    expect(mocks.createPackage).not.toHaveBeenCalled();
    expect(mocks.createCoordinatedPackage).toHaveBeenCalledExactlyOnceWith(set, profile);
    expect(mocks.createCoordinatedPackage.mock.calls[0]![0]).not.toBe(set);
    expect(result).toMatchObject({
      mode: 'coordinated',
      fileName: 'Evening-News-non-realtime.ograf.zip',
      saveResult: 'downloaded',
      certifications: [],
      compatibility: { valid: true },
      templates: [{ id: set.templates[0]!.id, packagePath: 'Evening-News-non-realtime.ograf.zip' }],
    });
    expect(mocks.saveBlob).toHaveBeenCalledWith(expect.any(Blob), result.fileName, [
      { description: 'Coordinated OGraf package', accept: { 'application/zip': ['.ograf.zip'] } },
    ]);
  });

  it.each(['enable', 'modify', 'remove'] as const)(
    'blocks an unapplied %s draft before packaging or saving',
    async (change) => {
      const set = coordinatedFixture();
      const applied = change === 'enable' ? undefined : set.transitionLogic;
      if (change === 'enable') delete set.transitionLogic;
      const drafts = useTransitionLogicDraftStore.getState();
      drafts.sync(set.id, applied);
      if (change === 'remove') drafts.replace(set.id, null);
      else if (change === 'enable') drafts.replace(set.id, createDefaultTransitionLogic(set));
      else
        drafts.edit(set.id, (definition) => {
          definition.name = 'Unapplied';
        });

      await expect(exportProjectSetAsZip(set)).rejects.toThrow('unapplied edits');
      expect(mocks.createPackage).not.toHaveBeenCalled();
      expect(mocks.createCoordinatedPackage).not.toHaveBeenCalled();
      expect(mocks.saveBlob).not.toHaveBeenCalled();
      drafts.reset(set.id, set.transitionLogic);
      await expect(exportProjectSetAsZip(set)).resolves.toMatchObject({
        mode: change === 'enable' ? 'independent' : 'coordinated',
      });
    },
  );

  it('does not block another set when an unrelated set has a dirty draft', async () => {
    const unrelated = coordinatedFixture();
    const drafts = useTransitionLogicDraftStore.getState();
    drafts.sync(unrelated.id, unrelated.transitionLogic);
    drafts.replace(unrelated.id, null);
    await expect(exportProjectSetAsZip(coordinatedFixture())).resolves.toMatchObject({
      mode: 'coordinated',
    });
  });

  it('captures unsaved active-template edits once without changing the source or editor session', async () => {
    const set = coordinatedFixture();
    const template = set.templates[0]!;
    const edited = structuredClone(template.project);
    edited.name = 'Correspondent edited';
    edited.compositions[0]!.name = 'Unsaved artwork';
    useProjectSetStore.setState({ projectSet: set, activeTemplateId: template.id });
    useProjectStore.setState({ project: edited });
    const before = structuredClone(set);
    let release!: () => void;
    mocks.createCoordinatedPackage.mockImplementationOnce(async () => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      return {
        artifacts: { transitionDescriptor: { templates: set.templates } },
        blob: new Blob(['package']),
        compatibility: { valid: true, errors: [], checks: [] },
      };
    });
    const pending = exportProjectSetAsZip(set);
    await Promise.resolve();
    const captured = mocks.createCoordinatedPackage.mock.calls[0]![0] as typeof set;
    expect(captured.templates[0]!.project.compositions[0]!.name).toBe('Unsaved artwork');
    expect(captured.templates[0]!.project).not.toBe(edited);
    const next = structuredClone(edited);
    next.compositions[0]!.name = 'Newer artwork';
    useProjectStore.setState({ project: next });
    release();
    await pending;

    expect(captured.templates[0]!.project.compositions[0]!.name).toBe('Unsaved artwork');
    expect(set).toEqual(before);
    expect(useProjectSetStore.getState().projectSet).toBe(set);
    expect(useProjectSetStore.getState().activeTemplateId).toBe(template.id);
    expect(useProjectStore.getState().project).toBe(next);
  });

  it('ignores the current editor project when exporting an unrelated set', async () => {
    const active = coordinatedFixture();
    const other = coordinatedFixture();
    useProjectSetStore.setState({ projectSet: active, activeTemplateId: active.templates[0]!.id });
    useProjectStore.setState({
      project: { ...active.templates[0]!.project, name: 'Unrelated edits' },
    });
    await exportProjectSetAsZip(other);
    expect(mocks.createCoordinatedPackage.mock.calls[0]![0]).toEqual(other);
  });

  it('blocks concurrent exports and releases the lock after certification fails', async () => {
    let fail!: (reason: Error) => void;
    mocks.createCoordinatedPackage.mockImplementationOnce(
      () =>
        new Promise((_, reject) => {
          fail = reject;
        }),
    );
    const set = coordinatedFixture();
    const pending = exportProjectSetAsZip(set);
    await Promise.resolve();
    await expect(exportProjectSetAsZip(set)).rejects.toThrow('already in progress');
    fail(new Error('Certification failed'));
    await expect(pending).rejects.toThrow('Certification failed');
    expect(mocks.saveBlob).not.toHaveBeenCalled();
    await expect(exportProjectSetAsZip(set)).resolves.toMatchObject({ mode: 'coordinated' });
  });

  it('reports picker cancellation and permits another export', async () => {
    const set = coordinatedFixture();
    mocks.saveBlob.mockResolvedValueOnce('cancelled');
    await expect(exportProjectSetAsZip(set)).resolves.toMatchObject({ saveResult: 'cancelled' });
    await expect(exportProjectSetAsZip(set)).resolves.toMatchObject({ saveResult: 'downloaded' });
  });

  it('retries the same certified blob after a write failure without compiling newer artwork', async () => {
    const set = coordinatedFixture();
    mocks.saveBlob.mockRejectedValueOnce(new Error('write-failed: disk unavailable'));
    await expect(exportProjectSetAsZip(set)).rejects.toThrow('write-failed');
    const blob = mocks.saveBlob.mock.calls[0]![0];
    set.name = 'Newer source';
    await expect(retryCertifiedCoordinatedSave()).resolves.toMatchObject({
      fileName: 'Evening-News.ograf.zip',
    });
    expect(mocks.createCoordinatedPackage).toHaveBeenCalledOnce();
    expect(mocks.saveBlob.mock.calls[1]![0]).toBe(blob);
  });

  it('rejects an empty set before any compiler or file writer is called', async () => {
    const set = coordinatedFixture();
    set.templates = [];
    await expect(exportProjectSetAsZip(set)).rejects.toThrow('Insert a template');
    expect(mocks.createPackage).not.toHaveBeenCalled();
    expect(mocks.createCoordinatedPackage).not.toHaveBeenCalled();
    expect(mocks.saveBlob).not.toHaveBeenCalled();
  });
});
