import type { TransitionLogicDefinition, TransitionLogicState } from '@ograf-editor/scene-model';

/** Each case starts Off and establishes only explicit required lanes before the target Take. */
export function coordinatedCertificationCases(definition: TransitionLogicDefinition) {
  const slots = new Map(definition.slots.map((slot) => [slot.id, slot]));
  return definition.states.map((target) => {
    const visiting = new Set<string>();
    const selected = new Map<string, TransitionLogicState>();
    const prerequisites: TransitionLogicState[] = [];
    const take = (state: TransitionLogicState) => {
      if (selected.has(state.slotId)) return;
      if (visiting.has(state.slotId)) throw new Error(`Cyclic Take admission for ${state.name}.`);
      visiting.add(state.slotId);
      const slot = slots.get(state.slotId);
      for (const requiredId of slot?.admission?.requireOnSlotIds ?? []) {
        const required = definition.states.find((candidate) => candidate.slotId === requiredId);
        if (!required)
          throw new Error(
            `Cannot certify ${state.name}: required lane ${requiredId} has no state.`,
          );
        take(required);
      }
      const blocked = slot?.admission?.blockWhileActiveSlotIds?.find((id) => selected.has(id));
      if (blocked)
        throw new Error(
          `Cannot certify ${state.name}: its required lane ${blocked} must also be Off.`,
        );
      const removed = state.takeOutSlotIds?.find((id) => selected.has(id));
      if (removed)
        throw new Error(`Cannot certify ${state.name}: it takes required lane ${removed} Out.`);
      selected.set(state.slotId, state);
      visiting.delete(state.slotId);
      if (state.id !== target.id) prerequisites.push(state);
    };
    take(target);
    return { state: target, prerequisites };
  });
}
