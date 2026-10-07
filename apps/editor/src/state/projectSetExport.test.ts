import JSZip from 'jszip';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFieldDefinition, createProject } from '@ograf-editor/scene-model';
import type { ExportArtifacts } from './ografCompatibility';

const mocks = vi.hoisted(() => ({
  createPackage: vi.fn(),
  saveBlob: vi.fn(),
}));

vi.mock('./exportPackage', () => ({
  createCertifiedProjectPackage: mocks.createPackage,
}));

vi.mock('./fileIO', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./fileIO')>();
  return { ...actual, saveBlobToFile: mocks.saveBlob };
});

import { addProjectSetTemplate, createProjectSet } from './projectSet';
import { exportProjectSetAsZip } from './projectSetExport';

describe('template-set batch export', () => {
  beforeEach(() => {
    mocks.createPackage.mockReset();
    mocks.saveBlob.mockReset();
    mocks.saveBlob.mockResolvedValue('downloaded');
    mocks.createPackage.mockImplementation(async (project, composition) => ({
      artifacts: {} as ExportArtifacts,
      compatibility: { valid: true, errors: [], checks: [] },
      blob: new Blob([JSON.stringify({ project: project.name, composition: composition.name })]),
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
});
