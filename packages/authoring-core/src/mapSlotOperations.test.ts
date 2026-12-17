import { describe, expect, it } from 'vitest';
import {
  createProject,
  MAP_SLOT_STARTERS,
  mapSlotFieldErrors,
  readMapSlotBlock,
} from '@ograf-editor/scene-model';
import { applyAuthoringOperations } from './operations';

describe('map slot operations', () => {
  it.each(MAP_SLOT_STARTERS.map((starter) => starter.id))(
    'adds starter %s, follows moved layers and removes it without a trace',
    (starter) => {
      const source = createProject();
      const added = applyAuthoringOperations(source, [{ type: 'add_map_slot', starter }]);
      const composition = added.project.compositions[0]!;
      const block = readMapSlotBlock(composition)!;
      expect(block.slots).toHaveLength(1);
      expect(mapSlotFieldErrors(composition, block)).toEqual([]);
      expect(added.project.supportsNonRealTime).toBe(false);
      const slotId = added.summary.generatedIds.find((entry) => entry.kind === 'map-slot')!.id;
      expect(slotId).toBe(block.slots[0]!.id);

      const updated = applyAuthoringOperations(added.project, [
        { type: 'update_map_slot', slotId },
      ]);
      expect(readMapSlotBlock(updated.project.compositions[0]!)).toEqual(block);

      const removed = applyAuthoringOperations(updated.project, [
        { type: 'remove_map_slot', slotId },
      ]);
      const after = removed.project.compositions[0]!;
      const before = source.compositions[0]!;
      expect(after.dataFields).toEqual(before.dataFields);
      expect(after.layers).toEqual(before.layers);
      expect(after.functions ?? []).toEqual(before.functions ?? []);
    },
  );

  it('lets options override a starter and refuses an unknown one', () => {
    const { project } = applyAuthoringOperations(createProject(), [
      { type: 'add_map_slot', starter: 'incident-fs', rings: 2, looks: ['weather-map/natural'] },
    ]);
    const slot = readMapSlotBlock(project.compositions[0]!)!.slots[0]!;
    expect(slot.rings?.pool).toBe(2);
    expect(slot.looks).toEqual(['weather-map/natural']);
    expect(() =>
      applyAuthoringOperations(createProject(), [{ type: 'add_map_slot', starter: 'nope' }]),
    ).toThrow(/incident-fs/);
    expect(() => applyAuthoringOperations(createProject(), [{ type: 'add_map_slot' }])).toThrow(
      /box/,
    );
  });
});
