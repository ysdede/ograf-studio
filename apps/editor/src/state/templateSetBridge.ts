import {
  hasElementMediaPaint,
  normalizeCanvasCrop,
  type FieldValue,
} from '@ograf-editor/scene-model';
import {
  createProjectSet,
  DEFAULT_PROJECT_SET_NAME,
  renameProjectSet,
  renameProjectSetTemplate,
  reorderProjectSetTemplate,
  resolveProjectSetTemplate,
  saveProjectSetTemplateEdits,
  setProjectSetControlValue,
  bindProjectSetControl,
  bindProjectSetAsset,
  setProjectSetAssetSlotSource,
  validateProjectSetDocument,
  type ProjectSetDocument,
} from './projectSet';
import { useProjectSetStore } from './projectSetStore';
import { useProjectStore } from './projectStore';
import { applyProjectSetChange, activateProjectSetTemplate } from './projectSetSession';
import {
  duplicateTemplate,
  copyTemplate,
  pasteTemplate,
  removeTemplate,
  undoRemoveTemplate,
  newTemplate,
  useTemplateClipboardStore,
} from './templateCommands';
import {
  saveTemplateSetSettings,
  setTemplateSettingsInheritance,
} from './templateSetSettingsStore';
import { templateSetSettingsFromProject, type TemplateSetSettings } from './templateSetSettings';

const epoch = crypto.randomUUID();
let revision = 0;
const unsubscribeProject = useProjectStore.subscribe((state, previous) => {
  if (state.project !== previous.project) revision += 1;
});
const unsubscribeSet = useProjectSetStore.subscribe((state, previous) => {
  if (
    state.projectSet !== previous.projectSet ||
    state.activeTemplateId !== previous.activeTemplateId
  )
    revision += 1;
});
const unsubscribeClipboard = useTemplateClipboardStore.subscribe((state, previous) => {
  if (state.copied !== previous.copied || state.removed !== previous.removed) revision += 1;
});
if (import.meta.hot)
  import.meta.hot.dispose(() => {
    unsubscribeProject();
    unsubscribeSet();
    unsubscribeClipboard();
  });

function currentSet(): ProjectSetDocument | null {
  const { projectSet, activeTemplateId } = useProjectSetStore.getState();
  return projectSet && activeTemplateId
    ? saveProjectSetTemplateEdits(projectSet, activeTemplateId, useProjectStore.getState().project)
    : projectSet;
}
function requireSet() {
  const set = currentSet();
  if (!set) throw new Error('Create or open a template set first.');
  return set;
}
function snapshot(includeProjects = false): Record<string, unknown> {
  const set = currentSet();
  const clipboard = useTemplateClipboardStore.getState();
  if (includeProjects && set) {
    let bytes = 0;
    for (const template of set.templates) {
      bytes += JSON.stringify(template.project).length;
      if (bytes > 32 * 1024 * 1024)
        throw new Error(
          'This set is too large for a full MCP snapshot. Read summaries and activate one template.',
        );
    }
  }
  const result = {
    revision: `${epoch}:${revision}`,
    activeTemplateId: useProjectSetStore.getState().activeTemplateId,
    clipboardAvailable: !!clipboard.copied,
    canUndoRemove: !!set && clipboard.removed?.setId === set.id,
    templateSet: set
      ? {
          id: set.id,
          name: set.name,
          settings: set.settings,
          templates: set.templates.map((template) => {
            const project = includeProjects
              ? resolveProjectSetTemplate(set, template.id)
              : template.project;
            const main = project.compositions.find(
              (composition) => composition.id === project.mainCompositionId,
            )!;
            const defaults = template.inheritSettings !== false ? set.settings : undefined;
            const width = defaults?.width ?? main.width,
              height = defaults?.height ?? main.height;
            const media = project.compositions.some(
              (composition) =>
                composition.mediaCues.length > 0 ||
                composition.layers.some(
                  (layer) => layer.element.type === 'audio' || hasElementMediaPaint(layer.element),
                ),
            );
            return {
              id: template.id,
              name: template.name,
              projectId: project.id,
              inheritSettings: template.inheritSettings !== false,
              compositionId: main.id,
              width,
              height,
              frameRate: defaults?.frameRate ?? main.frameRate,
              crop: main.crop ? normalizeCanvasCrop(main.crop, width, height) : undefined,
              layerCount: main.layers.length,
              supportsRealTime: media || (defaults?.supportsRealTime ?? project.supportsRealTime),
              supportsNonRealTime:
                !media && (defaults?.supportsNonRealTime ?? project.supportsNonRealTime),
              ...(includeProjects ? { project } : {}),
            };
          }),
          controls: set.controls,
          assetSlots: set.assetSlots,
          assets: set.assets.map(({ dataUri: _data, ...asset }) => asset),
        }
      : null,
  };
  if (includeProjects && JSON.stringify(result).length > 32 * 1024 * 1024)
    throw new Error(
      'This set is too large for a full MCP snapshot. Read summaries, activate one template, then get_project.',
    );
  return result;
}

