import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addEffect,
  createChartElement,
  createRendererPluginSnapshot,
  createLayerOfKind,
  createMediaPaint,
  createShaderPaint,
} from '@ograf-editor/scene-model';

const mocks = vi.hoisted(() => ({
  toCanvas: vi.fn(),
  createRenderer: vi.fn(),
}));
vi.mock('html-to-image', () => ({ toCanvas: mocks.toCanvas }));
vi.mock('./shaderRendering', () => ({ createShaderRenderer: mocks.createRenderer }));

import {
  applyLayerEffectsFilter,
  disposeLayerEffects,
  waitForLayerEffectsReady,
} from './effectCompositing';
import {
  disposeChart,
  mountChart,
  renderChartAnimationAtFrame,
  waitForChartsReady,
} from './chartRendering';
import { applyRevealClip } from './loopRendering';

class Node extends EventTarget {
  style: Record<string, string> = {};
  className = '';
  dataset: Record<string, string> = {};
  children: Node[] = [];
  parentNode: Node | null = null;
  clientWidth = 100;
  clientHeight = 60;
  currentSrc = '';
  src = '';
  ownerDocument!: { createElement: (tag: string) => Node; createElementNS: () => Node };
  get firstElementChild(): Node | null {
    return this.children[0] ?? null;
  }
  override dispatchEvent(event: Event): boolean {
    const result = super.dispatchEvent(event);
    if (event.bubbles) this.parentNode?.dispatchEvent(event);
    return result;
  }
  setAttribute() {}
  appendChild(node: Node) {
    node.remove();
    this.children.push(node);
    node.parentNode = this;
    return node;
  }
  remove() {
    if (this.parentNode)
      this.parentNode.children = this.parentNode.children.filter((node) => node !== this);
    this.parentNode = null;
  }
  querySelectorAll(selector: string): Node[] {
    const descendants = this.children.flatMap((child) => [child, ...child.querySelectorAll('*')]);
    if (selector === '*') return descendants;
    if (selector === 'img') return descendants.filter((node) => node.dataset.kind === 'img');
    if (selector === 'canvas') return descendants.filter((node) => node.dataset.kind === 'canvas');
    if (selector === 'video') return descendants.filter((node) => node.dataset.kind === 'video');
    return [];
  }
}

class Canvas extends Node {
  width = 0;
  height = 0;
  compositeOperations: string[] = [];
  drawStates: Array<{ input: unknown; opacity: number; operation: string }> = [];
  context = {
    filter: 'none',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    drawImage: vi.fn((...args: unknown[]) => {
      this.drawStates.push({
        input: args[0],
        opacity: this.context.globalAlpha,
        operation: this.context.globalCompositeOperation,
      });
    }),
    clearRect: vi.fn(),
  };
  constructor() {
    super();
    this.dataset.kind = 'canvas';
    let operation = 'source-over';
    Object.defineProperty(this.context, 'globalCompositeOperation', {
      get: () => operation,
      set: (value: string) => {
        operation = value;
        this.compositeOperations.push(value);
      },
    });
  }
  getContext() {
    return this.context;
  }
}

class Bitmap {
  width = 100;
  height = 60;
  close = vi.fn();
}

function fixture() {
  const document = {
    createElement: (tag: string) => {
      const node = tag === 'canvas' ? new Canvas() : new Node();
      node.ownerDocument = document;
      return node;
    },
    createElementNS: () => {
      const node = new Node();
      node.ownerDocument = document;
      return node;
    },
  };
  const host = new Node();
  host.ownerDocument = document;
  host.style.width = '100px';
  host.style.height = '60px';
  const content = new Node();
  content.className = 'layer-content-host';
  content.ownerDocument = document;
  host.appendChild(content);
  const base = document.createElement('canvas') as Canvas;
  base.width = 100;
  base.height = 60;
  mocks.toCanvas.mockResolvedValue(base);
  return { host, content, base };
}

function mediaFixture() {
  const fixtureNodes = fixture();
  const media = fixtureNodes.host.ownerDocument.createElement('canvas') as Canvas;
  media.width = 100;
  media.height = 60;
  media.dataset.ografMediaCanvas = 'true';
  fixtureNodes.content.appendChild(media);
  return { ...fixtureNodes, media };
}

