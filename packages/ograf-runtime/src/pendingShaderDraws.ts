/** Shader layers whose last update is not drawn yet, because the content loop is about to draw it. */
export const pendingShaderDraws = new Map<HTMLCanvasElement, () => void>();

/** For whoever copies the pixels of shader layers, such as an effect on the layer: draws what still waits. */
export function drawPendingShaders(root: Node): void {
  for (const [canvas, drawNow] of pendingShaderDraws) if (root.contains(canvas)) drawNow();
}
