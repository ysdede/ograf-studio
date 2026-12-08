import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProject } from '@ograf-editor/scene-model';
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
});
