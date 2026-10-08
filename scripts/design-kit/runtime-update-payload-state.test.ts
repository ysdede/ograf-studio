import { describe, expect, it } from 'vitest';
import {
  exportedManifestDefaults,
  findDistinctValidUpdateCase,
  mergeRuntimeUpdateRoots,
} from './runtime-update-payload-state';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';

describe('runtime update expected state', () => {
  it('retains non-default omitted roots and falsy values while leaving the raw patch intact', () => {
    const initial = {
      scoreHome: { value: 68 },
      game: { period: 0, running: false, possession: null },
      theme: null,
    };
    const rawPatch = { scoreHome: { value: 69 } };

    const expectedAfterUpdate = mergeRuntimeUpdateRoots(initial, rawPatch);

    expect(expectedAfterUpdate).toEqual({
      scoreHome: { value: 69 },
      game: { period: 0, running: false, possession: null },
      theme: null,
    });
    expect(rawPatch).toEqual({ scoreHome: { value: 69 } });
    expect(initial.scoreHome.value).toBe(68);
  });

  it('replaces a supplied root as a whole instead of recursively merging nested fields', () => {
    const initial = {
      teams: { home: { code: 'RIV', name: 'Riverton' }, away: { code: 'LAK', name: 'Lakeside' } },
      game: { period: 4 },
    };
    const rawPatch = { teams: { home: { code: 'NTH' } } };

    expect(mergeRuntimeUpdateRoots(initial, rawPatch)).toEqual({
      teams: { home: { code: 'NTH' } },
      game: { period: 4 },
    });
  });

  it('models null and zero root replacement only; schema acceptance is outside this merge helper', () => {
    const initial = { optional: { value: 'present' }, scoreHome: { value: 12 } };
    expect(mergeRuntimeUpdateRoots(initial, { optional: null, scoreHome: { value: 0 } })).toEqual({
      optional: null,
      scoreHome: { value: 0 },
    });
  });

  it('skips semantically equal reordered cases and invalid cases, then selects the first changed valid case without mutation', () => {
    const initial = { scoreHome: { value: 68 }, game: { period: 'Q2', clock: '06:32' } };
    const reorderedEqual = { game: { clock: '06:32', period: 'Q2' }, scoreHome: { value: 68 } };
    const invalidChanged = { scoreHome: { value: 999 }, game: { period: 'Q2', clock: '06:32' } };
    const changedValid = { scoreHome: { value: 69 }, game: { period: 'Q2', clock: '06:32' } };
    const cases = [
      { name: 'invalid first', expectedSchema: 'invalid', payload: invalidChanged },
      { name: 'same values, reordered keys', expectedSchema: 'valid', payload: reorderedEqual },
      { name: 'changed score', expectedSchema: 'valid', payload: changedValid },
    ];
    const before = structuredClone(cases);
    const initialBefore = structuredClone(initial);

    const selected = findDistinctValidUpdateCase(cases, initial);

    expect(selected).toBe(cases[2]);
    expect(cases).toEqual(before);
    expect(initial).toEqual(initialBefore);
  });

  it('skips optional-root omissions that produce no merged update change', () => {
    const initial = { score: 68, logo: 'images/home.svg' };
    const cases = [
      { name: 'omitted logo', expectedSchema: 'valid', payload: { score: 68 } },
      { name: 'changed score', expectedSchema: 'valid', payload: { score: 69 } },
    ];
    expect(findDistinctValidUpdateCase(cases, initial)).toBe(cases[1]);
  });

  it('resolves bound text from the merged post-update state, not the raw partial packet', () => {
    const initial = { scoreHome: { value: 68 }, game: { period: 'Q2' } };
    const rawPatch = { scoreHome: { value: 69 } };
    const expectedAfterUpdate = mergeRuntimeUpdateRoots(initial, rawPatch);
    const periodLayer = {
      id: 'period-label',
      element: { type: 'text', content: 'Q1', runs: [] },
      bindings: [{ dataKey: 'game', targetProperty: 'content', sourcePath: ['period'] }],
    } as any;

    const expected = resolveBoundElement(periodLayer, expectedAfterUpdate);
    const incorrectRawPacketExpectation = resolveBoundElement(periodLayer, rawPatch);

    expect(expected).toMatchObject({ type: 'text', content: 'Q2' });
    expect(incorrectRawPacketExpectation).toMatchObject({ type: 'text', content: 'Q1' });
  });
});

describe('exported manifest defaults', () => {
  it('uses public packaged image paths and preserves falsy, null, nested and absent defaults', () => {
    const schema = {
      properties: {
        logo: { default: 'images/home.svg' },
        score: { default: 0 },
        enabled: { default: false },
        empty: { default: '' },
        nullable: { default: null },
        team: { default: { name: 'RIV' } },
        absent: { type: 'string' },
      },
    };
    const actual = exportedManifestDefaults(schema);
    expect(actual).toEqual({
      logo: 'images/home.svg',
      score: 0,
      enabled: false,
      empty: '',
      nullable: null,
      team: { name: 'RIV' },
    });
    (actual.team as any).name = 'changed';
    expect(schema.properties.team.default.name).toBe('RIV');
  });
  it('allows an absent schema only for a verified no-data composition', () => {
    expect(exportedManifestDefaults(undefined, 0)).toEqual({});
    expect(() => exportedManifestDefaults(undefined, 1)).toThrow(/missing/);
    expect(() => exportedManifestDefaults(undefined)).toThrow(/missing/);
    expect(() => exportedManifestDefaults(null, 0)).toThrow(/missing/);
    expect(() => exportedManifestDefaults({ properties: [] }, 0)).toThrow(/missing/);
  });

  it('rejects missing public schemas instead of falling back to authoring defaults', () => {
    expect(() => exportedManifestDefaults(undefined)).toThrow(/missing/);
    expect(() => exportedManifestDefaults({ properties: [] })).toThrow(/missing/);
  });
});
