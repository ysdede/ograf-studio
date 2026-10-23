import { toCanvas } from 'html-to-image';
import {
  effectEnabled,
  effectStackPadding,
  effectStackToCss,
  getElementMediaPaint,
  getEffectStack,
  type Element,
  type EffectBlendMode,
  type LayerEffect,
  type LayerEffects,
} from '@ograf-editor/scene-model';
import { createShaderRenderer, type ShaderRenderer } from './shaderRendering';
import { mediaFitRect } from './mediaPaintRendering';
import { CHART_RENDERED_EVENT } from './chartPresentation';
import {
  applyRevealToComposite,
  revealSourceSignature,
  REVEAL_CHANGED_EVENT,
} from './revealPresentation';

interface ShaderStage {
  canvas: HTMLCanvasElement;
  renderer: ShaderRenderer;
  source: string;
  scale: number;
  width: number;
  height: number;
  overlaysInput: boolean;
}

/** Generative shader output is an overlay; input-reading passes own their complete RGBA result. */
function shaderOutputOverlaysInput(source: string): boolean {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, ' ').replace(/\/\/[^\r\n]*/g, ' ');
  return !/\biChannel0\b|\biChannelResolution\b/.test(code);
}

// Canvases use DOM top-left orientation; captured bitmaps are pre-oriented for WebGL upload.
type ShaderEffectInput = HTMLCanvasElement | ImageBitmap;

/** WebGL-ready bitmaps need their Y conversion reversed before a Canvas2D effect or blend. */
function drawShaderEffectInput(context: CanvasRenderingContext2D, input: ShaderEffectInput): void {
  if (typeof ImageBitmap !== 'undefined' && input instanceof ImageBitmap) {
    context.save();
    context.translate(0, input.height);
    context.scale(1, -1);
    context.drawImage(input, 0, 0);
    context.restore();
  } else context.drawImage(input, 0, 0);
}

class ShaderEffectStackController {
  readonly host: HTMLElement;
  readonly output: HTMLCanvasElement;
  readonly originals = new Map<HTMLElement, string>();
  readonly shaders = new Map<string, ShaderStage>();
  effects: LayerEffects;
  elapsedMs = 0;
  requested = 0;
  completed = 0;
  busy = false;
  disposed = false;
  error: Error | null = null;
  baseCanvas: ShaderEffectInput | null = null;
  baseSignature = '';
  waiters: Array<{ revision: number; resolve: () => void }> = [];
  readonly onChartRendered = () => {
    if (!this.disposed) this.update(this.effects, this.elapsedMs);
  };
  readonly onRevealChanged = () => {
    if (this.disposed) return;
    applyRevealToComposite(this.host, this.output);
    this.update(this.effects, this.elapsedMs);
  };

  constructor(host: HTMLElement, effects: LayerEffects) {
    this.host = host;
    this.effects = effects;
    host.addEventListener?.(CHART_RENDERED_EVENT, this.onChartRendered);
    host.addEventListener?.(REVEAL_CHANGED_EVENT, this.onRevealChanged);
    this.output = host.ownerDocument.createElement('canvas');
    this.output.dataset.ografShaderEffectOutput = 'true';
    this.output.setAttribute('aria-hidden', 'true');
    Object.assign(this.output.style, {
      position: 'absolute',
      inset: '0',
      width: '100%',
      height: '100%',
      pointerEvents: 'none',
      zIndex: '2147483646',
    });
    host.appendChild(this.output);
    applyRevealToComposite(host, this.output);
  }

  contentChildren(): HTMLElement[] {
    return [...this.host.children].filter(
      (child) =>
        child !== this.output &&
        (child as HTMLElement).dataset.ografRuntimeAuxiliary !== 'true' &&
        (child as HTMLElement).dataset.ografEffectFilter !== 'true',
    ) as HTMLElement[];
  }

  showOriginals(): void {
    for (const child of this.contentChildren()) {
      if (!this.originals.has(child)) this.originals.set(child, child.style.opacity);
      child.style.opacity = this.originals.get(child) ?? '';
    }
  }

