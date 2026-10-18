import { describe, expect, it } from 'vitest';
import {
  type TransitionLogicDefinition,
  transitionLogicAdmissionError,
} from '@ograf-editor/scene-model';
import { createTransitionLogicSession, reduceTransitionLogic } from '@ograf-editor/scene-model';
import { coordinatedCertificationCases } from './coordinatedCertification';

function fixture(): TransitionLogicDefinition {
  return {
    version: 4,
    id: 'news',
    name: 'News',
    slots: [
      {
        id: 'headline',
        name: 'Headline',
        order: 0,
        admission: { blockWhileActiveSlotIds: ['breaking'] },
      },
      {
        id: 'subline',
        name: 'Second line',
        order: 1,
        parentSlotId: 'headline',
        admission: { requireOnSlotIds: ['headline'], blockWhileActiveSlotIds: ['breaking'] },
      },
      {
        id: 'header',
        name: 'Header',
        order: 2,
        parentSlotId: 'subline',
        admission: { requireOnSlotIds: ['subline'], blockWhileActiveSlotIds: ['breaking'] },
      },
      { id: 'breaking', name: 'Breaking', order: 3 },
    ],
    states: ['breaking', 'headline', 'subline', 'header'].map((id) => ({
      id,
      name: id,
      slotId: id,
      templateId: id,
    })),
    transitions: [
      {
        id: 'wipe',
        name: 'Wipe',
        durationFrames: 10,
        outgoingFrames: 10,
        incomingStartFrame: 0,
        incomingFrames: 10,
        sharedFrames: 10,
        easing: 'linear',
      },
    ],
    routes: [],
    defaultTransitionId: 'wipe',
    sharedInstances: [],
    initialSharedValues: [],
  };
}

describe('coordinated certification Take prerequisites', () => {
  it('isolates cases and explicitly settles prerequisites before each dependent Take', () => {
    const definition = fixture();
    const cases = coordinatedCertificationCases(definition);
    expect(
      cases.find((entry) => entry.state.id === 'header')?.prerequisites.map((s) => s.id),
    ).toEqual(['headline', 'subline']);
    for (const { state, prerequisites } of cases) {
      let session = createTransitionLogicSession(definition);
      for (const next of [...prerequisites, state]) {
        expect(transitionLogicAdmissionError(definition, session, next.slotId, next.id)).toBeNull();
        const requestId = `certify-${next.id}`;
        session = reduceTransitionLogic(definition, session, {
          type: 'request',
          frame: session.frame,
          slotId: next.slotId,
          stateId: next.id,
          requestId,
        }).session;
        session = reduceTransitionLogic(definition, session, {
          type: 'ready',
          frame: session.frame,
          slotId: next.slotId,
          requestId,
        }).session;
        session = reduceTransitionLogic(definition, session, {
          type: 'advance',
          frame: session.frame + 10,
        }).session;
      }
    }
  });

  it('keeps direct invalid Take rejection meaningful rather than disabling admission for certification', () => {
    const definition = fixture();
    expect(
      transitionLogicAdmissionError(
        definition,
        createTransitionLogicSession(definition),
        'header',
        'header',
      ),
    ).toMatch(/must be On/);
  });

  it('reports missing or contradictory prerequisites instead of silently skipping a template', () => {
    const definition = fixture();
    definition.states = definition.states.filter((state) => state.id !== 'headline');
    expect(() => coordinatedCertificationCases(definition)).toThrow(
      /required lane headline has no state/,
    );
    const conflicting = fixture();
    conflicting.slots[2]!.admission!.blockWhileActiveSlotIds = ['subline'];
    expect(() => coordinatedCertificationCases(conflicting)).toThrow(
      /required lane subline must also be Off/,
    );
  });
});
