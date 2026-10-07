import { create } from 'zustand';
import { useProjectSetStore } from './projectSetStore';
import { useProjectStore } from './projectStore';
import { saveProjectSetTemplateEdits, updateProjectSetSettings } from './projectSet';
import { resolveProjectSetTemplate } from './projectSet';
import { syncProjectSetPreviewControls } from './projectSetSession';
import { useSelectionStore } from './selectionStore';
import { resetHistory } from './historyStore';
import { useTimelineStore } from './timelineStore';
import { type TemplateSetSettings } from './templateSetSettings';

export const useTemplateSetSettingsStore = create<{
  open: boolean;
  show: () => void;
  close: () => void;
}>((set) => ({
  open: false,
  show: () => set({ open: true }),
  close: () => set({ open: false }),
}));

export function saveTemplateSetSettings(
  settings: TemplateSetSettings,
  inheritance: Record<string, boolean>,
) {
  const session = useProjectSetStore.getState();
  if (!session.projectSet) throw new Error('Create or open a template set first.');
  const editor = useProjectStore.getState();
  const synced = session.activeTemplateId
    ? saveProjectSetTemplateEdits(
        { ...session.projectSet, settings: undefined },
        session.activeTemplateId,
        editor.project,
      )
    : session.projectSet;
  const updated = updateProjectSetSettings(synced, settings, inheritance);
  const resolved = session.activeTemplateId
    ? resolveProjectSetTemplate(updated, session.activeTemplateId)
    : null;
  session.setProjectSet(updated);
  if (resolved) {
    const selected = useSelectionStore.getState().selectedLayerIds;
    const compositionId = editor.activeCompositionId;
    const frame = useTimelineStore.getState().currentFrame;
    editor.loadProject(resolved);
    if (resolved.compositions.some((composition) => composition.id === compositionId))
      useProjectStore.getState().setActiveComposition(compositionId);
    useTimelineStore.getState().setCurrentFrame(frame);
    syncProjectSetPreviewControls(updated, session.activeTemplateId!, resolved);
    resetHistory();
    useSelectionStore.getState().selectMany(selected);
  }
}

export function setTemplateSettingsInheritance(templateId: string, inherit: boolean) {
  const set = useProjectSetStore.getState().projectSet;
  if (!set) throw new Error('Create or open a template set first.');
  if (!set.templates.some((template) => template.id === templateId))
    throw new Error('Template not found.');
  if (!set.settings) {
    useProjectSetStore
      .getState()
      .setProjectSet({
        ...set,
        templates: set.templates.map((template) =>
          template.id === templateId ? { ...template, inheritSettings: inherit } : template,
        ),
      });
    return;
  }
  saveTemplateSetSettings(set.settings, { [templateId]: inherit });
}