export function handleTemplateSetRequest(request: {
  action: 'read' | 'command';
  expectedRevision?: string;
  includeProjects?: boolean;
  operation?: Record<string, unknown>;
  confirm?: boolean;
}): Record<string, unknown> {
  if (request.action === 'read') return snapshot(request.includeProjects);
  if (request.expectedRevision !== `${epoch}:${revision}`)
    throw new Error(
      'Template-set revision conflict. Re-read ograf_get_template_set and retry intentionally.',
    );
  const operation = request.operation;
  if (!operation || typeof operation.type !== 'string')
    throw new Error('A template-set operation is required.');
  const templateId = String(operation.templateId ?? '');
  const target = typeof operation.targetTemplateId === 'string' ? operation.targetTemplateId : null;
  const side = operation.side === 'before' ? 'before' : 'after';
  const change = (updated: ProjectSetDocument, refresh = false) => {
    validateProjectSetDocument(updated);
    applyProjectSetChange(updated, refresh);
  };
  switch (operation.type) {
    case 'create': {
      if (useProjectSetStore.getState().projectSet && !request.confirm)
        throw new Error('Replacing the open template set requires confirm:true.');
      const set = createProjectSet(
        String(operation.name ?? DEFAULT_PROJECT_SET_NAME),
        useProjectStore.getState().project,
      );
      useProjectSetStore.getState().setProjectSet(set);
      useProjectSetStore.getState().setActiveTemplateId(set.templates[0]!.id);
      break;
    }
    case 'new_template':
      newTemplate(target, side);
      break;
    case 'duplicate_template':
      duplicateTemplate(templateId);
      break;
    case 'copy_template':
      copyTemplate(templateId);
      break;
    case 'paste_template':
      pasteTemplate(target, side);
      break;
    case 'remove_template':
      if (!request.confirm) throw new Error('Template removal requires confirm:true.');
      removeTemplate(templateId);
      break;
    case 'undo_remove':
      undoRemoveTemplate();
      break;
    case 'activate_template':
      if (!activateProjectSetTemplate(templateId))
        throw new Error('The template set is no longer open.');
      break;
    case 'rename_set':
      change(renameProjectSet(requireSet(), String(operation.name)));
      break;
    case 'rename_template': {
      const renamed = renameProjectSetTemplate(requireSet(), templateId, String(operation.name));
      if (templateId === useProjectSetStore.getState().activeTemplateId)
        useProjectStore.getState().setProjectMeta({
          name: renamed.templates.find((template) => template.id === templateId)!.name,
        });
      useProjectSetStore.getState().setProjectSet(renamed);
      break;
    }
    case 'reorder_template':
      change(reorderProjectSetTemplate(requireSet(), templateId, target!, side));
      break;
    case 'set_inheritance':
      setTemplateSettingsInheritance(templateId, operation.inherit === true);
      break;
    case 'set_defaults': {
      const set = requireSet();
      const base =
        set.settings ?? templateSetSettingsFromProject(useProjectStore.getState().project);
      const patch = operation.patch as Partial<TemplateSetSettings>;
      if (!patch || typeof patch !== 'object') throw new Error('A settings patch is required.');
      const allowed = new Set(Object.keys(base));
      if (Object.keys(patch).some((key) => !allowed.has(key)))
        throw new Error('Unknown template-set default setting.');
      saveTemplateSetSettings(
        { ...base, ...patch, layout: { ...base.layout, ...patch.layout } },
        (operation.inheritance as Record<string, boolean>) ?? {},
      );
      break;
    }
    case 'set_control_value':
      change(
        setProjectSetControlValue(
          requireSet(),
          String(operation.controlId),
          operation.value as FieldValue,
        ),
        true,
      );
      break;
    case 'bind_control':
      change(
        bindProjectSetControl(
          requireSet(),
          String(operation.controlId),
          templateId,
          String(operation.compositionId),
          operation.fieldId as string | null,
        ),
        true,
      );
      break;
    case 'bind_asset':
      change(
        bindProjectSetAsset(
          requireSet(),
          String(operation.slotId),
          templateId,
          String(operation.compositionId),
          operation.templateAssetId as string | null,
        ),
        true,
      );
      break;
    case 'set_asset_slot_source':
      change(
        setProjectSetAssetSlotSource(
          requireSet(),
          String(operation.slotId),
          operation.assetId as string | null,
        ),
        true,
      );
      break;
    default:
      throw new Error(`Unknown template-set operation: ${operation.type}`);
  }
  return snapshot();
}
