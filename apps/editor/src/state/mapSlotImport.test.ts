import JSZip from 'jszip';
import { describe, expect, it } from 'vitest';
import {
  createProject,
  fieldShownToOperator,
  mapSlotFieldErrors,
  mapSlotGeometrySpecOf,
  materializeMapSlot,
  readMapSlotBlock,
} from '@ograf-editor/scene-model';
import { buildExportArtifactsWithRuntime } from '@ograf-editor/codegen';
import { importOgrafData } from './importOgraf';
import { addPackageFiles } from './exportPackage';

async function exportAndImport(project: ReturnType<typeof createProject>) {
  const composition = project.compositions[0]!;
  const artifacts = buildExportArtifactsWithRuntime(
    project,
    composition,
    'class GraphicElement {}',
  );
  expect(artifacts.errors).toEqual([]);
  const zip = new JSZip();
  addPackageFiles(zip, artifacts);
  const imported = await importOgrafData(
    'map.ograf.zip',
    await zip.generateAsync({ type: 'uint8array' }),
  );
  return { artifacts, imported };
}

describe('map slot through export and Import OGraf', () => {
  it('keeps hidden fill fields, the block and the geometry Function', async () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    materializeMapSlot(composition, {
      box: [96, 626, 640, 400],
      pictures: { wide: true },
      pins: 2,
      labels: 4,
      rings: 1,
      callout: { size: [362, 101] },
    });
    // As the store does: a Function makes the template real-time only.
    project.supportsNonRealTime = false;
    const first = await exportAndImport(project);
    expect(first.imported.mode).toBe('compiled-descriptor');
    const again = first.imported.project.compositions[0]!;
    const byKey = new Map(again.dataFields.map((field) => [field.key, field]));
    expect(byKey.get('mapUrl')?.operatorHidden).toBe(true);
    expect(byKey.get('mapSlot')?.operatorHidden).toBe(true);
    expect(byKey.get('place')?.operatorHidden).toBeUndefined();
    expect(again.dataFields.filter(fieldShownToOperator).map((field) => field.key)).toEqual(
      composition.dataFields.filter(fieldShownToOperator).map((field) => field.key),
    );

    expect(readMapSlotBlock(again)).toEqual(readMapSlotBlock(composition));
    const geometry = (again.functions ?? []).find((fn) => mapSlotGeometrySpecOf(fn));
    expect(geometry && mapSlotGeometrySpecOf(geometry)).toEqual(
      mapSlotGeometrySpecOf(composition.functions![0]!),
    );
    expect(mapSlotFieldErrors(again, readMapSlotBlock(again)!)).toEqual([]);

    const second = await exportAndImport(first.imported.project);
    expect(second.artifacts.manifest).toEqual(first.artifacts.manifest);
  });
});