function expectBitmapDraw(context: Canvas['context'], bitmap: Bitmap, expectedDraws = 1) {
  expect(context.save).toHaveBeenCalledTimes(expectedDraws);
  expect(context.translate).toHaveBeenCalledWith(0, bitmap.height);
  expect(context.translate).toHaveBeenCalledTimes(expectedDraws);
  expect(context.scale).toHaveBeenCalledWith(1, -1);
  expect(context.scale).toHaveBeenCalledTimes(expectedDraws);
  expect(context.drawImage).toHaveBeenCalledWith(bitmap, 0, 0);
  expect(context.restore).toHaveBeenCalledTimes(expectedDraws);
  const bitmapDraws = context.drawImage.mock.calls.flatMap(([input], index) =>
    input === bitmap ? [index] : [],
  );
  expect(bitmapDraws).toHaveLength(expectedDraws);
  for (const [call, drawIndex] of bitmapDraws.entries()) {
    expect(context.save.mock.invocationCallOrder[call]).toBeLessThan(
      context.translate.mock.invocationCallOrder[call]!,
    );
    expect(context.translate.mock.invocationCallOrder[call]).toBeLessThan(
      context.scale.mock.invocationCallOrder[call]!,
    );
    expect(context.scale.mock.invocationCallOrder[call]).toBeLessThan(
      context.drawImage.mock.invocationCallOrder[drawIndex]!,
    );
    expect(context.drawImage.mock.invocationCallOrder[drawIndex]).toBeLessThan(
      context.restore.mock.invocationCallOrder[call]!,
    );
  }
}

beforeEach(() => {
  vi.stubGlobal('HTMLElement', Node);
  mocks.toCanvas.mockReset();
  mocks.createRenderer.mockReset();
  mocks.createRenderer.mockImplementation(() => ({
    setInput: vi.fn(),
    setEffectBlend: vi.fn(),
    updateParameters: vi.fn(),
    render: vi.fn(),
    ready: vi.fn(async () => {}),
    completeFrame: vi.fn(async () => {}),
    dispose: vi.fn(),
  }));
});
afterEach(() => vi.unstubAllGlobals());

