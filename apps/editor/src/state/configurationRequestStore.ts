import { create } from 'zustand';
import type { StudioPluginSnapshot } from '@ograf-editor/scene-model';
import { usePaneRequestStore } from './paneRequestStore';

export interface PluginPanelSelection {
  id: string;
  kind?: StudioPluginSnapshot['manifest']['kind'];
}

/** Menu and toolbar shortcuts reveal the same dockable pane, never separate plugin popovers. */
export const useConfigurationRequestStore = create<{
  requestId: number;
  selection: PluginPanelSelection | null;
  view: 'templates' | 'settings';
  category: StudioPluginSnapshot['manifest']['kind'];
  versionKeys: Record<string, string>;
  open(pluginId?: string, kind?: StudioPluginSnapshot['manifest']['kind']): void;
}>((set) => ({
  requestId: 0,
  selection: null,
  view: 'templates',
  category: 'animation-presets',
  versionKeys: {},
  open: (pluginId, kind) => {
    set((state) => ({
      requestId: state.requestId + 1,
      selection: pluginId ? { id: pluginId, ...(kind ? { kind } : {}) } : state.selection,
      view: pluginId ? 'templates' : 'settings',
      category: kind ?? state.selection?.kind ?? state.category,
    }));
    usePaneRequestStore.getState().reveal('plugins');
  },
}));
