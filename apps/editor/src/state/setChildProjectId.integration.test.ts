import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  applyTemplateSetSettings,
  createProject,
  effectiveTemplateSetSettings,
} from '@ograf-editor/scene-model';
import { applyAuthoringOperations } from '../../../../packages/authoring-core/src/operations';
import { useProjectStore } from './projectStore';
import { useProjectSetStore } from './projectSetStore';
import { addProjectSetTemplate, createProjectSet, resolveProjectSetTemplate } from './projectSet';

vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'Date'] });
vi.stubGlobal('window', {
  clearTimeout: (timer: ReturnType<typeof setTimeout>) => clearTimeout(timer),
});
const history = await import('./historyStore');
const { activateProjectSetTemplate } = await import('./projectSetSession');
afterAll(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('remote edits that change a set child project id', () => {
  beforeEach(() => {
    useProjectSetStore.getState().clearProjectSet();
    useProjectStore.getState().newProject();
    history.resetHistory();
  });

  it('keeps the edit in the active template across a template switch', () => {
    let set = createProjectSet('Package', useProjectStore.getState().project);
    set = addProjectSetTemplate(set, createProject({ name: 'Second' }));
    const firstId = set.templates[0]!.id;
    const secondId = set.templates[1]!.id;
    useProjectSetStore.getState().setProjectSet(set);
    useProjectSetStore.getState().setActiveTemplateId(firstId);
    const initial = useProjectStore.getState().project;
    const update = applyAuthoringOperations(initial, [
      { type: 'set_project_metadata', id: 'renamed-child', name: 'Renamed child' },
      {
        type: 'add_layer',
        kind: 'rectangle',
        name: 'Kept',
        transform: { x: 0, y: 0, width: 10, height: 10 },
      },
    ]);
    history.applyRemoteProjectUpdate(update.project, { source: 'agent', reason: 'Agent batch' });

    expect(useProjectStore.getState().project.id).toBe('renamed-child');
    expect(useProjectSetStore.getState().activeTemplateId).toBe(firstId);

    activateProjectSetTemplate(secondId);
    activateProjectSetTemplate(firstId);

    const child = resolveProjectSetTemplate(useProjectSetStore.getState().projectSet!, firstId);
    expect(child.id).toBe('renamed-child');
    expect(child.name).toBe('Renamed child');
    expect(child.compositions[0]!.layers.map((layer) => layer.name)).toContain('Kept');
    expect(useProjectStore.getState().project.compositions[0]!.layers.map((l) => l.name)).toContain(
      'Kept',
    );
  });

  it('restores the previous child id and edits when the agent undoes a rename', () => {
    let set = createProjectSet('Package', useProjectStore.getState().project);
    set = addProjectSetTemplate(set, createProject({ name: 'Second' }));
    const firstId = set.templates[0]!.id;
    useProjectSetStore.getState().setProjectSet(set);
    useProjectSetStore.getState().setActiveTemplateId(firstId);
    const initial = useProjectStore.getState().project;
    const update = applyAuthoringOperations(initial, [
      { type: 'set_project_metadata', id: 'renamed-child', name: 'Renamed child' },
      {
        type: 'add_layer',
        kind: 'rectangle',
        name: 'Kept',
        transform: { x: 0, y: 0, width: 10, height: 10 },
      },
    ]);
    history.applyRemoteProjectUpdate(update.project, { source: 'agent', reason: 'Agent batch' });
    history.applyRemoteProjectUpdate(initial, { source: 'undo' });

    expect(useProjectStore.getState().project.id).toBe(initial.id);
    const stored = useProjectSetStore
      .getState()
      .projectSet!.templates.find((template) => template.id === firstId)!;
    expect(stored.project.id).toBe(initial.id);
    expect(stored.project.compositions[0]!.layers).toHaveLength(0);
    expect(useProjectSetStore.getState().activeTemplateId).toBe(firstId);
  });

  it('resets the active child in place without recording overrides or touching other templates', () => {
    let set = createProjectSet('Package', useProjectStore.getState().project);
    set = addProjectSetTemplate(set, createProject({ name: 'Second' }));
    set = { ...set, settings: { ...set.settings!, width: 1280 } };
    const firstId = set.templates[0]!.id;
    const secondId = set.templates[1]!.id;
    const secondProject = set.templates[1]!.project;
    useProjectSetStore.getState().setProjectSet(set);
    useProjectSetStore.getState().setActiveTemplateId(firstId);
    useProjectStore.getState().loadProject(resolveProjectSetTemplate(set, firstId));
    history.resetHistory();
    const before = useProjectStore.getState().project;
    expect(before.compositions[0]!.width).toBe(1280);

    const fresh = createProject({ name: 'Fresh' });
    history.applyRemoteProjectUpdate(fresh, {
      source: 'agent',
      reason: 'Agent confirmed project reset',
      summary: { operationCount: 1, operationTypes: ['reset_project'] },
    });

    const current = useProjectSetStore.getState().projectSet!;
    const child = current.templates.find((template) => template.id === firstId)!;
    expect(current.templates).toHaveLength(2);
    expect(child.project.id).toBe(fresh.id);
    expect(child.settingsOverrides ?? []).toEqual([]);
    expect(child.brandKitOverrides ?? []).toEqual([]);
    expect(current.templates.find((template) => template.id === secondId)!.project).toEqual(
      secondProject,
    );
    expect(useProjectSetStore.getState().activeTemplateId).toBe(firstId);

    activateProjectSetTemplate(secondId);
    activateProjectSetTemplate(firstId);
    expect(useProjectStore.getState().project.id).toBe(fresh.id);
    expect(useProjectStore.getState().project.name).toBe('Fresh');

    history.applyRemoteProjectUpdate(before, { source: 'undo' });
    expect(useProjectStore.getState().project.id).toBe(before.id);
    expect(
      useProjectSetStore.getState().projectSet!.templates.find((t) => t.id === firstId)!.project.id,
    ).toBe(before.id);
  });
  it('saves a reset child that carries the set settings, and a later agent edit, without overrides', () => {
    let set = createProjectSet('Package', useProjectStore.getState().project);
    set = addProjectSetTemplate(set, createProject({ name: 'Second' }));
    set = { ...set, settings: { ...set.settings!, width: 1280, frameRate: 50 } };
    const firstId = set.templates[0]!.id;
    const secondId = set.templates[1]!.id;
    useProjectSetStore.getState().setProjectSet(set);
    useProjectSetStore.getState().setActiveTemplateId(firstId);
    useProjectStore.getState().loadProject(resolveProjectSetTemplate(set, firstId));
    history.resetHistory();
    const before = useProjectStore.getState().project;

    // What the agent session holds after ograf_reset_project: the blank project with the set's settings.
    const fresh = applyTemplateSetSettings(
      createProject({ name: 'Fresh' }),
      effectiveTemplateSetSettings(before, set.settings, []),
    );
    history.applyRemoteProjectUpdate(fresh, {
      source: 'agent',
      reason: 'Agent confirmed project reset',
      summary: { operationCount: 1, operationTypes: ['reset_project'] },
    });
    // A later unrelated operation arrives as the agent session's project, so it carries the same settings.
    history.applyRemoteProjectUpdate(
      { ...fresh, name: 'After reset' },
      {
        source: 'agent',
        reason: 'Rename',
        summary: { operationCount: 1, operationTypes: ['set_project_metadata'] },
      },
    );

    // Leaving the child saves it against the set; nothing may be recorded as the child's own value.
    activateProjectSetTemplate(secondId);
    const child = useProjectSetStore
      .getState()
      .projectSet!.templates.find((template) => template.id === firstId)!;
    expect(child.settingsOverrides ?? []).toEqual([]);
    activateProjectSetTemplate(firstId);
    const composition = useProjectStore.getState().project.compositions[0]!;
    expect(useProjectStore.getState().project.name).toBe('After reset');
    expect(composition.frameRate).toBe(50);
    expect(composition.width).toBe(1280);
  });
});
