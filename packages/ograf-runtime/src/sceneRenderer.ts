import type { Scene3dPaint } from '@ograf-editor/scene-model';
import type { Scene3dCue } from './scene3dPlayback';

export interface SceneRenderer {
  render(
    background: HTMLCanvasElement | null,
    width: number,
    height: number,
    sourceFrameMs: number,
    elapsedMs: number,
    value: Scene3dPaint,
    exit?: { entryMs: number; elapsedMs: number },
    cue?: Scene3dCue,
  ): HTMLCanvasElement;
  dispose(): void;
}

export interface SceneRendererModule {
  createScene3d(document: Document, value: Scene3dPaint): Promise<SceneRenderer>;
}

const loaders = new Map<string, () => Promise<unknown>>();

export function registerSceneRenderer(id: string, load: () => Promise<unknown>): void {
  loaders.set(id, load);
}

export async function createSceneRenderer(
  document: Document,
  paint: Scene3dPaint,
): Promise<SceneRenderer> {
  const load = loaders.get(paint.provider);
  if (!load) throw new Error(`3D scene renderer ${paint.provider} is not installed.`);
  const module = (await load()) as Partial<SceneRendererModule> | undefined;
  if (typeof module?.createScene3d !== 'function')
    throw new Error(`3D scene renderer ${paint.provider} has no createScene3d export.`);
  return module.createScene3d(document, paint);
}
