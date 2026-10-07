import { useEffect, useMemo, useState } from 'react';
import {
  cropRectPoints,
  FULL_SOURCE_CROP,
  normalizeCropRect,
  getLayerTransformAtFrame,
  getLayerPropertyValueAtFrame,
  transformMatrix,
  createLayerPropertyKeyframe,
  TRANSFORM_ANIMATION_PROPERTIES,
  type CropRect,
  type Layer,
  type LayerCrop,
  type LayerTransform,
  type GeometryPoint,
} from '@ograf-editor/scene-model';
import { CropDialog } from './CropDialog';
import { useProjectStore } from '../state/projectStore';
import { useLayerCropStore } from '../state/layerCropStore';
import { captureAgentPng } from '../state/agentCapture';
import { useTestDataStore } from '../state/testDataStore';
import { runDiscreteHistoryStep } from '../state/historyStore';

function matrixFor(layer: Layer, pose: LayerTransform, frame: number) {
  const matrix = transformMatrix(pose);
  const scale = Math.max(0.000001, getLayerPropertyValueAtFrame(layer, 'scale', frame));
  const ox = pose.width * pose.transformOriginX,
    oy = pose.height * pose.transformOriginY;
  matrix[4] += (matrix[0] * ox + matrix[2] * oy) * (1 - scale);
  matrix[5] += (matrix[1] * ox + matrix[3] * oy) * (1 - scale);
  matrix[0] *= scale;
  matrix[1] *= scale;
  matrix[2] *= scale;
  matrix[3] *= scale;
  return matrix;
}

function boundsFor(points: GeometryPoint[]): CropRect {
  const x = Math.min(...points.map((point) => point.x)),
    y = Math.min(...points.map((point) => point.y));
  return {
    x,
    y,
    width: Math.max(...points.map((point) => point.x)) - x,
    height: Math.max(...points.map((point) => point.y)) - y,
  };
}

export function LayerCropDialogHost() {
  const request = useLayerCropStore((state) => state.request);
  const projectId = useProjectStore((state) => state.project.id);
  const compositionId = useProjectStore((state) => state.activeCompositionId);
  if (!request || request.projectId !== projectId || request.compositionId !== compositionId)
    return null;
  return (
    <LayerCropSelectionDialog
      key={`${request.projectId}:${request.compositionId}:${request.layerIds.join(',')}:${request.frame}`}
      request={request}
    />
  );
}

function LayerCropSelectionDialog({
  request,
}: {
  request: NonNullable<ReturnType<typeof useLayerCropStore.getState>['request']>;
}) {
  const [preview, setPreview] = useState('');
  const [error, setError] = useState('');
  const session = useMemo(() => {
    const project = structuredClone(useProjectStore.getState().project);
    const composition = project.compositions.find((item) => item.id === request.compositionId)!;
    const layers = composition.layers.filter((layer) => request.layerIds.includes(layer.id));
    if (!layers.length) return null;
    const entries = layers.map((layer) => {
      const pose = getLayerTransformAtFrame(layer, request.frame);
      const matrix = matrixFor(layer, pose, request.frame);
      const world = (point: GeometryPoint) => ({
        x: matrix[0] * point.x * pose.width + matrix[2] * point.y * pose.height + matrix[4],
        y: matrix[1] * point.x * pose.width + matrix[3] * point.y * pose.height + matrix[5],
      });
      return { layer, pose, matrix, world };
    });
    const single = entries.length === 1;
    const bounds = single
      ? { x: 0, y: 0, width: entries[0]!.pose.width, height: entries[0]!.pose.height }
      : boundsFor(entries.flatMap((entry) => cropRectPoints(FULL_SOURCE_CROP).map(entry.world)));
    bounds.width = Math.max(1, bounds.width);
    bounds.height = Math.max(1, bounds.height);
    const current = entries.every((entry) => entry.layer.crop)
      ? boundsFor(
          entries.flatMap((entry) =>
            entry.layer.crop!.points.map(
              single
                ? (point) => point
                : (point) => {
                    const world = entry.world(point);
                    return {
                      x: (world.x - bounds.x) / bounds.width,
                      y: (world.y - bounds.y) / bounds.height,
                    };
                  },
            ),
          ),
        )
      : FULL_SOURCE_CROP;
    const initial = normalizeCropRect(current, { width: 1, height: 1 });
    composition.crop = undefined;
    composition.width = Math.ceil(bounds.width);
    composition.height = Math.ceil(bounds.height);
    composition.runtimeCollections = [];
    composition.mediaCues = [];
    composition.layers = layers;
    for (const entry of entries) {
      const { layer, pose } = entry;
      const previewPose = {
        ...pose,
        opacity: 1,
        x: single ? 0 : pose.x - bounds.x,
        y: single ? 0 : pose.y - bounds.y,
        rotation: single ? 0 : pose.rotation,
      };
      layer.crop = undefined;
      layer.parentId = null;
      layer.clipChildren = false;
      layer.mask = null;
      layer.isVisible = true;
      layer.isGuide = false;
      layer.isMaskOnly = false;
      layer.loop = null;
      layer.motionPath = null;
      layer.lighting = null;
      layer.keyframes = layer.keyframes.map((key) => ({ ...key, transform: previewPose }));
      for (const property of TRANSFORM_ANIMATION_PROPERTIES)
        layer.animationTracks[property] = [createLayerPropertyKeyframe(0, previewPose[property])];
      for (const property of ['clipLeft', 'clipRight', 'clipTop', 'clipBottom'] as const)
        delete layer.animationTracks[property];
      if (single) layer.animationTracks.scale = [createLayerPropertyKeyframe(0, 1)];
    }
    return { project, entries, bounds, single, initial };
  }, [request]);

  useEffect(() => {
    if (!session) return;
    let active = true;
    void captureAgentPng({
      project: session.project,
      compositionId: request.compositionId,
      target: 'composition',
      frame: request.frame,
      maxDimension: 540,
      matte: 'checker',
      dataOverrides: useTestDataStore.getState().values,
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
  }, [session, request]);
  if (!session) return null;
  return (
    <>
      <CropDialog
        title={session.single ? `Crop ${session.entries[0]!.layer.name}` : 'Crop group'}
        value={session.initial}
        pixelSize={session.bounds}
        preview={preview || undefined}
        onClose={() => useLayerCropStore.getState().close()}
        onApply={(rect) => {
          try {
            const full = rect.x === 0 && rect.y === 0 && rect.width === 1 && rect.height === 1;
            const crops: Record<string, LayerCrop | undefined> = {};
            for (const entry of session.entries) {
              const [a, b, c, d, e, f] = entry.matrix;
              const determinant = a * d - b * c;
              crops[entry.layer.id] = full
                ? undefined
                : {
                    points: cropRectPoints(rect).map((point) => {
                      if (session.single) return point;
                      const x = session.bounds.x + point.x * session.bounds.width - e;
                      const y = session.bounds.y + point.y * session.bounds.height - f;
                      return {
                        x: (d * x - c * y) / determinant / entry.pose.width,
                        y: (-b * x + a * y) / determinant / entry.pose.height,
                      };
                    }),
                  };
            }
            runDiscreteHistoryStep(() => useProjectStore.getState().setLayerCrops(crops));
            useLayerCropStore.getState().close();
          } catch (cause) {
            setError(cause instanceof Error ? cause.message : String(cause));
          }
        }}
        errorMessage={error}
      />
    </>
  );
}
