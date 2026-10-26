import { create } from 'zustand';
import type { Project } from '@ograf-editor/scene-model';
import { sendNodosPreset, useAgentBridgeStatus } from './agentBridge';
import { buildNodosPreset } from './exportPackage';
import { loadNodosTypes } from './nodosTypes';
import { nodosPresetName } from './nodosPreset';
import { resolveProjectSetTemplate } from './projectSet';
import { useProjectSetStore } from './projectSetStore';
import { useProjectStore } from './projectStore';

const STORAGE_KEY = 'ograf-studio:nodos:v1';
/** How long edits must pause before a template is sent again; each update restarts its ElectroNodes. */
const UPDATE_DELAY_MS = 1500;
export const DEFAULT_NODOS_ADDRESS = 'localhost:50052';

/** Studio's Nodos preferences, kept in this browser. */
export interface NodosPreferences {
  /** Whether Studio keeps the chosen templates set as presets in Nodos. */
  enabled: boolean;
  address: string;
  category: string;
  /**
   * The preset name of each chosen template, by template ID. It is fixed when the template is first chosen, so renaming
   * the template does not change the class of the nodes already made from it.
   */
  presets: Record<string, string>;
}

/** A template of the open document. */
export interface NodosTemplate {
  id: string;
  name: string;
  project: Project;
}

const DEFAULT_PREFERENCES: NodosPreferences = {
  enabled: false,
  address: DEFAULT_NODOS_ADDRESS,
  category: 'OGraf',
  presets: {},
};

function loadPreferences(): NodosPreferences {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored ? { ...DEFAULT_PREFERENCES, ...JSON.parse(stored) } : DEFAULT_PREFERENCES;
  } catch {
    return DEFAULT_PREFERENCES;
  }
}

function savePreferences(preferences: NodosPreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(preferences));
  } catch {
    // Without browser storage the choices last until the page reloads.
  }
}

export const useNodos = create<NodosPreferences & { status: Record<string, string> }>(() => ({
  ...loadPreferences(),
  status: {},
}));

function preferences(): NodosPreferences {
  const { enabled, address, category, presets } = useNodos.getState();
  return { enabled, address, category, presets };
}

/** The templates of the open document; the active one as it is being edited. */
export function openTemplates(): NodosTemplate[] {
  const { projectSet, activeTemplateId } = useProjectSetStore.getState();
  const active = useProjectStore.getState().project;
  if (!projectSet) return [{ id: active.id, name: active.name || 'Untitled', project: active }];
  return projectSet.templates.map((template) => ({
    id: template.id,
    name: template.name,
    project: template.id === activeTemplateId ? active : template.project,
  }));
}

/** A template's project as it plays: an inactive template of a set takes the set's settings. */
function playedProject(template: NodosTemplate): Project {
  const { projectSet, activeTemplateId } = useProjectSetStore.getState();
  return projectSet && template.id !== activeTemplateId
    ? resolveProjectSetTemplate(projectSet, template.id)
    : template.project;
}

function setStatus(templateId: string, message: string): void {
  useNodos.setState((state) => ({ status: { ...state.status, [templateId]: message } }));
}

const sending = new Set<string>();
const changedWhileSending = new Set<string>();

async function send(templateId: string): Promise<void> {
  const { enabled, address, category, presets } = preferences();
  const presetName = presets[templateId];
  const template = openTemplates().find((candidate) => candidate.id === templateId);
  if (!enabled || !presetName || !template) return;
  if (sending.has(templateId)) {
    changedWhileSending.add(templateId);
    return;
  }
  sending.add(templateId);
  setStatus(templateId, 'Updating Nodos…');
  try {
    const project = structuredClone(playedProject(template));
    const composition = project.compositions.find((item) => item.id === project.mainCompositionId)!;
    const built = await buildNodosPreset(project, composition, {
      displayName: template.name,
      category,
    });
    const result = await sendNodosPreset({
      address,
      preset: { ...built.preset, name: presetName },
      files: built.files,
    });
    setStatus(templateId, result.ok ? `In Nodos as ${presetName}` : result.message);
  } catch (error) {
    setStatus(templateId, error instanceof Error ? error.message : String(error));
  } finally {
    sending.delete(templateId);
    if (changedWhileSending.delete(templateId)) void send(templateId);
  }
}

/** Sends every chosen template, and reads the engine's types for data fields to choose from. */
function sendAll(): void {
  const { enabled, address } = preferences();
  if (enabled) void loadNodosTypes(address);
  for (const template of openTemplates())
    if (preferences().presets[template.id]) void send(template.id);
}

export function updateNodosPreferences(patch: Partial<Omit<NodosPreferences, 'presets'>>): void {
  useNodos.setState(patch);
  savePreferences(preferences());
  sendAll();
}

/** Chooses whether a template is kept as a preset. Leaving a template out keeps its preset in Nodos. */
export function chooseNodosTemplate(template: NodosTemplate, chosen: boolean): void {
  const presets = { ...preferences().presets };
  if (chosen) presets[template.id] ??= nodosPresetName(template.name);
  else delete presets[template.id];
  useNodos.setState({ presets });
  savePreferences(preferences());
  if (chosen) void send(template.id);
}

const timers = new Map<string, ReturnType<typeof setTimeout>>();
let sentProjects = new Map<string, Project>();

/** Sends a chosen template again once its edits pause. */
function onDocumentChange(): void {
  const current = new Map(openTemplates().map((template) => [template.id, template.project]));
  const { enabled, presets } = preferences();
  for (const [templateId, project] of current) {
    if (!enabled || !presets[templateId] || sentProjects.get(templateId) === project) continue;
    clearTimeout(timers.get(templateId));
    timers.set(
      templateId,
      setTimeout(() => {
        timers.delete(templateId);
        void send(templateId);
      }, UPDATE_DELAY_MS),
    );
  }
  sentProjects = current;
}

useProjectStore.subscribe((state, previous) => {
  if (state.project !== previous.project) onDocumentChange();
});
useProjectSetStore.subscribe((state, previous) => {
  if (state.projectSet !== previous.projectSet) onDocumentChange();
});
// Studio's server, which talks to Nodos, may connect after the page loads or reconnect after a restart.
useAgentBridgeStatus.subscribe((state, previous) => {
  if (state.connected && !previous.connected) sendAll();
});
