/** Shader layers whose last update is not drawn yet, because the content loop is about to draw it. */
export const pendingShaderDraws = new Map<HTMLCanvasElement, () => void>();

/** For whoever copies the pixels of shader layers, such as an effect on the layer: draws what still waits. */
export function drawPendingShaders(root: Node): void {
  for (const [canvas, drawNow] of pendingShaderDraws) if (root.contains(canvas)) drawNow();
}

const sourceRevisions = new WeakMap<HTMLCanvasElement, number>();
/** A shader layer has a new image, mask or parameter that was not part of a playback frame. */
export function markShaderSourceChanged(canvas: HTMLCanvasElement): void {
  sourceRevisions.set(canvas, (sourceRevisions.get(canvas) ?? 0) + 1);
}
/** Changes with what a shader layer shows at one and the same time, so a copy of its pixels can tell it is old. */
export function shaderSourceRevision(canvas: HTMLCanvasElement): number | undefined {
  return sourceRevisions.get(canvas);
}
