import { expect, it } from 'vitest';
import { compileDescriptor } from '@ograf-editor/codegen';
import { createAsset, createProject } from '@ograf-editor/scene-model';
import { compilePreviewDescriptor } from './previewDescriptor';

it('resolves browser font URLs without changing native export references or registration metadata', () => {
  const composition = createProject().compositions[0]!;
  const font = createAsset({
    kind: 'font',
    name: 'Fixture',
    mimeType: 'font/ttf',
    dataUri: 'data:font/ttf;base64,AA==',
    fontFamily: 'Fixture',
    fontWeight: '700',
    fontStyle: 'italic',
  });
  composition.assets.push(font);
  const native = compileDescriptor(composition);
  expect(native.fonts![0]!.source).toBe(`asset:${font.id}`);
  expect(compilePreviewDescriptor(composition)).toEqual({
    ...native,
    fonts: [{ ...native.fonts![0]!, source: font.dataUri }],
  });
  expect(compileDescriptor(composition)).toEqual(native);
});

it('keeps an empty font set valid', () => {
  expect(compilePreviewDescriptor(createProject().compositions[0]!).fonts).toEqual([]);
});
