import { describe, expect, it } from 'vitest';
import { validateProject } from './validateProject';
import type { Project } from '@ograf-editor/scene-model';

/**
 * A validator must report, never throw.
 *
 * The bench caught this the expensive way: a contestant hand-wrote an .ogs whose composition had no
 * `patterns` key, called validateProject, and got `TypeError: composition.patterns is not iterable`.
 * An authoring agent cannot act on a crash -- it has no way to learn which field is wrong -- so the
 * grader's signal and the contestant's feedback were both lost in the same throw. The fix is not to
 * accept malformed documents: it is to say what is wrong.
 */

const minimalComposition = () => ({
  id: 'comp-1',
  name: 'Test',
  width: 1920,
  height: 1080,
  frameRate: 50,
  duration: 250,
  patterns: [] as unknown[],
  layers: [] as unknown[],
  components: [] as unknown[],
  keyframes: [] as unknown[],
  dataFields: [] as unknown[],
  customActions: [] as unknown[],
  assets: [] as unknown[],
  mediaCues: [] as unknown[],
  transitions: [] as unknown[],
  runtimeCollections: [] as unknown[],
});

const projectWith = (composition: unknown) =>
  ({
    id: 'project-1',
    name: 'Test',
    documentVersion: 21,
    mainCompositionId: 'comp-1',
    supportsRealTime: true,
    supportsNonRealTime: true,
    shaders: [],
    compositions: [composition],
  }) as unknown as Project;

describe('validateProject on a malformed document', () => {
  it('names the missing collection instead of throwing on it', () => {
    const composition = minimalComposition();
    delete (composition as { patterns?: unknown }).patterns;

    // The whole point: this call is the one that used to throw.
    const result = validateProject(projectWith(composition));

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /patterns/.test(e) && /must be an array/.test(e))).toBe(true);
    // The diagnostic has to say what arrived, not only what was expected.
    expect(result.errors.some((e) => /undefined \(missing\)/.test(e))).toBe(true);
  });

  it('names every malformed collection, not just the first', () => {
    const composition = minimalComposition();
    delete (composition as { patterns?: unknown }).patterns;
    delete (composition as { layers?: unknown }).layers;

    const result = validateProject(projectWith(composition));

    expect(result.errors.some((e) => /"patterns"/.test(e))).toBe(true);
    expect(result.errors.some((e) => /"layers"/.test(e))).toBe(true);
  });

  it('reports a non-array collection rather than iterating it', () => {
    const composition = { ...minimalComposition(), patterns: {} };

    const result = validateProject(projectWith(composition));

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /"patterns"/.test(e) && /received object/.test(e))).toBe(true);
  });

  it('does not crash when the whole compositions list is malformed', () => {
    const project = projectWith(minimalComposition());
    (project as { compositions: unknown }).compositions = null;

    const result = validateProject(project as Project);

    expect(result.valid).toBe(false);
    expect(result.errors.some((e) => /compositions/.test(e) && /must be an array/.test(e))).toBe(
      true,
    );
  });

  it('still accepts a well-formed composition', () => {
    // Guards must not reject what used to pass: this is the regression that matters most.
    const result = validateProject(projectWith(minimalComposition()));

    expect(result.errors.filter((e) => /must be an array/.test(e))).toEqual([]);
  });
});
