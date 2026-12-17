import {
  applyTemplateSetSettings,
  effectiveTemplateSetSettings,
  type Project,
  type TemplateSetSettings,
  type TemplateSetSettingKey,
} from '@ograf-editor/scene-model';
import type { EditorBridgePort } from './ports';

interface SetTemplate {
  id: string;
  projectId: string;
  inheritSettings: boolean;
  settingsOverrides: TemplateSetSettingKey[];
}

function templateOf(snapshot: Record<string, unknown>, id: string): SetTemplate | undefined {
  const set = snapshot.templateSet as { templates?: SetTemplate[] } | null | undefined;
  return set?.templates?.find((template) => template.id === id);
}

/**
 * Inside an open template set a child inherits the set's settings (frame rate, canvas, render modes, canvas
 * preferences), except the keys it overrides. A reset project is blank, so it starts from the product defaults; if the
 * session and the editor kept those, the editor would save the difference to the set as an edit of the child and record
 * an override for it. The settings only exist in the editor, so ask it. A reset session that is no set child (no
 * editor, no open set, the child inherits nothing) keeps the blank project.
 *
 * The overridden keys keep the values the child had, since the override says they are its own.
 */
export async function resetProjectInSet(
  bridge: EditorBridgePort,
  previous: Project,
  next: Project,
): Promise<Project> {
  if (!bridge.requestTemplateSet) return next;
  try {
    const first = await bridge.requestTemplateSet({ action: 'read', limit: 1 }, 5_000);
    const activeId = first.activeTemplateId;
    const set = first.templateSet as { settings?: TemplateSetSettings } | null | undefined;
    if (typeof activeId !== 'string' || !set?.settings) return next;
    const template =
      templateOf(first, activeId) ??
      templateOf(
        await bridge.requestTemplateSet({ action: 'read', templateIds: [activeId] }, 5_000),
        activeId,
      );
    // Only the editor's own session is the active child; any other session is a scratch project.
    if (!template || template.projectId !== previous.id || !template.inheritSettings) return next;
    return applyTemplateSetSettings(
      next,
      effectiveTemplateSetSettings(previous, set.settings, template.settingsOverrides ?? []),
    );
  } catch {
    return next;
  }
}
