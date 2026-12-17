import { expect, it } from 'vitest';
import {
  createLayerOfKind,
  createProject,
  effectProperty,
  getEffectStack,
} from '@ograf-editor/scene-model';
import { AuthoringSession } from './session';

it('owns effect instances in atomic undoable edits without touching other property tracks', () => {
  const session = new AuthoringSession(createProject());
  const first = session.apply({
    expectedRevision: 0,
    operations: [{ type: 'add_layer', kind: 'rectangle', name: 'Tile' }],
  });
  const layer = first.project.compositions[0]!.layers[0]!;
  const added = session.apply({
    expectedRevision: 1,
    operations: [
      {
        type: 'add_effect',
        layerId: layer.id,
        effectType: 'glow',
        patch: { name: 'Bloom', params: { radius: 10 } },
      },
    ],
  });
  const fx = added.project.compositions[0]!.layers[0]!.effects.stack!.at(-1)!;
  expect(added.summary.generatedIds).toContainEqual(
    expect.objectContaining({ kind: 'effect', id: fx.id }),
  );
  const before = structuredClone(added.project.compositions[0]!.layers[0]!.animationTracks);
  const changed = session.apply({
    expectedRevision: 2,
    operations: [
      {
        type: 'update_effect',
        layerId: layer.id,
        effectId: fx.id,
        patch: { params: { radius: 20 } },
      },
      {
        type: 'reorder_effects',
        layerId: layer.id,
        effectIds: [fx.id, 'base-shadow', 'base-blur'],
      },
    ],
  });
  expect(changed.validation.valid).toBe(true);
  const tracks = changed.project.compositions[0]!.layers[0]!.animationTracks;
  expect(tracks.x).toEqual(before.x);
  expect(tracks.opacity).toEqual(before.opacity);
  expect(
    tracks[effectProperty(fx, 'radius') as `effects.${string}.${string}`]!.every(
      (k) => k.value === 20,
    ),
  ).toBe(true);
  expect(session.undo(3).project).toEqual(added.project);
});

it('authors a post-process shader effect with editable source and incoming iChannel0', () => {
  const session = new AuthoringSession(createProject());
  const created = session.apply({
    expectedRevision: 0,
    operations: [{ type: 'add_layer', kind: 'text', name: 'Headline' }],
  });
  const layer = created.project.compositions[0]!.layers[0]!;
  const added = session.apply({
    expectedRevision: 1,
    operations: [
      {
        type: 'add_effect',
        layerId: layer.id,
        effectType: 'shader',
        patch: { blendMode: 'normal' },
      },
    ],
  });
  const effect = added.project.compositions[0]!.layers[0]!.effects.stack!.at(-1)!;
  expect(effect.shader?.fragmentSource).toContain('texture(iChannel0');
  const revised = session.apply({
    expectedRevision: 2,
    operations: [
      {
        type: 'update_effect',
        layerId: layer.id,
        effectId: effect.id,
        patch: {
          shader: {
            ...effect.shader!,
            fragmentSource:
              'void mainImage(out vec4 c, in vec2 p) { vec4 s = texture(iChannel0, p / iResolution.xy); c = vec4(1.0 - s.rgb, s.a); }',
          },
        },
      },
    ],
  });
  expect(revised.validation.valid).toBe(true);
  expect(
    revised.project.compositions[0]!.layers[0]!.effects.stack!.at(-1)!.shader?.fragmentSource,
  ).toContain('1.0 - s.rgb');
});

it('rejects a reorder that repeats an effect id without committing', () => {
  const session = new AuthoringSession(createProject());
  session.apply({
    expectedRevision: 0,
    operations: [{ type: 'add_layer', kind: 'rectangle', name: 'A' }],
  });
  const layers = session.snapshot().project.compositions[0]!.layers;
  const [a] = layers;
  const grouped = session.apply({
    expectedRevision: session.revision,
    operations: [
      { type: 'add_effect', layerId: a!.id, effectType: 'glow', patch: { name: 'One' } },
    ],
  });
  const stack = grouped.project.compositions[0]!.layers.find((layer) => layer.id === a!.id)!.effects
    .stack!;
  const ids = stack.map((effect) => effect.id);
  const before = session.snapshot();

  for (const effectIds of [
    [...ids, ids[0]!],
    [ids[0]!, ids[0]!],
  ]) {
    expect(() =>
      session.apply({
        expectedRevision: before.revision,
        operations: [{ type: 'reorder_effects', layerId: a!.id, effectIds }],
      }),
    ).toThrow(/each supplied effect ID exactly once/);
    expect(session.revision).toBe(before.revision);
    expect(session.snapshot().project).toEqual(before.project);
  }

  const reordered = session.apply({
    expectedRevision: before.revision,
    operations: [{ type: 'reorder_effects', layerId: a!.id, effectIds: [...ids].reverse() }],
  });
  expect(
    reordered.project.compositions[0]!.layers.find(
      (layer) => layer.id === a!.id,
    )!.effects.stack!.map((effect) => effect.id),
  ).toEqual([...ids].reverse());
});

