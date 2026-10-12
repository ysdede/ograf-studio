import { resetHistory, runDiscreteHistoryStep } from './historyStore';
import { useProjectSetStore } from './projectSetStore';
import {
  resolveProjectSetTemplate,
  saveProjectSetTemplateEdits,
  type ProjectSetDocument,
  type ProjectSetSceneNode,
} from './projectSet';
import { useProjectStore } from './projectStore';
import { useSelectionStore } from './selectionStore';
import { useTestDataStore } from './testDataStore';

export function syncProjectSetPreviewControls(
  set: ProjectSetDocument,
  templateId: string,
  resolvedProject: ReturnType<typeof useProjectStore.getState>['project'],
  previousSet?: ProjectSetDocument,
) {
  const affected = new Set<string>();
  for (const control of [...(previousSet?.controls ?? []), ...set.controls]) {
    for (const binding of control.bindings) {
      if (binding.templateId === templateId) affected.add(binding.fieldId);
    }
  }
  const store = useTestDataStore.getState();
  for (const composition of resolvedProject.compositions) {
    for (const field of composition.dataFields) {
      if (affected.has(field.id))
        store.setValue(field.id, field.defaultValue, composition.layers, composition.dataFields);
    }
  }
}

/** Persists the current child before switching and resets child-specific editor state. */
export function activateProjectSetTemplate(templateId: string, selectedLayerId?: string): boolean {
  const session = useProjectSetStore.getState();
  const { projectSet, activeTemplateId } = session;
  if (!projectSet) return false;
  if (templateId === activeTemplateId) {
    if (selectedLayerId) useSelectionStore.getState().select(selectedLayerId);
    return true;
  }

  const projects = useProjectStore.getState();
  const updated = activeTemplateId
    ? saveProjectSetTemplateEdits(projectSet, activeTemplateId, projects.project)
    : projectSet;
  const nextProject = resolveProjectSetTemplate(updated, templateId);
  session.setProjectSet(updated);
  session.setActiveTemplateId(templateId);
  useTestDataStore.getState().resetAll();
  projects.loadProject(nextProject);
  syncProjectSetPreviewControls(updated, templateId, nextProject);
  resetHistory();
  useSelectionStore.getState().select(selectedLayerId ?? null);
  return true;
}

/** Applies set-level controls while preserving the active template's latest authored edits. */
export function applyProjectSetChange(updated: ProjectSetDocument, refreshActiveTemplate: boolean) {
  return runDiscreteHistoryStep(() => {
    const session = useProjectSetStore.getState();
    const { projectSet, activeTemplateId } = session;
    if (!projectSet || !activeTemplateId) {
      session.setProjectSet(updated);
      return;
    }
    const projects = useProjectStore.getState();
    const synced = saveProjectSetTemplateEdits(projectSet, activeTemplateId, projects.project);
    const source = synced.templates.find((template) => template.id === activeTemplateId);
    const merged: ProjectSetDocument = {
      ...updated,
      templates: updated.templates.map((template) =>
        template.id === activeTemplateId && source
          ? { ...template, project: source.project }
          : template,
      ),
    };
    const resolved = refreshActiveTemplate
      ? resolveProjectSetTemplate(merged, activeTemplateId)
      : null;
    session.setProjectSet(merged);
    if (resolved) {
      const selected = useSelectionStore.getState().selectedLayerIds[0] ?? null;
      const compositionId = projects.activeCompositionId;
      useProjectStore.setState({ project: resolved });
      if (resolved.compositions.some((composition) => composition.id === compositionId))
        useProjectStore.getState().setActiveComposition(compositionId);
      syncProjectSetPreviewControls(merged, activeTemplateId, resolved, projectSet);
      useSelectionStore.getState().select(selected);
    }
  }, 'Update Template Set');
}

/** Reveals the actual composition and layer owned by a template or asset-instance tree node. */
export function activateSceneTreeNode(node: ProjectSetSceneNode) {
  if (node.templateId && useProjectSetStore.getState().projectSet)
    activateProjectSetTemplate(node.templateId);
  const projects = useProjectStore.getState();
  if (node.compositionId && node.compositionId !== projects.activeCompositionId) {
    projects.setActiveComposition(node.compositionId);
    useSelectionStore.getState().select(null);
  }
  if ((node.targetKind === 'layer' || node.targetKind === 'font-use') && node.targetId)
    useSelectionStore.getState().select(node.targetId);
}
