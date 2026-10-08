import { describe, expect, it } from 'vitest';
import {
  assetReference,
  createAsset,
  createFieldDefinition,
  createProject,
} from '@ograf-editor/scene-model';
import {
  buildPreviewDataFromTestValues,
  previewDataFormForScope,
  resolvePreviewDataRecord,
  resolvePreviewFormValue,
} from './previewData';

describe('preview data', () => {
  it('falls back when a persisted test value is not a current Select option', () => {
    const field = createFieldDefinition('select', {
      defaultValue: 'latin',
      options: [
        { value: 'latin', label: 'Latin' },
        { value: 'arabic', label: 'Arabic' },
      ],
    });

    expect(resolvePreviewFormValue(field, 'arabic')).toBe('arabic');
    expect(resolvePreviewFormValue(field, 'old-font-stack')).toBe('latin');
  });

  it('uses field defaults while preserving explicit falsey test values', () => {
    const composition = createProject().compositions[0]!;
    const headline = createFieldDefinition('text', { key: 'headline', defaultValue: 'Default' });
    const count = createFieldDefinition('number', { key: 'count', defaultValue: 7 });
    composition.dataFields.push(headline, count);

    expect(buildPreviewDataFromTestValues(composition, { [headline.id]: '' })).toMatchObject({
      headline: '',
      count: 7,
    });
  });

  it('fills cleared nested preview leaves before displaying forms or sending runtime data', () => {
    const composition = createProject().compositions[0]!;
    const field = createFieldDefinition('object', {
      key: 'player',
      defaultValue: { name: 'Authored name', score: 1 },
    });
    composition.dataFields.push(field);
    const partial = { score: 9 };
    expect(resolvePreviewFormValue(field, partial)).toEqual({ name: 'Authored name', score: 9 });
    expect(buildPreviewDataFromTestValues(composition, { [field.id]: partial })).toEqual({
      player: { name: 'Authored name', score: 9 },
    });
  });

  it('resolves local image assets for both test-value and keyed-form payloads', () => {
    const composition = createProject().compositions[0]!;
    const asset = createAsset({
      name: 'Portrait',
      mimeType: 'image/png',
      dataUri: 'data:image/png;base64,cG9ydHJhaXQ=',
    });
    const portrait = createFieldDefinition('image-url', {
      key: 'portrait',
      defaultValue: assetReference(asset.id),
    });
    composition.assets.push(asset);
    composition.dataFields.push(portrait);

    expect(buildPreviewDataFromTestValues(composition, {})).toEqual({
      portrait: asset.dataUri,
    });
    expect(resolvePreviewDataRecord(composition, { portrait: assetReference(asset.id) })).toEqual({
      portrait: asset.dataUri,
    });
  });
});

it('resolves new imported defaults before the old form reset effect runs', () => {
  const old = createProject().compositions[0]!;
  const current = createProject().compositions[0]!;
  const oldMark = createAsset({
    name: 'Old',
    mimeType: 'image/svg+xml',
    dataUri: 'data:image/svg+xml,old',
  });
  const newMark = createAsset({
    name: 'New',
    mimeType: 'image/svg+xml',
    dataUri: 'data:image/svg+xml,new',
  });
  old.assets.push(oldMark);
  current.assets.push(newMark);
  current.dataFields.push(
    createFieldDefinition('image-url', { key: 'logo', defaultValue: assetReference(newMark.id) }),
  );
  const stale = { scope: old.id, values: { logo: assetReference(oldMark.id) } };
  expect(() => resolvePreviewDataRecord(current, stale.values)).toThrow(/unknown asset/);
  expect(resolvePreviewDataRecord(current, previewDataFormForScope(current.id, stale))).toEqual({
    logo: newMark.dataUri,
  });
  expect(stale.values.logo).toBe(assetReference(oldMark.id));
});

it('keeps current-scope edits and falsy values without masking an invalid current asset', () => {
  const values = { label: '', score: 0, active: false, nullable: null };
  expect(previewDataFormForScope('current', { scope: 'current', values })).toBe(values);
  const composition = createProject().compositions[0]!;
  composition.dataFields.push(
    createFieldDefinition('image-url', { key: 'logo', defaultValue: '' }),
  );
  expect(() =>
    resolvePreviewDataRecord(
      composition,
      previewDataFormForScope('current', { scope: 'current', values: { logo: 'asset:missing' } }),
    ),
  ).toThrow(/unknown asset/);
});
