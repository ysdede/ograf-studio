import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  createProject,
  readMapSlotBlock,
  type Layer,
  type LayerTransform,
  type MapSlotOptions,
} from '@ograf-editor/scene-model';
import { getActiveComposition, useProjectStore } from './projectStore';
import { useSelectionStore } from './selectionStore';
import { useTimelineStore } from './timelineStore';

vi.useFakeTimers();
vi.stubGlobal('window', { clearTimeout });

const history = await import('./historyStore');

const options: MapSlotOptions = {
  box: [96, 626, 640, 400],
  overscan: 1.1,
  pins: 2,
  labels: 2,
  rings: 1,
  callout: { size: [362, 101] },
};

/** Same effect as a designer moving or resizing a layer on the canvas. */
function poseLayer(layer: Layer, patch: Partial<LayerTransform>): void {
  for (const keyframe of layer.keyframes) Object.assign(keyframe.transform, patch);
  for (const [property, value] of Object.entries(patch) as Array<[keyof LayerTransform, number]>) {
    for (const keyframe of layer.animationTracks[property] ?? []) keyframe.value = value;
  }
}

beforeEach(() => {
  useProjectStore.getState().loadProject(createProject());
  useSelectionStore.getState().select(null);
  useTimelineStore.getState().setAutoKeyframe(false);
  history.resetHistory();
});
afterEach(() => {
  history.resetHistory();
});
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('map slot store actions', () => {
  it('removes a slot as one history entry and undo restores it exactly', () => {
    const store = useProjectStore.getState();
    const made = store.addMapSlot(options);
    history.resetHistory();
    const before = structuredClone(useProjectStore.getState().project);

    history.runDiscreteHistoryStep(
      () => useProjectStore.getState().removeMapSlot(made.slotId),
      'Remove map slot',
    );

    const after = useProjectStore.getState().project;
    const composition = after.compositions[0]!;
    expect(readMapSlotBlock(composition)).toBeNull();
    for (const layerId of Object.values(made.layers))
      expect(composition.layers.some((layer) => layer.id === layerId)).toBe(false);
    for (const fieldId of Object.values(made.fields))
      expect(composition.dataFields.some((field) => field.id === fieldId)).toBe(false);
    expect(composition.functions).toBeUndefined();
    expect(composition.layout.timelineFolders.map((folder) => folder.id)).not.toContain(
      made.timelineGroupId,
    );
    expect(history.getHistorySnapshot().past.map((item) => item.label)).toEqual([
      'Remove map slot',
    ]);

    history.undo();
    expect(useProjectStore.getState().project).toEqual(before);
    expect(readMapSlotBlock(useProjectStore.getState().project.compositions[0]!)).not.toBeNull();

    history.redo();
    expect(useProjectStore.getState().project).toEqual(after);
  });

  it('updates a slot as one history entry and undo restores the previous pose exactly', () => {
    const store = useProjectStore.getState();
    const made = store.addMapSlot(options);
    // The store's produced state is frozen; clone it before simulating canvas edits.
    useProjectStore.setState({ project: structuredClone(useProjectStore.getState().project) });
    const composition = getActiveComposition(
      useProjectStore.getState().project,
      useProjectStore.getState().activeCompositionId,
    );
    const ground = composition.layers.find((layer) => layer.id === made.layers.ground)!;
    const plate = composition.layers.find((layer) => layer.id === made.layers.callout)!;
    poseLayer(ground, { x: 160.2, y: 640.7, width: 700, height: 420 });
    poseLayer(plate, { width: 280, height: 96 });
    history.resetHistory();
    const before = structuredClone(useProjectStore.getState().project);

    history.runDiscreteHistoryStep(
      () => useProjectStore.getState().updateMapSlot(made.slotId),
      'Update map slot',
    );

    const after = useProjectStore.getState().project;
    const updated = readMapSlotBlock(after.compositions[0]!)!.slots[0]!;
    expect(updated.box).toEqual([160, 641, 700, 420]);
    expect(updated.callout!.size).toEqual([280, 96]);
    expect(history.getHistorySnapshot().past.map((item) => item.label)).toEqual([
      'Update map slot',
    ]);

    history.undo();
    expect(useProjectStore.getState().project).toEqual(before);

    history.redo();
    expect(useProjectStore.getState().project).toEqual(after);
  });

  it('only forces real-time playback when the slot adds a geometry Function', () => {
    const store = useProjectStore.getState();
    expect(useProjectStore.getState().project.supportsNonRealTime).toBe(true);

    store.addMapSlot({
      box: [100, 100, 320, 200],
      pins: 0,
      labels: 0,
      rings: 0,
      callout: null,
      credit: false,
    });
    expect(useProjectStore.getState().project.supportsNonRealTime).toBe(true);
    expect(useProjectStore.getState().project.supportsRealTime).toBe(true);

    useProjectStore.getState().addMapSlot({
      box: [500, 100, 320, 200],
      pins: 1,
      labels: 0,
      rings: 0,
      callout: null,
      credit: false,
    });
    expect(useProjectStore.getState().project.supportsNonRealTime).toBe(false);
  });
});
