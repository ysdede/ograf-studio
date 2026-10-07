import { createProject, type Project } from '@ograf-editor/scene-model';
import { clearProjectSetAutosave, loadAutosave, loadProjectSetAutosave } from './fileIO';
import { useProjectStore } from './projectStore';
import { useTimelineStore } from './timelineStore';
import { useProjectSetStore } from './projectSetStore';
import { migrateProjectSetDocument, resolveProjectSetTemplate } from './projectSet';

/** Initializes project and transport state before React mounts the editor UI. */
export async function initializeEditorSession(
  autosavedProject: Project | null = loadAutosave(),
): Promise<void> {
  const autosavedSet = await loadProjectSetAutosave();
  if (autosavedSet) {
    try {
      const projectSet = migrateProjectSetDocument(autosavedSet.projectSet);
      const activeTemplateId = projectSet.templates.some(
        (template) => template.id === autosavedSet.activeTemplateId,
      )
        ? autosavedSet.activeTemplateId
        : projectSet.activeTemplateId;
      const activeTemplate = projectSet.templates.find(
        (template) => template.id === activeTemplateId,
      );
      if (!activeTemplate && projectSet.templates.length)
        throw new Error('Autosaved template set has no active template.');
      const project = activeTemplate
        ? resolveProjectSetTemplate(projectSet, activeTemplate.id)
        : createProject({ name: 'No Template' });
      useProjectSetStore.getState().setProjectSet(projectSet);
      useProjectSetStore.getState().setActiveTemplateId(activeTemplate?.id ?? null);
      useProjectStore.getState().loadProject(project);
      return;
    } catch {
      await clearProjectSetAutosave();
    }
  }
  if (autosavedProject) {
    useProjectStore.getState().loadProject(autosavedProject);
    return;
  }
  useTimelineStore.getState().resetForProjectLoad();
}