  hideOriginals(): void {
    for (const child of this.contentChildren()) {
      if (!this.originals.has(child)) this.originals.set(child, child.style.opacity);
      child.style.opacity = '0';
    }
  }

  size(): { width: number; height: number } {
    return {
      width: Math.max(
        1,
        Math.round(Number.parseFloat(this.host.style.width) || this.host.clientWidth || 1),
      ),
      height: Math.max(
        1,
        Math.round(Number.parseFloat(this.host.style.height) || this.host.clientHeight || 1),
      ),
    };
  }

  sourceSignature(width: number, height: number): string {
    const images = [...this.host.querySelectorAll('img')].map(
      (image) => image.currentSrc || image.src,
    );
    const dynamicCanvas = [...this.host.querySelectorAll('canvas')].some(
      (canvas) => canvas !== this.output && canvas.dataset.ografShaderEffectStage !== 'true',
    );
    const chartRevisions = [...this.host.querySelectorAll('canvas')]
      .filter((canvas) => canvas.dataset.ografChartCanvas === 'true')
      .map((canvas) => canvas.dataset.ografChartRevision ?? '0');
    return JSON.stringify([
      this.host.dataset.ografRenderedElement,
      width,
      height,
      images,
      dynamicCanvas ? this.elapsedMs : null,
      chartRevisions,
      revealSourceSignature(this.host),
    ]);
  }

