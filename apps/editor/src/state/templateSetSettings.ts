// The set settings rules live in scene-model so the MCP tools apply the same ones as the editor.
export {
  TEMPLATE_SET_LAYOUT_KEYS,
  TEMPLATE_SET_SETTING_KEYS,
  applyTemplateSetSettings,
  changedTemplateSetSettingKeys,
  effectiveTemplateSetSettings,
  templateSetSettingsErrors,
  templateSetSettingsFromProject,
} from '@ograf-editor/scene-model';
export type { TemplateSetSettingKey, TemplateSetSettings } from '@ograf-editor/scene-model';
