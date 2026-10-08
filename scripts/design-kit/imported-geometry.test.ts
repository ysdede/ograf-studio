import { expect, it } from 'vitest';
import {
  createProject,
  createLayerOfKind,
  createLayerKeyframe,
  createLayerPropertyKeyframe,
} from '../../packages/scene-model/src/factory';
import { migrateProject } from '../../packages/scene-model/src/migrations';
import { getLayerTransformAtFrame } from '../../packages/scene-model/src/layerAnimation';
import { compileDescriptor } from '../../packages/codegen/src/index';

it('separates normalized snapshot poses from exact fractional geometry tracks after editor migration', () => {
  const project = createProject();
  const layer = createLayerOfKind('rectangle');
  const widths = [
    [0, 1],
    [8, 907.5827923535187],
    [28, 1050],
    [40, 1047.563621482932],
    [46, 1],
  ] as const;
  const pose = {
    x: 96,
    y: 820,
    width: 1050,
    height: 156,
    rotation: 0,
    opacity: 1,
    transformOriginX: 0.5,
    transformOriginY: 0.5,
  };
  layer.keyframes = widths.map(([frame, width]) => {
    const key = createLayerKeyframe(frame, { ...pose, width });
    key.transform.width = width;
    return key;
  });
  layer.animationTracks.width = widths.map(([frame, width]) =>
    createLayerPropertyKeyframe(frame, width),
  );
  project.compositions[0]!.layers = [layer];
  const before = JSON.stringify(project);
  const migrated = migrateProject(structuredClone(project));
  const adopted = migrated.compositions[0]!.layers[0]!;
  expect(adopted.keyframes.find((k) => k.frame === 8)!.transform.width).toBe(908);
  expect(adopted.keyframes.find((k) => k.frame === 40)!.transform.width).toBe(1048);
  expect(adopted.animationTracks.width).toEqual(layer.animationTracks.width);
  for (let frame = 0; frame <= 46; frame++)
    expect(getLayerTransformAtFrame(adopted, frame)).toEqual(
      getLayerTransformAtFrame(layer, frame),
    );
  const descriptor = compileDescriptor(migrated.compositions[0]!);
  expect(descriptor.layers[0]!.animationTracks.width).toEqual(
    compileDescriptor(project.compositions[0]!).layers[0]!.animationTracks.width,
  );
  expect(JSON.stringify(project)).toBe(before);
});