describe('shader effect compositing', () => {
  it('keeps realtime effects fence-free and completes their GPU work only at explicit readiness', async () => {
    const { host } = fixture();
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'screen' });
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await vi.waitFor(() => expect(mocks.createRenderer).toHaveBeenCalledOnce());
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    expect(renderer.render).toHaveBeenCalled();
    expect(renderer.completeFrame).not.toHaveBeenCalled();
    let resolveGpu!: () => void;
    renderer.completeFrame.mockReturnValueOnce(
      new Promise<void>((resolve) => {
        resolveGpu = resolve;
      }),
    );
    let settled = false;
    const readiness = waitForLayerEffectsReady(host as unknown as HTMLElement).then(() => {
      settled = true;
    });
    await vi.waitFor(() => expect(renderer.completeFrame).toHaveBeenCalledOnce());
    expect(settled).toBe(false);
    resolveGpu();
    await readiness;
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 600);
    await vi.waitFor(() => expect(renderer.render).toHaveBeenLastCalledWith(600));
    expect(renderer.completeFrame).toHaveBeenCalledOnce();
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    expect(renderer.completeFrame).toHaveBeenCalledTimes(2);
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it('rejects explicit effect readiness when the GPU completion fails', async () => {
    const { host } = fixture();
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'screen' });
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await vi.waitFor(() => expect(mocks.createRenderer).toHaveBeenCalledOnce());
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    renderer.completeFrame.mockRejectedValue(new Error('Shader GPU completion wait failed.'));
    await expect(waitForLayerEffectsReady(host as unknown as HTMLElement)).rejects.toThrow(
      'GPU completion wait failed',
    );
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it('awaits a newer effect request arriving during explicit GPU completion', async () => {
    const { host } = fixture();
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'screen' });
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await vi.waitFor(() => expect(mocks.createRenderer).toHaveBeenCalledOnce());
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    let finishFirst!: () => void;
    let finishLatest!: () => void;
    renderer.completeFrame
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishLatest = resolve;
        }),
      );
    let settled = false;
    const readiness = waitForLayerEffectsReady(host as unknown as HTMLElement).then(() => {
      settled = true;
    });
    await vi.waitFor(() => expect(renderer.completeFrame).toHaveBeenCalledOnce());
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 900);
    finishFirst();
    await vi.waitFor(() => expect(renderer.completeFrame).toHaveBeenCalledTimes(2));
    expect(renderer.render).toHaveBeenLastCalledWith(900);
    expect(settled).toBe(false);
    finishLatest();
    await readiness;
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it('bounds the total completion wait while newer effect frames keep arriving', async () => {
    const { host } = fixture();
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'screen' });
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await vi.waitFor(() => expect(mocks.createRenderer).toHaveBeenCalledOnce());
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    let finishFirst!: () => void;
    let finishLatest!: () => void;
    renderer.completeFrame
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishFirst = resolve;
        }),
      )
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          finishLatest = resolve;
        }),
      );
    vi.useFakeTimers();
    try {
      const readiness = expect(
        waitForLayerEffectsReady(host as unknown as HTMLElement),
      ).rejects.toThrow('30000 ms');
      await vi.advanceTimersByTimeAsync(20_000);
      expect(renderer.completeFrame).toHaveBeenCalledOnce();
      applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 900);
      finishFirst();
      await vi.advanceTimersByTimeAsync(0);
      expect(renderer.completeFrame).toHaveBeenCalledTimes(2);
      await vi.advanceTimersByTimeAsync(10_001);
      await readiness;
      finishLatest();
      await vi.advanceTimersByTimeAsync(0);
    } finally {
      disposeLayerEffects(host as unknown as HTMLElement);
      vi.useRealTimers();
    }
  });

  it.each([1, 0.5])(
    'composites a transparent generated shader over the incoming image at Normal opacity %s',
    async (blendOpacity) => {
      const { host, content } = fixture();
      const layer = createLayerOfKind('image');
      layer.effects.stack = [];
      addEffect(layer, 'shader', {
        blendMode: 'normal',
        blendOpacity,
        shader: createShaderPaint({
          fragmentSource:
            'void mainImage(out vec4 color, in vec2 fragCoord) { color = vec4(1.0, 0.5, 0.0, 0.25); }',
        }),
      });

      applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);

      const renderer = mocks.createRenderer.mock.results[0]!.value;
      const input = renderer.setInput.mock.calls[0]![0] as Canvas;
      const shaderOutput = mocks.createRenderer.mock.calls[0]![0] as Canvas;
      const output = host.children.find(
        (node) => node.dataset.ografShaderEffectOutput === 'true',
      ) as Canvas;
      const blended = output.context.drawImage.mock.calls[0]![0] as Canvas;
      expect(blended.drawStates).toEqual([
        { input, opacity: 1, operation: 'source-over' },
        { input: shaderOutput, opacity: blendOpacity, operation: 'source-atop' },
      ]);
      // source-atop preserves the incoming coverage, including partially transparent edges.
      // Applying destination-in again would multiply that alpha a second time.
      expect(blended.compositeOperations).not.toContain('destination-in');
      expect(blended.context.globalCompositeOperation).toBe('source-over');
      expect(blended.context.globalAlpha).toBe(1);
      expect(content.style.opacity).toBe('0');
      expect(output.style.mixBlendMode).toBe('normal');
      expect(output.style.opacity).toBe('1');
      disposeLayerEffects(host as unknown as HTMLElement);
    },
  );

  it('keeps the incoming image when a generated Normal shader is fully transparent', async () => {
    const { host } = fixture();
    const layer = createLayerOfKind('image');
    layer.effects.stack = [];
    addEffect(layer, 'shader', {
      blendMode: 'normal',
      shader: createShaderPaint({
        fragmentSource: 'void mainImage(out vec4 color, in vec2 fragCoord) { color = vec4(0.0); }',
      }),
    });

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);

    const renderer = mocks.createRenderer.mock.results[0]!.value;
    const input = renderer.setInput.mock.calls[0]![0] as Canvas;
    const shaderOutput = mocks.createRenderer.mock.calls[0]![0] as Canvas;
    const output = host.children.find(
      (node) => node.dataset.ografShaderEffectOutput === 'true',
    ) as Canvas;
    const blended = output.context.drawImage.mock.calls[0]![0] as Canvas;
    expect(blended.drawStates).toEqual([
      { input, opacity: 1, operation: 'source-over' },
      { input: shaderOutput, opacity: 1, operation: 'source-atop' },
    ]);
    expect(blended.compositeOperations).not.toContain('destination-in');
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it('ignores input-channel identifiers in comments when identifying generated overlays', async () => {
    const { host } = fixture();
    const layer = createLayerOfKind('image');
    layer.effects.stack = [];
    addEffect(layer, 'shader', {
      blendMode: 'normal',
      shader: createShaderPaint({
        fragmentSource: `// No iChannel0 input is required for this overlay.
          /* iChannelResolution is not sampled either. */
          void mainImage(out vec4 color, in vec2 fragCoord) { color = vec4(0.7, 0.2, 0.0, 0.4); }`,
      }),
    });

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);

    const input = mocks.createRenderer.mock.results[0]!.value.setInput.mock.calls[0]![0] as Canvas;
    const output = host.children.find(
      (node) => node.dataset.ografShaderEffectOutput === 'true',
    ) as Canvas;
    const blended = output.context.drawImage.mock.calls[0]![0] as Canvas;
    expect(blended.drawStates[0]).toEqual({ input, opacity: 1, operation: 'source-over' });
    expect(blended.drawStates[1]!.operation).toBe('source-atop');
    expect(blended.compositeOperations).not.toContain('destination-in');
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it.each([
    {
      name: 'iChannel0',
      fragmentSource:
        'void mainImage(out vec4 color, in vec2 fragCoord) { color = texture(iChannel0, fragCoord / iResolution.xy); color.a = 0.0; }',
    },
    {
      name: 'iChannelResolution',
      fragmentSource:
        'void mainImage(out vec4 color, in vec2 fragCoord) { color = vec4(fragCoord / iChannelResolution[0].xy, 0.0, 0.0); }',
    },
  ])(
    'keeps Normal post-process replacement for a shader using $name',
    async ({ fragmentSource }) => {
      const { host } = fixture();
      const layer = createLayerOfKind('image');
      layer.effects.stack = [];
      addEffect(layer, 'shader', {
        blendMode: 'normal',
        shader: createShaderPaint({ fragmentSource }),
      });

      applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);

      const input = mocks.createRenderer.mock.results[0]!.value.setInput.mock
        .calls[0]![0] as Canvas;
      const shaderOutput = mocks.createRenderer.mock.calls[0]![0] as Canvas;
      const output = host.children.find(
        (node) => node.dataset.ografShaderEffectOutput === 'true',
      ) as Canvas;
      const blended = output.context.drawImage.mock.calls[0]![0] as Canvas;
      expect(blended.drawStates).toEqual([
        { input: shaderOutput, opacity: 1, operation: 'source-over' },
        { input, opacity: 1, operation: 'destination-in' },
      ]);
      expect(blended.compositeOperations).not.toContain('source-atop');
      expect(blended.context.globalCompositeOperation).toBe('source-over');
      disposeLayerEffects(host as unknown as HTMLElement);
    },
  );

  it('creates WebGL-oriented Media bitmaps before supplying live input to a shader', async () => {
    const { host, media } = mediaFixture();
    const bitmap = new Bitmap();
    const createBitmap = vi.fn().mockResolvedValue(bitmap);
    vi.stubGlobal('ImageBitmap', Bitmap);
    vi.stubGlobal('createImageBitmap', createBitmap);
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'normal' });

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);

    expect(createBitmap).toHaveBeenCalledWith(media, {
      imageOrientation: 'flipY',
      premultiplyAlpha: 'none',
      colorSpaceConversion: 'none',
    });
    expect(mocks.toCanvas).not.toHaveBeenCalled();
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    expect(renderer.setInput).toHaveBeenCalledWith(bitmap);
    const output = host.children.find(
      (node) => node.dataset.ografShaderEffectOutput === 'true',
    ) as Canvas;
    expect(output.context.translate).not.toHaveBeenCalled();
    expect(output.context.scale).not.toHaveBeenCalled();
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it.each(['normal', 'screen'] as const)(
    'restores Media bitmap orientation for a %s Canvas 2D filter before a shader',
    async (blendMode) => {
      const { host } = mediaFixture();
      const bitmap = new Bitmap();
      vi.stubGlobal('ImageBitmap', Bitmap);
      vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
      const layer = createLayerOfKind('rectangle');
      layer.effects.stack = [];
      addEffect(layer, 'brightness', {
        blendMode,
        blendOpacity: blendMode === 'normal' ? 1 : 0.6,
        params: { amount: 1.2 },
      });
      addEffect(layer, 'shader', { blendMode: 'normal' });

      applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);

      const renderer = mocks.createRenderer.mock.results[0]!.value;
      const shaderInput = renderer.setInput.mock.calls[0]![0] as Canvas;
      expect(shaderInput).toBeInstanceOf(Canvas);
      const filtered =
        blendMode === 'normal'
          ? shaderInput
          : (shaderInput.context.drawImage.mock.calls[1]![0] as Canvas);
      expect(filtered.context.filter).toBe('brightness(1.2)');
      expectBitmapDraw(filtered.context, bitmap);
      if (blendMode !== 'normal') expectBitmapDraw(shaderInput.context, bitmap);
      disposeLayerEffects(host as unknown as HTMLElement);
    },
  );

  it('passes a flipped Media bitmap only to the first shader and upright Canvas output to the next', async () => {
    const { host } = mediaFixture();
    const bitmap = new Bitmap();
    vi.stubGlobal('ImageBitmap', Bitmap);
    vi.stubGlobal('createImageBitmap', vi.fn().mockResolvedValue(bitmap));
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'normal' });
    addEffect(layer, 'shader', { blendMode: 'screen', blendOpacity: 0.6 });

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);

    expect(mocks.createRenderer).toHaveBeenCalledTimes(2);
    const firstRenderer = mocks.createRenderer.mock.results[0]!.value;
    const secondRenderer = mocks.createRenderer.mock.results[1]!.value;
    const firstOutput = mocks.createRenderer.mock.calls[0]![0] as Canvas;
    expect(firstRenderer.setInput).toHaveBeenCalledWith(bitmap);
    expect(secondRenderer.setInput).toHaveBeenCalledWith(firstOutput);
    expect(firstOutput.context.scale).not.toHaveBeenCalled();
    expect(firstOutput.context.translate).not.toHaveBeenCalled();
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it.each(['normal', 'screen'] as const)(
    'keeps captured Media input upright for %s shader blending and alpha masking after the live canvas is replaced',
    async (blendMode) => {
      const { host, media } = mediaFixture();
      const bitmap = new Bitmap();
      vi.stubGlobal('ImageBitmap', Bitmap);
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(async () => {
          // Source replacement may occur while the asynchronous Media capture is in flight.
          media.remove();
          return bitmap;
        }),
      );
      const layer = createLayerOfKind('rectangle');
      layer.effects.stack = [];
      addEffect(layer, 'shader', {
        blendMode,
        blendOpacity: blendMode === 'normal' ? 1 : 0.6,
      });

      applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);

      const renderer = mocks.createRenderer.mock.results[0]!.value;
      expect(renderer.setInput).toHaveBeenCalledWith(bitmap);
      const output = host.children.find(
        (node) => node.dataset.ografShaderEffectOutput === 'true',
      ) as Canvas;
      const blended = output.context.drawImage.mock.calls[0]![0] as Canvas;
      expectBitmapDraw(blended.context, bitmap, blendMode === 'normal' ? 1 : 2);
      expect(blended.context.globalCompositeOperation).toBe('source-over');
      expect(blended.context.globalAlpha).toBe(1);
      disposeLayerEffects(host as unknown as HTMLElement);
    },
  );

  it('retains the unflipped Canvas input fallback when ImageBitmap creation is unavailable', async () => {
    const { host, media } = mediaFixture();
    vi.stubGlobal('ImageBitmap', Bitmap);
    vi.stubGlobal('createImageBitmap', undefined);
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'normal' });

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);

    const renderer = mocks.createRenderer.mock.results[0]!.value;
    const shaderInput = renderer.setInput.mock.calls[0]![0] as Canvas;
    expect(shaderInput).toBeInstanceOf(Canvas);
    expect(shaderInput.context.drawImage).toHaveBeenCalledWith(media, 1, 1);
    expect(shaderInput.context.scale).not.toHaveBeenCalled();
    expect(shaderInput.context.translate).not.toHaveBeenCalled();
    expect(mocks.toCanvas).not.toHaveBeenCalled();
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it('reuses held Media bitmaps and closes each one once after replacement or disposal', async () => {
    const { host } = mediaFixture();
    const firstBitmap = new Bitmap();
    const nextBitmap = new Bitmap();
    const createBitmap = vi
      .fn()
      .mockResolvedValueOnce(firstBitmap)
      .mockResolvedValueOnce(nextBitmap);
    vi.stubGlobal('ImageBitmap', Bitmap);
    vi.stubGlobal('createImageBitmap', createBitmap);
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'normal' });

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    expect(createBitmap).toHaveBeenCalledOnce();
    expect(firstBitmap.close).not.toHaveBeenCalled();
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 16);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    expect(createBitmap).toHaveBeenCalledTimes(2);
    expect(firstBitmap.close).toHaveBeenCalledOnce();
    expect(nextBitmap.close).not.toHaveBeenCalled();
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    expect(renderer.setInput.mock.calls.map(([input]: [Bitmap]) => input)).toEqual([
      firstBitmap,
      firstBitmap,
      nextBitmap,
    ]);

    disposeLayerEffects(host as unknown as HTMLElement);
    disposeLayerEffects(host as unknown as HTMLElement);
    expect(firstBitmap.close).toHaveBeenCalledOnce();
    expect(nextBitmap.close).toHaveBeenCalledOnce();
  });

  it('updates a child wipe inside a composited parent without clipping the whole parent output', async () => {
    const { host, content } = fixture();
    content.className = 'layer-node';
    const paint = host.ownerDocument.createElement('div');
    content.appendChild(paint);
    const sibling = host.ownerDocument.createElement('div');
    sibling.className = 'layer-node';
    host.appendChild(sibling);
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'normal' });
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 42);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    applyRevealClip(content as unknown as HTMLElement, {
      clipRight: [{ id: 'child-wipe', frame: 0, value: 0.5, easing: 'linear' }],
    });
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    const output = host.children.find((child) => child.dataset.ografShaderEffectOutput === 'true')!;
    expect(paint.style.clipPath).toBe('inset(0% 50% 0% 0%)');
    expect(output.style.clipPath ?? '').toBe('');
    expect(sibling.style.clipPath ?? '').toBe('');
    expect(mocks.toCanvas).toHaveBeenCalledTimes(2);
    disposeLayerEffects(host as unknown as HTMLElement);
  });
  it.each(['runtime layer', 'Studio content'] as const)(
    'wipes shader output at a held frame and restores it on backward seeks for %s',
    async (scope) => {
      const { host, content } = fixture();
      const paint = host.ownerDocument.createElement('div');
      content.appendChild(paint);
      const revealHost = scope === 'runtime layer' ? host : content;
      const native = scope === 'runtime layer' ? content : paint;
      host.style.clipPath = 'polygon(0 0, 80% 0, 80% 100%, 0 100%)';
      mocks.toCanvas.mockImplementation(async () => {
        const captured = host.ownerDocument.createElement('canvas') as Canvas;
        captured.width = 100;
        captured.height = 60;
        captured.dataset.fixtureClip = native.style.clipPath ?? '';
        return captured;
      });
      const layer = createLayerOfKind('rectangle');
      layer.effects.stack = [];
      addEffect(layer, 'shader', { blendMode: 'normal' });
      const wipe = (value: number) =>
        applyRevealClip(revealHost as unknown as HTMLElement, {
          clipRight: [{ id: 'wipe', frame: 0, value, easing: 'linear' }],
        });
      wipe(1);
      applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 42);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);
      const renderer = mocks.createRenderer.mock.results[0]!.value;
      const output = host.children.find(
        (child) => child.dataset.ografShaderEffectOutput === 'true',
      )!;
      const inputClip = () => {
        const input = renderer.setInput.mock.calls.at(-1)![0] as Canvas;
        const captured =
          input.dataset.fixtureClip !== undefined
            ? input
            : (input.context.drawImage.mock.calls[0]![0] as Canvas);
        return captured.dataset.fixtureClip;
      };
      expect(output.style.clipPath).toBe('inset(0% 100% 0% 0%)');
      expect(inputClip()).toBe('inset(0% 100% 0% 0%)');
      wipe(0.5);
      const padding = Math.max(0, -(Number.parseFloat(output.style.left ?? '') || 0));
      expect(output.style.clipPath).toBe(`inset(0px ${50 + padding}px 0px 0px)`);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);
      expect(inputClip()).toBe('inset(0% 50% 0% 0%)');
      wipe(0);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);
      expect(output.style.clipPath).toBe('');
      expect(inputClip()).toBe('');
      wipe(0.5);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);
      expect(inputClip()).toBe('inset(0% 50% 0% 0%)');
      expect(mocks.toCanvas).toHaveBeenCalledTimes(4);
      expect(renderer.render.mock.calls.every(([timestamp]: [number]) => timestamp === 42)).toBe(
        true,
      );
      expect(host.style.clipPath).toBe('polygon(0 0, 80% 0, 80% 100%, 0 100%)');
      wipe(0.5);
      await waitForLayerEffectsReady(host as unknown as HTMLElement);
      expect(mocks.toCanvas).toHaveBeenCalledTimes(4);
      disposeLayerEffects(host as unknown as HTMLElement);
    },
  );

  it('refreshes a held shader stack after async chart initialization and later frame changes', async () => {
    const { host, content } = fixture();
    const initialize = { resolve: undefined as (() => void) | undefined };
    vi.stubGlobal('__ografEffectChartInitialize', initialize);
    const snapshot = createRendererPluginSnapshot({
      manifest: {
        schemaVersion: 1,
        apiVersion: 1,
        kind: 'chart',
        id: 'test.shader-chart-ready',
        version: '1.0.0',
        name: 'Async chart fixture',
        presets: ['bar'],
        license: 'MIT',
      },
      licenseText: 'MIT test fixture',
      source: `export default { apiVersion:1, create(canvas) {
        canvas.width=100; canvas.height=60;
        return new Promise(resolve => { globalThis.__ografEffectChartInitialize.resolve = () => resolve({
          renderAtFrame(frame) { canvas.dataset.fixtureFrame=String(frame); },
          update() {}, dispose() {},
        }); });
      }};`,
    });
    const element = createChartElement({
      provider: {
        id: snapshot.manifest.id,
        version: snapshot.manifest.version,
        sha256: snapshot.sha256,
      },
    });
    mocks.toCanvas.mockImplementation(async (source: Node) => {
      const captured = source.ownerDocument.createElement('canvas') as Canvas;
      captured.width = 100;
      captured.height = 60;
      const chartCanvas = source
        .querySelectorAll('canvas')
        .find((canvas) => canvas.dataset.ografChartCanvas === 'true');
      captured.dataset.fixtureFrame = chartCanvas?.dataset.fixtureFrame ?? 'blank';
      return captured;
    });
    mountChart(content as unknown as HTMLElement, element, { rendererPlugins: [snapshot] });
    renderChartAnimationAtFrame(content as unknown as HTMLElement, element, 10);
    await vi.waitFor(() => expect(initialize.resolve).toBeTypeOf('function'));
    const layer = createLayerOfKind('chart');
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'normal' });
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    const inputFrame = () => {
      const input = renderer.setInput.mock.calls.at(-1)![0] as Canvas;
      const captured = input.dataset.fixtureFrame
        ? input
        : (input.context.drawImage.mock.calls[0]![0] as Canvas);
      return captured.dataset.fixtureFrame;
    };
    expect(inputFrame()).toBe('blank');

    initialize.resolve!();
    await waitForChartsReady(content as unknown as HTMLElement);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    expect(mocks.toCanvas).toHaveBeenCalledTimes(2);
    expect(inputFrame()).toBe('10');
    // Keep the layer/effect clock at zero: chart replay alone must invalidate its cached input.
    renderChartAnimationAtFrame(content as unknown as HTMLElement, element, 15);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    expect(mocks.toCanvas).toHaveBeenCalledTimes(3);
    expect(inputFrame()).toBe('15');
    disposeChart(content as unknown as HTMLElement);
    disposeLayerEffects(host as unknown as HTMLElement);
  });

  it('captures the incoming stack result and supplies it to iChannel0 in order', async () => {
    const { host, content, base } = fixture();
    const layer = createLayerOfKind('rectangle');
    layer.effects.stack = [];
    addEffect(layer, 'brightness', { enabled: true, params: { amount: 1.2 } });
    addEffect(layer, 'shader', { blendMode: 'screen', blendOpacity: 0.6 });

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 1250);
    await waitForLayerEffectsReady(host as unknown as HTMLElement);

    expect(mocks.toCanvas).toHaveBeenCalledOnce();
    expect(mocks.createRenderer).toHaveBeenCalledOnce();
    const renderer = mocks.createRenderer.mock.results[0]!.value;
    expect(renderer.setInput).toHaveBeenCalledOnce();
    expect(renderer.setInput.mock.calls[0]![0]).not.toBe(base);
    expect(renderer.render).toHaveBeenCalledWith(1250);
    expect(content.style.opacity).toBe('0');
    expect(host.children.some((node) => node.dataset.ografShaderEffectOutput === 'true')).toBe(
      true,
    );
  });

  it('commits a completed Media frame while a newer effect frame is queued', async () => {
    const { host, content } = fixture();
    const media = host.ownerDocument.createElement('canvas') as Canvas;
    media.width = 100;
    media.height = 60;
    media.dataset.ografMediaCanvas = 'true';
    media.dataset.ografMediaFit = 'fill';
    media.dataset.ografMediaPositionX = '0.5';
    media.dataset.ografMediaPositionY = '0.5';
    host.appendChild(media);
    const video = host.ownerDocument.createElement('video');
    video.dataset.kind = 'video';
    video.dataset.ografMediaClip = 'true';
    Object.assign(video, { readyState: 4, videoWidth: 100, videoHeight: 60 });
    host.appendChild(video);
    const layer = createLayerOfKind('rectangle');
    if (layer.element.type !== 'rectangle') throw new Error('Expected rectangle.');
    layer.element.fill = createMediaPaint({
      source: { kind: 'clip', src: 'asset:video' },
      fit: 'fill',
    });
    layer.effects.stack = [];
    addEffect(layer, 'shader', { blendMode: 'screen', blendOpacity: 0.6 });
    let resolveFirst = () => {};
    const ready = vi
      .fn()
      .mockReturnValueOnce(
        new Promise<void>((resolve) => {
          resolveFirst = resolve;
        }),
      )
      .mockResolvedValue(undefined);
    mocks.createRenderer.mockImplementationOnce(() => ({
      setInput: vi.fn(),
      setEffectBlend: vi.fn(),
      updateParameters: vi.fn(),
      render: vi.fn(),
      ready,
      completeFrame: vi.fn(async () => {}),
      dispose: vi.fn(),
    }));

    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 0);
    await vi.waitFor(() => expect(mocks.createRenderer).toHaveBeenCalledOnce());
    applyLayerEffectsFilter(host as unknown as HTMLElement, layer.effects, 16);
    resolveFirst();

    await waitForLayerEffectsReady(host as unknown as HTMLElement);
    expect(mocks.toCanvas).not.toHaveBeenCalled();
    const firstRenderer = mocks.createRenderer.mock.results[0]!.value;
    expect(firstRenderer.setInput.mock.calls.length).toBe(2);
    const padded = firstRenderer.setInput.mock.calls[0]![0] as Canvas;
    const videoFrame = padded.context.drawImage.mock.calls[0]![0] as Canvas;
    expect(videoFrame.context.drawImage.mock.calls[0]![0] === video).toBe(true);
    expect(firstRenderer.setEffectBlend).toHaveBeenCalledWith({
      blendMode: 'normal',
      blendOpacity: 1,
    });
    const output = host.children.find(
      (node) => node.dataset.ografShaderEffectOutput === 'true',
    ) as Canvas;
    expect(output.context.drawImage.mock.calls.length).toBe(2);
    expect(content.style.opacity).toBe('');
    expect(output.style.mixBlendMode).toBe('screen');
    expect(output.style.opacity).toBe('0.6');
  });
});
