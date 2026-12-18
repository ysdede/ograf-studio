import { describe, expect, it, vi } from 'vitest';
import { AuthoringSession } from '@ograf-editor/authoring-core';
import {
  createProject,
  templateSetSettingsFromProject,
  type TemplateSetSettingKey,
} from '@ograf-editor/scene-model';
import type { AuthoringWorkspacePort, EditorBridgePort } from './ports';
import { createOGrafToolRecords } from './toolRecords';

const main = (project: ReturnType<typeof createProject>) =>
  project.compositions.find((composition) => composition.id === project.mainCompositionId)!;

interface SetOptions {
  frameRate?: number;
  overrides?: TemplateSetSettingKey[];
  inheritSettings?: boolean;
  activeProjectId?: string;
}

/** An editor with an open set whose defaults are 50 fps and 1280 wide; the session project is its active child. */
function fixture(options: SetOptions | 'no-set' | 'unreachable' = {}) {
  const child = createProject({ name: 'Child' });
  const session = new AuthoringSession(child, 'editor');
  const scratch = new AuthoringSession(createProject({ name: 'Scratch' }), 'scratch');
  const workspace = {
    root: 'C:/ograf-reset-in-set-tests',
    get: (id: string) => (id === 'editor' ? session : scratch),
    list: () => [],
    create: () => scratch,
    delete: vi.fn(),
    open: async () => session,
    resolveAllowedPath: (value: string) => value,
  } as unknown as AuthoringWorkspacePort;
  const defaults = templateSetSettingsFromProject(createProject());
  const settings = {
    ...defaults,
    width: 1280,
    height: 720,
    frameRate: typeof options === 'object' ? (options.frameRate ?? 50) : 50,
  };
  const requestTemplateSet = vi.fn(async (request: { templateIds?: string[] }) => {
    if (options === 'unreachable') throw new Error('Editor is not connected.');
    if (options === 'no-set') return { activeTemplateId: null, templateSet: null };
    const own = typeof options === 'object' ? options : {};
    return {
      activeTemplateId: 'template-1',
      templateSet: {
        settings,
        templates: [
          {
            id: 'template-1',
            projectId: own.activeProjectId ?? child.id,
            inheritSettings: own.inheritSettings !== false,
            settingsOverrides: own.overrides ?? [],
          },
        ].filter(() => !request.templateIds || request.templateIds.includes('template-1')),
      },
    };
  });
  const bridge = {
    health: {
      connected: true,
      responsive: true,
      latencyMs: 1,
      lastHeartbeat: null,
      likelyCause: null,
      certificationReady: true,
      certificationLikelyCause: null,
    },
    certify: vi.fn(),
    capture: vi.fn(),
    renderStrip: vi.fn(),
    measureText: vi.fn(),
    presentProposal: vi.fn(),
    requestTemplateSet,
  } as unknown as EditorBridgePort;
  const records = createOGrafToolRecords(workspace, bridge);
  const call = (name: string, args: Record<string, unknown>) =>
    records.find((record) => record.name === name)!.handler(args);
  const reset = (sessionId = 'editor') =>
    call('ograf_reset_project', {
      sessionId,
      expectedRevision: 0,
      confirm: true,
      keepDataFields: false,
      originalPrompt: 'start over',
    });
  return { session, scratch, child, reset, call, requestTemplateSet };
}

describe('ograf_reset_project inside an open template set', () => {
  it('gives the reset child the set settings, so the session and the editor start from the same project', async () => {
    const { session, reset } = fixture();
    await reset();
    const composition = main(session.snapshot().project);
    expect(composition.frameRate).toBe(50);
    expect(composition.width).toBe(1280);
    expect(composition.height).toBe(720);
  });

  it('keeps those settings through a later unrelated update (the round trip the editor sees)', async () => {
    const { session, reset, call } = fixture();
    await reset();
    const revision = session.snapshot().revision;
    await call('ograf_apply_operations', {
      sessionId: 'editor',
      expectedRevision: revision,
      mode: 'apply',
      operations: [{ type: 'set_project_metadata', name: 'After reset' }],
    });
    const project = session.snapshot().project;
    expect(project.name).toBe('After reset');
    expect(main(project).frameRate).toBe(50);
    expect(main(project).width).toBe(1280);
  });

  it('keeps the values of the settings the child overrides, since they are its own', async () => {
    const { session, child, call } = fixture({ overrides: ['frameRate'] });
    main(child).frameRate = 30;
    session.reset(child, 0, 'the child as it was');
    await call('ograf_reset_project', {
      sessionId: 'editor',
      expectedRevision: 1,
      confirm: true,
      keepDataFields: false,
      originalPrompt: 'start over',
    });
    const composition = main(session.snapshot().project);
    expect(composition.frameRate).toBe(30);
    expect(composition.width).toBe(1280);
  });

  it('is undone like any reset', async () => {
    const { session, child, reset } = fixture();
    await reset();
    expect(session.snapshot().project.id).not.toBe(child.id);
    session.undo(1);
    expect(session.snapshot().project.id).toBe(child.id);
    expect(main(session.snapshot().project).frameRate).toBe(25);
  });

  it.each([
    ['there is no open set', 'no-set' as const],
    ['the editor cannot be reached', 'unreachable' as const],
    ['the child does not inherit the set settings', { inheritSettings: false }],
    ['the session project is not the active child', { activeProjectId: 'someone-else' }],
  ])('keeps the blank project when %s', async (_name, options) => {
    const { session, reset } = fixture(options);
    await reset();
    const composition = main(session.snapshot().project);
    expect(composition.frameRate).toBe(25);
    expect(composition.width).toBe(1920);
  });

  it('leaves scratch sessions alone and does not ask the editor', async () => {
    const { scratch, reset, requestTemplateSet } = fixture();
    await reset('scratch');
    expect(main(scratch.snapshot().project).frameRate).toBe(25);
    expect(requestTemplateSet).not.toHaveBeenCalled();
  });
});