  async captureHost(width: number, height: number): Promise<ShaderEffectInput> {
    const media = [...this.host.querySelectorAll<HTMLCanvasElement>('canvas')].find(
      (canvas) => canvas.dataset.ografMediaCanvas === 'true',
    );
    const options = {
      width,
      height,
      canvasWidth: width,
      canvasHeight: height,
      pixelRatio: 1,
      cacheBust: false,
      style: {
        transform: 'none',
        transformOrigin: '0 0',
        opacity: '1',
        filter: 'none',
        mixBlendMode: 'normal',
      },
      filter: (node: HTMLElement) => {
        const dataset = node.dataset;
        return (
          !dataset ||
          (dataset.ografShaderEffectOutput !== 'true' && dataset.ografEffectFilter !== 'true')
        );
      },
    };
    if (!media) return toCanvas(this.host, options);
    const video = [...this.host.querySelectorAll<HTMLVideoElement>('video')].find(
      (candidate) =>
        candidate.dataset.ografMediaClip === 'true' &&
        candidate.readyState >= 2 &&
        candidate.videoWidth > 0 &&
        candidate.videoHeight > 0,
    );
    const serialized = this.host.dataset.ografRenderedElement;
    const paint = serialized ? getElementMediaPaint(JSON.parse(serialized) as Element) : undefined;
    const fit = paint?.fit ?? media.dataset.ografMediaFit;
    const positionX = paint?.positionX ?? Number(media.dataset.ografMediaPositionX);
    const positionY = paint?.positionY ?? Number(media.dataset.ografMediaPositionY);
    if (
      video &&
      (fit === 'cover' || fit === 'contain' || fit === 'fill') &&
      Number.isFinite(positionX) &&
      Number.isFinite(positionY)
    ) {
      const source = this.canvas(width, height);
      const context = source.getContext('2d');
      if (!context) throw new Error('Shader effect video input requires Canvas 2D support.');
      const rect = mediaFitRect(
        { width: video.videoWidth, height: video.videoHeight },
        { width, height },
        fit,
        positionX,
        positionY,
      );
      context.drawImage(video, rect.x, rect.y, rect.width, rect.height);
      return source;
    }
    // The Media renderer has already flattened native geometry/alpha into this canvas. Supplying
    // it directly avoids both html-to-image's live-canvas omission and Chromium's unreliable
    // canvas-to-canvas-to-WebGL upload path.
    if (typeof createImageBitmap === 'undefined') return media;
    // WebGL ignores UNPACK_FLIP_Y/PREMULTIPLY/COLORSPACE for ImageBitmap sources. Bake the
    // same conversion as ordinary DOM texture uploads into the captured frame instead.
    return createImageBitmap(media, {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
  }

  async captureBase(): Promise<ShaderEffectInput> {
    const { width, height } = this.size();
    const padding = effectStackPadding(this.effects);
    const signature = `${this.sourceSignature(width, height)}:${padding}`;
    if (this.baseCanvas && signature === this.baseSignature) return this.baseCanvas;
    this.showOriginals();
    this.output.style.display = 'none';
    try {
      const captured = await this.captureHost(width, height);
      const isBitmap = typeof ImageBitmap !== 'undefined' && captured instanceof ImageBitmap;
      if (padding > 0 && !isBitmap) {
        if (typeof ImageBitmap !== 'undefined' && this.baseCanvas instanceof ImageBitmap)
          this.baseCanvas.close();
        const padded = this.canvas(width + padding * 2, height + padding * 2);
        padded.getContext('2d')?.drawImage(captured, padding, padding);
        this.baseCanvas = padded;
        Object.assign(this.output.style, {
          left: `${-padding}px`,
          top: `${-padding}px`,
          width: `calc(100% + ${padding * 2}px)`,
          height: `calc(100% + ${padding * 2}px)`,
        });
      } else {
        if (
          typeof ImageBitmap !== 'undefined' &&
          this.baseCanvas instanceof ImageBitmap &&
          this.baseCanvas !== captured
        )
          this.baseCanvas.close();
        this.baseCanvas = captured;
        Object.assign(this.output.style, { left: '0', top: '0', width: '100%', height: '100%' });
      }
      applyRevealToComposite(this.host, this.output);
      this.baseSignature = signature;
      return this.baseCanvas;
    } finally {
      this.hideOriginals();
      this.output.style.display = 'block';
    }
  }

  canvas(width: number, height: number): HTMLCanvasElement {
    const canvas = this.host.ownerDocument.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.dataset.ografShaderEffectStage = 'true';
    return canvas;
  }

  blendMode(mode: EffectBlendMode): GlobalCompositeOperation {
    if (mode === 'add') return 'lighter';
    return mode === 'normal' ? 'source-over' : mode;
  }

  applyCanvasEffect(input: ShaderEffectInput, effect: LayerEffect): HTMLCanvasElement {
    const processed = this.canvas(input.width, input.height);
    const processedContext = processed.getContext('2d');
    if (!processedContext) throw new Error('Effect stack requires Canvas 2D support.');
    processedContext.filter = effectStackToCss({
      ...this.effects,
      stack: [{ ...effect, blendMode: 'normal', blendOpacity: 1 }],
    });
    drawShaderEffectInput(processedContext, input);
    const opacity = effect.blendOpacity ?? 1;
    const mode = effect.blendMode ?? 'normal';
    if (mode === 'normal' && opacity === 1) return processed;
    const output = this.canvas(input.width, input.height);
    const context = output.getContext('2d');
    if (!context) throw new Error('Effect stack requires Canvas 2D support.');
    drawShaderEffectInput(context, input);
    context.globalAlpha = opacity;
    context.globalCompositeOperation = this.blendMode(mode);
    context.drawImage(processed, 0, 0);
    return output;
  }

  async applyShaderEffect(
    input: ShaderEffectInput,
    effect: LayerEffect,
    mediaOverlay = false,
  ): Promise<HTMLCanvasElement> {
    if (!effect.shader) throw new Error(`${effect.name} has no shader source.`);
    let stage = this.shaders.get(effect.id);
    if (
      !stage ||
      stage.source !== effect.shader.fragmentSource ||
      stage.scale !== effect.shader.resolutionScale ||
      stage.width !== input.width ||
      stage.height !== input.height
    ) {
      stage?.renderer.dispose();
      const canvas = this.canvas(input.width, input.height);
      const renderer = createShaderRenderer(
        canvas,
        effect.shader,
        { width: input.width, height: input.height },
        () => {},
        false,
        { blendMode: 'normal', blendOpacity: 1 },
      );
      stage = {
        canvas,
        renderer,
        source: effect.shader.fragmentSource,
        scale: effect.shader.resolutionScale,
        width: input.width,
        height: input.height,
        overlaysInput: shaderOutputOverlaysInput(effect.shader.fragmentSource),
      };
      this.shaders.set(effect.id, stage);
    } else {
      stage.renderer.updateParameters(effect.shader);
      stage.renderer.setEffectBlend({ blendMode: 'normal', blendOpacity: 1 });
    }
    stage.renderer.setInput(input);
    stage.renderer.render(this.elapsedMs);
    await stage.renderer.ready();
    if (mediaOverlay) return stage.canvas;
    const mode = effect.blendMode ?? 'normal';
    const opacity = effect.blendOpacity ?? 1;
    const blended = this.canvas(input.width, input.height);
    const context = blended.getContext('2d');
    if (!context) throw new Error('Shader effect blending requires Canvas 2D support.');
    if (mode === 'normal' && stage.overlaysInput) {
      drawShaderEffectInput(context, input);
      context.globalAlpha = opacity;
      // Alpha from a transparent procedural shader controls its contribution, not whether the
      // underlying artwork exists. Atop preserves the input's coverage without squaring alpha.
      context.globalCompositeOperation = 'source-atop';
      context.drawImage(stage.canvas, 0, 0);
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-over';
      return blended;
    }
    if (mode === 'normal' && opacity === 1) {
      context.drawImage(stage.canvas, 0, 0);
    } else {
      drawShaderEffectInput(context, input);
      context.globalAlpha = opacity;
      context.globalCompositeOperation = this.blendMode(mode);
      context.drawImage(stage.canvas, 0, 0);
      context.globalAlpha = 1;
      context.globalCompositeOperation = 'source-over';
    }
    // A post-process may recolor pixels but must not expand a Media-painted object's native alpha.
    context.globalCompositeOperation = 'destination-in';
    drawShaderEffectInput(context, input);
    context.globalCompositeOperation = 'source-over';
    return blended;
  }

  async render(): Promise<void> {
    let result = await this.captureBase();
    const mediaOverlay = [...this.host.querySelectorAll<HTMLCanvasElement>('canvas')].some(
      (canvas) => canvas.dataset.ografMediaCanvas === 'true',
    );
    let overlayEffect: LayerEffect | undefined;
    const liveShaderIds = new Set<string>();
    for (const effect of getEffectStack(this.effects)) {
      if (!effectEnabled(effect, this.effects) || effect.blendOpacity === 0) continue;
      if (effect.type === 'shader') {
        liveShaderIds.add(effect.id);
        result = await this.applyShaderEffect(result, effect, mediaOverlay);
        if (mediaOverlay) overlayEffect = effect;
      } else {
        const css = effectStackToCss({
          ...this.effects,
          stack: [{ ...effect, blendMode: 'normal', blendOpacity: 1 }],
        });
        if (
          css === 'none' &&
          (effect.blendMode ?? 'normal') === 'normal' &&
          (effect.blendOpacity ?? 1) === 1
        )
          continue;
        result = this.applyCanvasEffect(result, effect);
      }
    }
    for (const [id, stage] of this.shaders) {
      if (liveShaderIds.has(id)) continue;
      stage.renderer.dispose();
      this.shaders.delete(id);
    }
    // Dynamic inputs (Media, Lottie, shader paints) may request another frame while html-to-image
    // is still flattening this one. Commit the latest completed frame instead of starving the
    // output forever; run() immediately follows with the newest queued revision.
    if (this.disposed) return;
    if (this.output.width !== result.width) this.output.width = result.width;
    if (this.output.height !== result.height) this.output.height = result.height;
    const context = this.output.getContext('2d');
    if (!context) throw new Error('Shader effect output requires Canvas 2D support.');
    context.clearRect(0, 0, this.output.width, this.output.height);
    context.drawImage(result, 0, 0);
    applyRevealToComposite(this.host, this.output);
    if (mediaOverlay && overlayEffect) {
      this.showOriginals();
      this.output.style.mixBlendMode =
        overlayEffect.blendMode === 'add' ? 'screen' : (overlayEffect.blendMode ?? 'normal');
      this.output.style.opacity = String(overlayEffect.blendOpacity ?? 1);
    } else {
      this.output.style.mixBlendMode = 'normal';
      this.output.style.opacity = '1';
    }
    delete this.host.dataset.ografEffectError;
    this.error = null;
  }

  settle(): void {
    this.waiters = this.waiters.filter((waiter) => {
      if (this.error || this.disposed || waiter.revision <= this.completed) {
        waiter.resolve();
        return false;
      }
      return true;
    });
  }

  run(): void {
    if (this.busy || this.disposed) return;
    const revision = this.requested;
    this.busy = true;
    void this.render()
      .catch((cause: unknown) => {
        this.error = cause instanceof Error ? cause : new Error(String(cause));
        this.host.dataset.ografEffectError = this.error.message;
        this.showOriginals();
        this.output.style.display = 'none';
      })
      .finally(() => {
        this.completed = Math.max(this.completed, revision);
        this.busy = false;
        this.settle();
        if (this.completed < this.requested) this.run();
      });
  }

  update(effects: LayerEffects, elapsedMs: number): void {
    this.effects = effects;
    this.elapsedMs = elapsedMs;
    this.requested += 1;
    this.run();
  }

  ready(): Promise<void> {
    if (this.error) return Promise.reject(this.error);
    if (this.completed >= this.requested) return Promise.resolve();
    return new Promise<void>((resolve) =>
      this.waiters.push({ revision: this.requested, resolve }),
    ).then(() => {
      if (this.error) throw this.error;
    });
  }

  async completeFrame(): Promise<void> {
    const deadline = Date.now() + 30_000;
    const timeout = new Error('Shader effect frame did not settle within 30000 ms.');
    let expired = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const complete = async () => {
      let revision: number;
      do {
        if (expired || Date.now() >= deadline) throw timeout;
        await this.ready();
        if (expired || Date.now() >= deadline) throw timeout;
        if (this.disposed)
          throw new Error('Shader effect stack was disposed before frame completion.');
        revision = this.requested;
        // Effect renderers are owned by this controller, not by mountedShaders. Keep fences out of
        // render()/run(): only explicit readiness/capture boundaries complete submitted pixels.
        await Promise.all(
          [...this.shaders.values()].map((stage) => stage.renderer.completeFrame()),
        );
        if (expired || Date.now() >= deadline) throw timeout;
        if (this.disposed)
          throw new Error('Shader effect stack was disposed before frame completion.');
        // Inputs may invalidate the output while the GPU wait yields. Follow those revisions, but
        // bound the whole boundary so continuous realtime input cannot starve an exact capture.
      } while (this.requested !== revision);
    };
    try {
      await Promise.race([
        complete(),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            expired = true;
            reject(timeout);
          }, 30_000);
        }),
      ]);
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
  }

  dispose(): void {
    this.disposed = true;
    this.host.removeEventListener?.(CHART_RENDERED_EVENT, this.onChartRendered);
    this.host.removeEventListener?.(REVEAL_CHANGED_EVENT, this.onRevealChanged);
    for (const stage of this.shaders.values()) stage.renderer.dispose();
    this.shaders.clear();
    if (typeof ImageBitmap !== 'undefined' && this.baseCanvas instanceof ImageBitmap)
      this.baseCanvas.close();
    this.baseCanvas = null;
    this.showOriginals();
    this.output.remove();
    this.settle();
  }
}

const shaderStacks = new WeakMap<HTMLElement, ShaderEffectStackController>();

export function applyShaderEffectStack(
  host: HTMLElement,
  effects: LayerEffects,
  elapsedMs: number,
): void {
  let controller = shaderStacks.get(host);
  if (!controller) {
    controller = new ShaderEffectStackController(host, effects);
    shaderStacks.set(host, controller);
  }
  controller.update(effects, elapsedMs);
}

export function removeShaderEffectStack(host: HTMLElement): void {
  const controller = shaderStacks.get(host);
  if (!controller) return;
  controller.dispose();
  shaderStacks.delete(host);
}

export async function waitForShaderEffectStacksReady(root: ParentNode): Promise<void> {
  const controllers = [root, ...root.querySelectorAll<HTMLElement>('*')].flatMap((element) => {
    const controller = shaderStacks.get(element as HTMLElement);
    return controller ? [controller] : [];
  });
  await Promise.all(controllers.map((controller) => controller.completeFrame()));
}
