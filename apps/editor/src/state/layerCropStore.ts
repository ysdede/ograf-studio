import { create } from 'zustand';
import { useProjectStore } from './projectStore';
import { useTimelineStore } from './timelineStore';
import { runDiscreteHistoryStep } from './historyStore';

interface CropRequest {
  layerIds: string[];
  projectId: string;
  compositionId: string;
  frame: number;
}

export const useLayerCropStore = create<{
  request: CropRequest | null;
  open: (layerIds: string[]) => void;
  close: () => void;
}>((set) => ({
  request: null,
  open: (layerIds) => {
    const { project, activeCompositionId } = useProjectStore.getState();
    const composition = project.compositions.find((item) => item.id === activeCompositionId);
    const layers = composition?.layers.filter((layer) => layerIds.includes(layer.id)) ?? [];
    if (!layers.length || layers.some((layer) => layer.isLocked || layer.element.type === 'audio'))
      return;
    set({
      request: {
        layerIds: layers.map((layer) => layer.id),
        projectId: project.id,
        compositionId: activeCompositionId,
        frame: useTimelineStore.getState().currentFrame,
      },
    });
  },
  close: () => set({ request: null }),
}));

export function resetLayerCrops(layerIds: string[]) {
  runDiscreteHistoryStep(() =>
    useProjectStore
      .getState()
      .setLayerCrops(Object.fromEntries(layerIds.map((id) => [id, undefined]))),
  );
}
