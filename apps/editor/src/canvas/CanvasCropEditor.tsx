import { useEffect, useState } from 'react';
import { getCompositionOutputRect, normalizeCanvasCrop } from '@ograf-editor/scene-model';
import { CropDialog } from '../components/CropDialog';
import { useActiveComposition, useProjectStore } from '../state/projectStore';
import { useTimelineStore } from '../state/timelineStore';
import { captureAgentPng } from '../state/agentCapture';
import { runDiscreteHistoryStep } from '../state/historyStore';

export function CanvasCropEditor() {
  const composition = useActiveComposition();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState('');
  useEffect(() => {
    setOpen(false);
    setPreview('');
  }, [composition.id]);
  useEffect(() => {
    if (!open) return;
    let active = true;
    const project = useProjectStore.getState().project;
    const uncropped = {
      ...project,
      compositions: project.compositions.map((item) =>
        item.id === composition.id ? { ...item, crop: undefined } : item,
      ),
    };
    void captureAgentPng({
      project: uncropped,
      compositionId: composition.id,
      target: 'composition',
      frame: useTimelineStore.getState().currentFrame,
      maxDimension: 540,
      matte: 'checker',
    })
      .then((result) => {
        if (active) setPreview(`data:image/png;base64,${result.data}`);
      })
      .catch(() => {
        if (active) setPreview('');
      });
    return () => {
      active = false;
    };
  }, [open, composition.id]);
  const rect = getCompositionOutputRect(composition);
  return (
    <>
      <button
        type="button"
        title="Crop the canvas output without changing authored content or animation"
        onClick={() => {
          setPreview('');
          setOpen(true);
        }}
      >
        Crop Canvas…
      </button>
      {open ? (
        <CropDialog
          title="Crop canvas"
          value={{
            x: rect.x / composition.width,
            y: rect.y / composition.height,
            width: rect.width / composition.width,
            height: rect.height / composition.height,
          }}
          pixelSize={{ width: composition.width, height: composition.height }}
          preview={preview || undefined}
          onClose={() => setOpen(false)}
          onApply={(value) => {
            const crop = normalizeCanvasCrop(
              {
                x: value.x * composition.width,
                y: value.y * composition.height,
                width: value.width * composition.width,
                height: value.height * composition.height,
              },
              composition.width,
              composition.height,
            );
            runDiscreteHistoryStep(() => useProjectStore.getState().setCompositionCrop(crop));
            setOpen(false);
          }}
        />
      ) : null}
    </>
  );
}
