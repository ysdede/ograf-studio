import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { call, connection, kitDirectory } from './kit';
import {
  computeKeyframeFrames,
  getLayerPropertyValueAtFrame,
  getEffectStack,
} from '../../packages/scene-model/src/index';

const scenarioPath = path.join(kitDirectory, 'templates/timeline-motion-scenario.template.json');
const sourceExamplePath = path.join(kitDirectory, 'examples/multi-step-loop.design.json');

async function readScenario() {
  return JSON.parse(await fs.readFile(scenarioPath, 'utf8')) as {
    mode: 'dry-run' | 'apply';
    operations: Array<Record<string, any>>;
  };
}

async function setup() {
  const conn = await connection();
  const sessionId = `timeline-motion-${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const created = await call(conn.client, 'create_project', {
    sessionId,
    name: 'Timeline Motion Test',
  });
  let revision = created.revision;
  const composition = created.project.compositions[0];
  const authoringExample = JSON.parse(await fs.readFile(sourceExamplePath, 'utf8'));
  let result = await call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision: revision,
    operations: [
      { type: 'set_composition', compositionId: composition.id, ...authoringExample.canvas },
      { type: 'add_layer', compositionId: composition.id, kind: 'rectangle', name: 'Headline' },
    ],
    mode: 'apply',
  });
  revision = result.revision;
  if (authoringExample.lifecycle.steps.length > 1) {
    result = await call(conn.client, 'apply_operations', {
      sessionId,
      expectedRevision: revision,
      operations: authoringExample.lifecycle.steps
        .slice(1)
        .map((name: string) => ({ type: 'add_lifecycle_step', name })),
      mode: 'apply',
    });
  }
  result = await apply(
    conn,
    sessionId,
    result.revision,
    result.project.compositions[0].transitions.map((transition: any, index: number) => ({
      type: 'set_transition',
      transitionId: transition.id,
      ...authoringExample.lifecycle.transitions[index],
    })),
  );
  return { conn, sessionId, revision: result.revision, project: result.project };
}

async function apply(
  conn: any,
  sessionId: string,
  revision: number,
  operations: unknown[],
  mode = 'apply',
) {
  return call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision: revision,
    operations,
    mode,
  });
}

describe('Timeline and Motion raw native contract', () => {
  it('exercises the supplied raw scenario through MCP schemas and native atomic apply', async () => {
    const scenario = await readScenario();
    const state = await setup();
    try {
      const composition = state.project.compositions[0];
      const layer = composition.layers.find((item: any) => item.name === 'Headline');
      const step = composition.keyframes.find((item: any) => item.role === 'step');
      const transitions = composition.transitions;
      const resolved: Array<Record<string, any>> = scenario.operations.map((operation) => ({
        ...operation,
        compositionId: composition.id,
        ...(operation.layerId ? { layerId: layer.id } : {}),
        ...(operation.transitionId ? { transitionId: transitions[transitions.length - 1].id } : {}),
        ...(operation.activation?.type === 'step'
          ? { activation: { ...operation.activation, stepKeyframeId: step.id } }
          : {}),
      }));
      const actualFrames = computeKeyframeFrames(composition).map((item: any) => item.frame);
      resolved.find((operation) => operation.type === 'set_property_track')!.keys[1].frame =
        actualFrames[1];
      const motionOperation = resolved.find((operation) => operation.type === 'set_layer_motion')!;
      expect(motionOperation.spec.durationFrames).toBeLessThanOrEqual(actualFrames[1]);
      const transitionOperation = resolved.find(
        (operation) => operation.type === 'set_transition',
      )!;
      transitionOperation.durationFrames = composition.transitions.at(-1)!.durationFrames;
      const dryRun = await apply(
        state.conn,
        state.sessionId,
        state.revision,
        resolved,
        scenario.mode,
      );
      expect(dryRun.revision).toBe(state.revision);
      const applied = await apply(state.conn, state.sessionId, state.revision, resolved, 'apply');
      const authored = applied.project.compositions[0].layers.find(
        (item: any) => item.id === layer.id,
      );
      expect(authored.motion?.in).toMatchObject({ style: 'slide', durationFrames: 12 });
      expect(authored.loop?.tracks.opacity).toHaveLength(3);
      expect(applied.revision).toBe(state.revision + 1);
    } finally {
      await state.conn.close();
    }
  });

  it('samples exact cumulative lifecycle frames and native property interpolation', async () => {
    const state = await setup();
    try {
      const composition = state.project.compositions[0];
      const layer = composition.layers[0];
      const transitions = composition.transitions;
      const result = await apply(state.conn, state.sessionId, state.revision, [
        { type: 'set_transition', transitionId: transitions[0].id, durationFrames: 10 },
        { type: 'set_transition', transitionId: transitions[1].id, durationFrames: 15 },
        {
          type: 'set_property_track',
          layerId: layer.id,
          property: 'x',
          replace: true,
          keys: [
            { frame: 0, value: 100, easing: 'linear' },
            { frame: 10, value: 300, easing: 'linear' },
          ],
        },
      ]);
      const updated = result.project.compositions[0];
      expect(computeKeyframeFrames(updated).map((item: any) => item.frame)).toEqual([
        0, 10, 25, 43,
      ]);
      expect(getLayerPropertyValueAtFrame(updated.layers[0], 'x', 5)).toBe(200);
      expect(updated.frameRate).toBe(60);
      expect(12 / updated.frameRate).toBeCloseTo(0.2);
    } finally {
      await state.conn.close();
    }
  });

  it('reports ruler movement while preserving absolute keys until an explicit retime is applied', async () => {
    const state = await setup();
    try {
      const composition = state.project.compositions[0];
      const layer = composition.layers[0];
      const movedTransition = composition.transitions[0];
      const oldStepFrame = computeKeyframeFrames(composition)[1]!.frame;
      const seeded = await apply(state.conn, state.sessionId, state.revision, [
        {
          type: 'set_property_track',
          layerId: layer.id,
          property: 'x',
          keys: [
            { frame: 0, value: 0, easing: 'linear' },
            { frame: oldStepFrame, value: 280, easing: 'linear' },
          ],
        },
      ]);
      const retimed = await apply(state.conn, state.sessionId, seeded.revision, [
        { type: 'set_transition', transitionId: movedTransition.id, durationFrames: 40 },
      ]);
      const updated = retimed.project.compositions[0];
      expect(computeKeyframeFrames(updated).map((item: any) => item.frame)[1]).toBe(40);
      expect(updated.layers[0].animationTracks.x.map((key: any) => key.frame)).toEqual([
        0,
        oldStepFrame,
      ]);
      expect(
        retimed.summary.warnings.some((warning: string) =>
          warning.includes(`key remains at moved lifecycle frame ${oldStepFrame}`),
        ),
      ).toBe(true);
      const explicitlyMoved = await apply(state.conn, state.sessionId, retimed.revision, [
        {
          type: 'set_property_track',
          layerId: layer.id,
          property: 'x',
          replace: true,
          keys: [
            { frame: 0, value: 0, easing: 'linear' },
            { frame: 40, value: 280, easing: 'linear' },
          ],
        },
      ]);
      expect(
        explicitlyMoved.project.compositions[0].layers[0].animationTracks.x.map(
          (key: any) => key.frame,
        ),
      ).toEqual([0, 40]);
    } finally {
      await state.conn.close();
    }
  });

  it('replaces only selected-side Animate In keys and preserves the opposite-side keys', async () => {
    const state = await setup();
    try {
      const composition = state.project.compositions[0];
      const layer = composition.layers[0];
      const frames = computeKeyframeFrames(composition).map((item: any) => item.frame);
      const inEnd = frames[1]!;
      const outStart = frames.at(-2)!;
      const seeded = await apply(state.conn, state.sessionId, state.revision, [
        {
          type: 'set_property_track',
          layerId: layer.id,
          property: 'x',
          replace: true,
          keys: [
            { frame: 0, value: 20, easing: 'linear' },
            { frame: Math.floor(inEnd / 2), value: 40, easing: 'linear' },
            { frame: inEnd, value: 100, easing: 'linear' },
            { frame: outStart, value: 130, easing: 'linear' },
            { frame: outStart + 6, value: 150, easing: 'linear' },
            {
              frame: computeKeyframeFrames(composition).at(-1)!.frame,
              value: 170,
              easing: 'linear',
            },
          ],
        },
      ]);
      const beforeOut = seeded.project.compositions[0].layers[0].animationTracks.x
        .filter((key: any) => key.frame > outStart)
        .map((key: any) => ({ frame: key.frame, value: key.value }));
      const replaced = await apply(state.conn, state.sessionId, seeded.revision, [
        {
          type: 'set_layer_motion',
          layerId: layer.id,
          side: 'in',
          spec: { style: 'fade', durationFrames: Math.min(12, inEnd), easing: 'cubic-out' },
        },
      ]);
      const keys = replaced.project.compositions[0].layers[0].animationTracks.x;
      expect(keys.some((key: any) => key.frame === Math.floor(inEnd / 2) && key.value === 40)).toBe(
        false,
      );
      expect(keys.some((key: any) => key.frame === 0 && key.value === 20)).toBe(false);
      expect(
        keys
          .filter((key: any) => key.frame > outStart)
          .map((key: any) => ({ frame: key.frame, value: key.value })),
      ).toEqual(beforeOut);
      expect(keys.some((key: any) => key.frame === inEnd && key.value === 100)).toBe(true);
    } finally {
      await state.conn.close();
    }
  });

  it('rejects a preset whose duration exceeds the actual native Start-to-Step window atomically', async () => {
    const state = await setup();
    try {
      const composition = state.project.compositions[0];
      const layer = composition.layers[0];
      const inWindow = computeKeyframeFrames(composition)[1]!.frame;
      await expect(
        apply(state.conn, state.sessionId, state.revision, [
          { type: 'set_property_key', layerId: layer.id, property: 'x', frame: 0, value: 400 },
          {
            type: 'set_layer_motion',
            layerId: layer.id,
            side: 'in',
            spec: { style: 'slide', direction: 'left', distance: 80, durationFrames: inWindow + 1 },
          },
        ]),
      ).rejects.toThrow(new RegExp(`exceeds ${inWindow} frames`));
      const after = await call(state.conn.client, 'get_project', { sessionId: state.sessionId });
      expect(after.revision).toBe(state.revision);
      expect(after.project.compositions[0].layers).toHaveLength(1);
      expect(after.project).toEqual(state.project);
    } finally {
      await state.conn.close();
    }
  });

  it('rejects invalid local loop activation/keys and loop shortening without committing partial batches', async () => {
    const state = await setup();
    try {
      const layer = state.project.compositions[0].layers[0];
      await expect(
        apply(state.conn, state.sessionId, state.revision, [
          {
            type: 'set_layer_loop',
            layerId: layer.id,
            activation: { type: 'step', stepKeyframeId: 'missing-step' },
            durationFrames: 12,
          },
          {
            type: 'set_loop_property_track',
            layerId: layer.id,
            property: 'opacity',
            keys: [
              { frame: 0, value: 1 },
              { frame: 13, value: 0 },
            ],
          },
        ]),
      ).rejects.toThrow();
      let current = await call(state.conn.client, 'get_project', { sessionId: state.sessionId });
      expect(current.revision).toBe(state.revision);
      expect(current.project.compositions[0].layers[0].loop).toBeNull();

      const seeded = await apply(state.conn, state.sessionId, state.revision, [
        { type: 'set_layer_loop', layerId: layer.id, durationFrames: 24 },
        {
          type: 'set_loop_property_track',
          layerId: layer.id,
          property: 'opacity',
          keys: [
            { frame: 0, value: 1 },
            { frame: 24, value: 0.8 },
          ],
        },
      ]);
      await expect(
        apply(state.conn, state.sessionId, seeded.revision, [
          { type: 'set_layer_loop', layerId: layer.id, durationFrames: 12 },
        ]),
      ).rejects.toThrow(/strand existing loop keys/);
      current = await call(state.conn.client, 'get_project', { sessionId: state.sessionId });
      expect(current.revision).toBe(seeded.revision);
      expect(current.project.compositions[0].layers[0].loop.durationFrames).toBe(24);
    } finally {
      await state.conn.close();
    }
  });

  it('requires Focus blur and verifies scene-model cubic Bezier sampling', async () => {
    const state = await setup();
    try {
      const layer = state.project.compositions[0].layers[0];
      const blur = getEffectStack(layer.effects).find((effect: any) => effect.legacy === 'blur')!;
      const withFocus = await apply(state.conn, state.sessionId, state.revision, [
        {
          type: 'set_layer_motion',
          layerId: layer.id,
          side: 'in',
          spec: { style: 'focus', durationFrames: 6 },
        },
      ]);
      const focused = withFocus.project.compositions[0].layers[0];
      expect(getLayerPropertyValueAtFrame(focused, 'blur', 28)).toBe(0);
      expect(getLayerPropertyValueAtFrame(focused, 'blur', 22)).toBeGreaterThan(0);
      const withoutBlur = await apply(state.conn, state.sessionId, withFocus.revision, [
        { type: 'remove_effect', layerId: layer.id, effectId: blur.id },
      ]);
      await expect(
        apply(state.conn, state.sessionId, withoutBlur.revision, [
          {
            type: 'set_layer_motion',
            layerId: layer.id,
            side: 'in',
            spec: { style: 'focus', durationFrames: 6 },
          },
        ]),
      ).rejects.toThrow(/built-in blur/);
      const seeded = await apply(state.conn, state.sessionId, withoutBlur.revision, [
        {
          type: 'set_property_track',
          layerId: layer.id,
          property: 'x',
          keys: [
            { frame: 0, value: 0, easing: 'linear' },
            { frame: 12, value: 100, easing: 'linear', curve: { x1: 0.42, y1: 0, x2: 1, y2: 1 } },
          ],
        },
      ]);
      expect(
        getLayerPropertyValueAtFrame(seeded.project.compositions[0].layers[0], 'x', 6),
      ).toBeLessThan(50);
    } finally {
      await state.conn.close();
    }
  });
});