it('edits legacy blur on a layer that has an enabled box-shadow', () => {
  const session = new AuthoringSession(createProject());
  const created = session.apply({
    expectedRevision: 0,
    operations: [{ type: 'add_layer', kind: 'rectangle', name: 'Card' }],
  });
  const layer = created.project.compositions[0]!.layers[0]!;
  session.apply({
    expectedRevision: 1,
    operations: [
      {
        type: 'add_effect',
        layerId: layer.id,
        effectType: 'box-shadow',
        patch: { enabled: true },
      },
    ],
  });
  const result = session.apply({
    expectedRevision: 2,
    operations: [{ type: 'update_effects', layerId: layer.id, patch: { blur: 4 } }],
  });
  const stack = result.project.compositions[0]!.layers[0]!.effects.stack!;
  expect(stack[0]!.type).toBe('box-shadow');
  expect(stack.find((e) => e.legacy === 'blur')).toBeDefined();
  expect(result.validation.valid).toBe(true);
});

it('accepts a reorder only when it is an exact permutation of the layer stack', () => {
  const session = new AuthoringSession(createProject());
  session.apply({
    expectedRevision: 0,
    operations: [{ type: 'add_layer', kind: 'rectangle', name: 'A' }],
  });
  const layerId = session.snapshot().project.compositions[0]!.layers[0]!.id;
  const added = session.apply({
    expectedRevision: session.revision,
    operations: [{ type: 'add_effect', layerId, effectType: 'glow' }],
  });
  const ids = getEffectStack(added.project.compositions[0]!.layers[0]!.effects).map((e) => e.id);
  const before = session.snapshot();
  const [a, b, c] = ids as [string, string, string];

  for (const effectIds of [[a, b, c, a], [a, a, a], [a, b], [a], [c, a, 'missing'], []]) {
    expect(() =>
      session.apply({
        expectedRevision: before.revision,
        operations: [{ type: 'reorder_effects', layerId, effectIds }],
      }),
    ).toThrow(/effect ID|not present/);
    expect(session.revision).toBe(before.revision);
    expect(session.snapshot().project).toEqual(before.project);
  }
  const reordered = session.apply({
    expectedRevision: before.revision,
    operations: [{ type: 'reorder_effects', layerId, effectIds: [c, a, b] }],
  });
  expect(
    getEffectStack(reordered.project.compositions[0]!.layers[0]!.effects).map((e) => e.id),
  ).toEqual([c, a, b]);
});

it('rejects a one-effect reorder that repeats the effect', () => {
  const session = new AuthoringSession(createProject());
  session.apply({
    expectedRevision: 0,
    operations: [{ type: 'add_layer', kind: 'rectangle', name: 'A' }],
  });
  const layerId = session.snapshot().project.compositions[0]!.layers[0]!.id;
  session.apply({
    expectedRevision: 1,
    operations: [
      { type: 'update_effect', layerId, effectId: 'base-blur', patch: { enabled: false } },
      { type: 'remove_effect', layerId, effectId: 'base-shadow' },
      { type: 'remove_effect', layerId, effectId: 'base-blur' },
    ],
  });
  const only = session.apply({
    expectedRevision: 2,
    operations: [{ type: 'add_effect', layerId, effectType: 'glow' }],
  });
  const stack = getEffectStack(only.project.compositions[0]!.layers[0]!.effects);
  expect(stack).toHaveLength(1);
  const x = stack[0]!.id;
  expect(() =>
    session.apply({
      expectedRevision: 3,
      operations: [{ type: 'reorder_effects', layerId, effectIds: [x, x] }],
    }),
  ).toThrow(/effect ID/);
  expect(session.revision).toBe(3);
});

it('requires a group reorder to list every shared effect once and keeps member-only effects', () => {
  const project = createProject();
  const composition = project.compositions[0]!;
  const first = createLayerOfKind('rectangle');
  const second = createLayerOfKind('text');
  first.groupId = second.groupId = 'pair';
  composition.layers.push(first, second);
  const session = new AuthoringSession(project, 'group-reorder');
  const shared = session.apply({
    expectedRevision: 0,
    operations: [{ type: 'add_effect', groupId: 'pair', effectType: 'glow' }],
  });
  const glow = shared.summary.generatedIds.find((entry) => entry.kind === 'effect')!.id;
  const own = session.apply({
    expectedRevision: 1,
    operations: [{ type: 'add_effect', layerId: first.id, effectType: 'contrast' }],
  });
  const ownId = own.summary.generatedIds.find((entry) => entry.kind === 'effect')!.id;
  const before = session.snapshot();
  for (const effectIds of [
    [glow, glow, 'base-blur', 'base-shadow'],
    [glow, 'base-blur'],
    [glow],
    ['base-blur', 'base-shadow', glow, ownId],
  ]) {
    expect(() =>
      session.apply({
        expectedRevision: before.revision,
        operations: [{ type: 'reorder_effects', groupId: 'pair', effectIds }],
      }),
    ).toThrow(/effect ID|every member layer/);
    expect(session.revision).toBe(before.revision);
    expect(session.snapshot().project).toEqual(before.project);
  }
  const reordered = session.apply({
    expectedRevision: before.revision,
    operations: [
      { type: 'reorder_effects', groupId: 'pair', effectIds: [glow, 'base-shadow', 'base-blur'] },
    ],
  });
  const [one, two] = reordered.project.compositions[0]!.layers;
  expect(getEffectStack(one!.effects).map((e) => e.id)).toEqual([
    glow,
    'base-shadow',
    'base-blur',
    ownId,
  ]);
  expect(getEffectStack(two!.effects).map((e) => e.id)).toEqual([glow, 'base-shadow', 'base-blur']);
});
