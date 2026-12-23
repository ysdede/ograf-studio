import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  addEffect,
  createDefaultTransform,
  createLayerEffects,
  createLayerLoopClip,
  createRectangleLayer,
  createShaderElement,
  createTextElement,
  createTickerElement,
  normalizeTextPropertyAnimator,
  normalizeClockTimerSettings,
  normalizeTextAnimation,
  type Element,
} from '@ograf-editor/scene-model';
import type {
  CompiledGraphicDescriptor,
  CompiledLayer,
  CompiledTransitionLogicDescriptor,
} from '@ograf-editor/ograf-types';
import { frame, takeFrame, installPage, page, type Surface } from './__tests__/shaderPage';
import { runWork } from './frameWork';
import * as sandbox from './logicFunctionSandbox';
import * as shaderRendering from './shaderRendering';
import * as contentRendering from './renderElement';
import * as masks from './shaderPaintMask';
import * as capture from './selfStyledCapture';
import {
  createShaderRenderer,
  disposeShader,
  mountShader,
  renderShaderAtTime,
  setShaderCoverage,
  setShaderTextTint,
  setShaderLoopProbe,
  shaderContextCounts,
  updateShaderParameters,
  waitForShadersComplete,
} from './shaderRendering';
import {
  disposeElementContent,
  renderAnimatedElementAtTime,
  renderElementContent,
  waitForElementContentReady,
} from './renderElement';
import {
  applyShaderEffectStack,
  removeShaderEffectStack,
  waitForShaderEffectStacksReady,
} from './shaderEffectCompositing';

installPage();
const { GraphicElement } = await import('./GraphicElement');
const { CoordinatedGraphicElement } = await import('./CoordinatedGraphicElement');
type Graphic = InstanceType<typeof GraphicElement>;
const symbol = Symbol.for('ograf-studio.directShaderContexts');
const direct = () => (globalThis as unknown as Record<symbol, { count: number }>)[symbol]!.count;
const size = { width: 640, height: 360 };
const shader = createShaderElement({
  speed: 2,
  fragmentSource: `#pragma ograf gain slider min(0.0) max(2.0)
const float gain = 0.4;
void mainImage(out vec4 c, in vec2 p) { c = vec4(gain, iTime, 0., 1.); }`,
});
const rectangle = createRectangleLayer().element;
if (rectangle.type !== 'rectangle') throw Error('Expected a rectangle');
const fill = { ...rectangle, fill: shader };
const text = createTextElement({
  content: 'NEWS',
  fill: shader,
  strokeWidth: 4,
  strokePaint: shader,
});
const ticker = createTickerElement({
  updatePolicy: 'immediate',
  background: shader,
  items: [{ id: 'one', width: 640, element: shader }],
});
function layer(element: Element = shader, overrides: Partial<CompiledLayer> = {}): CompiledLayer {
  return {
    id: 'layer',
    isVisible: true,
    element,
    effects: createLayerEffects(),
    keyframes: [
      { id: 'start', frame: 0, easing: 'linear', transform: createDefaultTransform(size) },
    ],
    animationTracks: {},
    bindings: [],
    loop: null,
    ...overrides,
  };
}
const bound = () =>
  layer(fill, { bindings: [{ dataKey: 'gain', targetProperty: 'fill.parameters.gain' }] });
const cleanup: (() => void | Promise<void>)[] = [];
function connect(...layers: CompiledLayer[]) {
  return connectUsing(GraphicElement, ...layers);
}
function connectUsing(Runtime: typeof GraphicElement, ...layers: CompiledLayer[]) {
  return connectConfigured(Runtime, [], ...layers);
}
function descriptor(
  layers: CompiledLayer[],
  functions: NonNullable<CompiledGraphicDescriptor['functions']>,
): CompiledGraphicDescriptor {
  return {
    ...size,
    frameRate: 10,
    backgroundColor: 'transparent',
    layers: layers.map((entry, index) => ({ ...entry, id: String(index) })),
    keyframes: [
      { id: 'start', frame: 0, role: 'start' },
      { id: 'step', frame: 10, role: 'step' },
      { id: 'end', frame: 30, role: 'end' },
    ],
    transitions: [],
    startKeyframeId: 'start',
    endKeyframeId: 'end',
    stepKeyframeIds: ['step'],
    stepCount: 1,
    customActions: [],
    functions,
  };
}
function connectConfigured(
  Runtime: typeof GraphicElement,
  functions: NonNullable<CompiledGraphicDescriptor['functions']>,
  ...layers: CompiledLayer[]
) {
  return mountDescriptor(Runtime, descriptor(layers, functions));
}
function mountDescriptor(Runtime: typeof GraphicElement, source: CompiledGraphicDescriptor) {
  class TestGraphic extends Runtime {
    static descriptor = source;
  }
  const graphic = new TestGraphic();
  cleanup.push(async () => {
    expect(await graphic.dispose()).toMatchObject({ statusCode: 200 });
  });
  graphic.connectedCallback();
  return graphic;
}
async function load(graphic: Graphic, renderType: 'realtime' | 'non-realtime', gain = 0.5) {
  const response = await graphic.load({
    renderType,
    data: { gain },
    renderCharacteristics: { resolution: size, frameRate: 10 },
  });
  expect(response?.statusCode, response?.statusMessage).toBe(200);
}
function outputs(root: ParentNode) {
  return [...root.querySelectorAll('[data-ograf-shader-canvas]')] as unknown as Surface[];
}
function picture(output: Surface) {
  expect(output.picture, 'no draw reached the output canvas').toBeDefined();
  return output.picture!;
}
function checkAccounting(canvases?: Surface[]) {
  if (canvases) {
    const directOutputs = canvases.filter((canvas) =>
      page.live.some((gpu) => gpu.surface === canvas),
    );
    expect(direct()).toBe(directOutputs.length);
  }
  expect(shaderContextCounts()).toEqual({
    live: page.live.length,
    lost: page.contexts.filter((g) => g.lost && !g.releases.mock.calls.length).length,
  });
}
beforeEach(() => {
  page.reset();
  expect(direct()).toBe(0);
  mockMasks(masks);
});
function mockMasks(module: typeof masks) {
  // Only replace rasterization. Real paint readiness must upload the right mask at the right time.
  vi.spyOn(module, 'createShaderPaintMask').mockImplementation((host, element, _size, options) => {
    const tint = document.createElement('canvas');
    return {
      ready: Promise.resolve(),
      update: async (time) =>
        Object.assign(document.createElement('canvas'), {
          maskTime: time,
          text: element.type === 'text' ? element.content : undefined,
          slot: options?.slot,
          maskOwner: host.getRootNode(),
        }),
      textTint: () => tint,
      dispose() {},
    };
  });
}
afterEach(async () => {
  for (const dispose of cleanup.splice(0).reverse()) await dispose();
  vi.restoreAllMocks();
  expect(page.contexts.map((g) => g.releases.mock.calls.length)).toEqual(
    page.contexts.map(() => 1),
  );
  expect(shaderContextCounts()).toEqual({ live: 0, lost: 0 });
  expect(direct()).toBe(0);
});
afterAll(() => vi.unstubAllGlobals());

describe('render type', () => {
  it.each([
    {
      kind: 'loop',
      start: 'realtime',
      switches: ['non-realtime', 'realtime', 'non-realtime', 'realtime'],
    },
    { kind: 'loop', start: 'non-realtime', switches: ['realtime'] },
    {
      kind: 'keyframes',
      start: 'realtime',
      switches: ['non-realtime', 'realtime', 'non-realtime', 'realtime'],
    },
  ] as const)(
    'reloads and seeks a bound $kind fill starting in $start',
    async ({ kind, start, switches }) => {
      const entry = bound();
      const tracks = {
        'fill.parameters.gain': [
          { id: 'g0', frame: 0, value: 0, easing: 'linear' as const },
          { id: 'g1', frame: 20, value: 2, easing: 'linear' as const },
        ],
      };
      if (kind === 'loop')
        entry.loop = createLayerLoopClip({
          durationFrames: 20,
          activation: { type: 'step', stepKeyframeId: 'step' },
          tracks,
        });
      else entry.animationTracks = tracks;
      const graphic = connect(entry);
      vi.spyOn(performance, 'now').mockReturnValue(1000);
      await load(graphic, start);
      for (const mode of switches) {
        expect(await graphic.playAction({ skipAnimation: true })).toMatchObject({
          statusCode: 200,
        });
        frame();
        await waitForElementContentReady(graphic.shadowRoot!);
        const sample = () => picture(outputs(graphic.shadowRoot!)[0]!).gain;
        expect(sample()).toEqual(expect.any(Number));
        expect(sample()).not.toBe(0.5);
        await load(graphic, mode);
        expect(await graphic.goToTime({ timestamp: 1750 })).toMatchObject({ statusCode: 200 });
        expect(picture(outputs(graphic.shadowRoot!)[0]!).time).toBeCloseTo(3.5);
        if (kind === 'keyframes') expect(sample()).toBeCloseTo(1.75);
      }
    },
  );

  it.each([
    { name: 'rectangle fill', element: fill, minimum: 1 },
    { name: 'text fill and stroke', element: text, minimum: 2 },
    { name: 'unchanged ticker cells and background', element: ticker, minimum: 2 },
  ])('releases direct contexts on offline load for $name', async ({ element, minimum }) => {
    const graphic = connect(layer(element));
    await load(graphic, 'realtime');
    const initial = outputs(graphic.shadowRoot!);
    expect(initial.length).toBeGreaterThanOrEqual(minimum);
    if (element.type === 'ticker') {
      expect(graphic.shadowRoot!.querySelector('[data-ograf-ticker-background]')).toBeTruthy();
      expect(initial.length).toBeGreaterThan(2);
    }
    expect(direct()).toBeGreaterThanOrEqual(minimum);
    await load(graphic, 'non-realtime');
    const offline = outputs(graphic.shadowRoot!);
    expect(offline.length).toBe(initial.length);
    expect(offline.filter((canvas) => canvas.gpu).length).toBe(0);
    expect(direct()).toBe(0);
    for (const canvas of offline) expect(picture(canvas).time).toBe(0);
    checkAccounting();
  });

  it('returns to direct drawing after offline playback', async () => {
    const graphic = connect(layer(), layer(fill), layer(text));
    await load(graphic, 'realtime');
    expect(direct()).toBe(4);
    await load(graphic, 'non-realtime');
    expect(direct()).toBe(0);
    await load(graphic, 'realtime');
    const canvases = outputs(graphic.shadowRoot!);
    expect(canvases).toHaveLength(4);
    expect(canvases.filter((c) => picture(c).gpu.surface === c).length).toBe(4);
    expect(direct()).toBe(4);
  });

  it.each(['realtime', 'non-realtime'] as const)(
    'keeps existing canvases and programs on another %s load',
    async (mode) => {
      const graphic = connect(layer(), layer(fill), layer(text), layer(ticker));
      await load(graphic, mode);
      const original = outputs(graphic.shadowRoot!);
      const programs = () =>
        page.contexts.reduce((n, g) => n + g.gl.createProgram.mock.calls.length, 0);
      const before = programs();
      expect(before).toBeGreaterThan(0);
      await load(graphic, mode);
      const current = outputs(graphic.shadowRoot!);
      expect(current.length).toBeGreaterThan(4);
      expect(current.length).toBe(original.length);
      expect(current.every((canvas, i) => canvas === original[i])).toBe(true);
      expect(programs()).toBe(before);
    },
  );

  it('presents current gain, time and coverage at load and seek in both directions', async () => {
    const graphic = connect(bound());
    await load(graphic, 'realtime');
    for (const [mode, gain] of [
      ['non-realtime', 1.2],
      ['realtime', 1.6],
    ] as const) {
      await load(graphic, mode, gain);
      for (const timestamp of [0, 1750, 350]) {
        if (timestamp)
          expect(await graphic.goToTime({ timestamp })).toMatchObject({ statusCode: 200 });
        const draw = picture(outputs(graphic.shadowRoot!)[0]!);
        expect(draw.gain).toBe(gain);
        expect(draw.time).toBeCloseTo(timestamp * 0.002);
        expect(draw.coverage).toMatchObject({ maskTime: timestamp, slot: 'fill' });
      }
    }
  });

  it('keeps the experimental text tint and both coverage maps through a switch', async () => {
    const animator = normalizeTextPropertyAnimator({ id: 'red', properties: { color: '#ff0000' } });
    const graphic = connect(
      layer({ ...text, textAnimation: { ...text.textAnimation, animators: [animator] } }),
    );
    const host = graphic.shadowRoot!.querySelector<HTMLElement>('[data-ograf-layer-id]')!;
    // Check connection before a slot change can clear a failed first mount.
    expect(host.dataset.ografShaderError).toBeUndefined();
    await waitForElementContentReady(host);
    const glyphs = [...host.querySelectorAll('[data-ograf-text-animator-glyph]')];
    expect(glyphs.map((glyph) => glyph.textContent)).toEqual(['N', 'E', 'W', 'S']);
    host.dataset.ografExperimentalShaderTint = 'true';
    for (const mode of ['realtime', 'non-realtime', 'realtime'] as const) {
      await load(graphic, mode);
      const canvases = outputs(host);
      expect(canvases.map((c) => c.dataset.ografShaderSlot).sort()).toEqual(['fill', 'stroke']);
      for (const canvas of canvases) {
        const slot = canvas.dataset.ografShaderSlot;
        expect(picture(canvas).coverage).toMatchObject({ slot, maskTime: 0 });
        if (slot === 'fill') expect(picture(canvas).tint).toBeInstanceOf(HTMLCanvasElement);
      }
    }
  });
});

const imageShader = createShaderElement({
  fragmentSource:
    'void mainImage(out vec4 c, in vec2 p) { c = texture(iChannel0, p / iResolution.xy); }',
  inputImage: {
    name: 'noise.png',
    source: 'data:image/png;base64,iVBORw0KGgo=',
    wrap: 'repeat',
    filter: 'nearest',
  },
});

describe('first picture', () => {
  it('never acknowledges a placeholder while the switched input is decoding', async () => {
    const graphic = connect(layer(imageShader));
    await load(graphic, 'realtime');
    const input = () => picture(outputs(graphic.shadowRoot!)[0]!).image;
    expect(input()).toMatchObject({ complete: true, naturalWidth: 64 });
    page.holdImages = true;
    for (const mode of ['non-realtime', 'realtime'] as const) {
      // A runtime may reuse the decoded source instead of requesting a new decode.
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
      try {
        const pending = load(graphic, mode).then(input);
        // Drain fence polls first, with every new image still undecoded.
        await vi.runAllTimersAsync();
        for (const decode of page.decodes.splice(0)) decode();
        await vi.runAllTimersAsync();
        expect(await pending).toMatchObject({
          complete: true,
          naturalWidth: 64,
          naturalHeight: 32,
        });
      } finally {
        vi.useRealTimers();
      }
    }
  });

  it('captures and restores authored opacity under a shader effect after switching', async () => {
    const captures: string[] = [];
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
      captures.push(outputs(host)[0]!.style.opacity);
      return document.createElement('canvas');
    });
    const authored = createRectangleLayer();
    addEffect(authored, 'shader', { blendMode: 'normal' });
    const graphic = connect(layer(shader, { effects: authored.effects }));
    const host = graphic.shadowRoot!.querySelector<HTMLElement>('[data-ograf-layer-id]')!;
    await load(graphic, 'realtime');
    removeShaderEffectStack(host);
    outputs(host)[0]!.style.opacity = '0.65';
    applyShaderEffectStack(host, authored.effects, 100);
    await waitForElementContentReady(host);
    expect(outputs(host)[0]!.style.opacity).toBe('0');
    expect(captures.at(-1)).toBe('0.65');
    captures.length = 0;
    await load(graphic, 'non-realtime');
    expect(await graphic.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
    expect(captures.length).toBeGreaterThan(0);
    expect(new Set(captures)).toEqual(new Set(['0.65']));
    expect(outputs(host)[0]!.style.opacity).toBe('0');
    expect(
      host.querySelector<HTMLElement>('[data-ograf-shader-effect-output]')?.style.display,
    ).toBe('block');
    removeShaderEffectStack(host);
    expect(outputs(host)[0]!.style.opacity).toBe('0.65');
  });
});

function scope(realtime = true) {
  const host = document.createElement('div');
  host.toggleAttribute('data-ograf-direct-shaders', realtime);
  return host.attachShadow({ mode: 'open' });
}
function container(root: ShadowRoot) {
  return root.appendChild(document.createElement('div'));
}
const gainShader = (gain: number) => ({ ...shader, parameters: { gain } });
async function queuedLayer() {
  const root = scope();
  const host = container(root);
  setShaderLoopProbe(root.host, () => true);
  mountShader(host, shader, size);
  cleanup.push(() => disposeShader(host));
  await waitForElementContentReady(host);
  const output = outputs(host)[0]!;
  expect(picture(output).gain).toBe(0.4);
  return { host, output };
}
describe('update boundaries', () => {
  it('draws the bound fill before updateAction answers without a frame', async () => {
    const graphic = connect(bound());
    await load(graphic, 'realtime');
    const latest = () => picture(outputs(graphic.shadowRoot!)[0]!);
    expect(latest().gain).toBe(0.5);
    expect(await graphic.updateAction({ data: { gain: 1.5 }, skipAnimation: true })).toMatchObject({
      statusCode: 200,
    });
    expect(latest().gain).toBe(1.5);
    expect(latest().gpu.fenced).toBeGreaterThanOrEqual(latest().serial);
  });

  it.each([
    { name: 'waitForShadersComplete', wait: waitForShadersComplete },
    { name: 'waitForElementContentReady', wait: waitForElementContentReady },
  ])('$name fences the latest update without a frame', async ({ wait }) => {
    const { host, output } = await queuedLayer();
    for (const gain of [0.7, 1.5])
      expect(updateShaderParameters(host, gainShader(gain))).toBe(true);
    await wait(host);
    const draw = picture(output);
    expect(draw.gain).toBe(1.5);
    expect(draw.gpu.fenced).toBeGreaterThanOrEqual(draw.serial);
  });

  it('reports a queued WebGL error to the completion caller', async () => {
    const { host } = await queuedLayer();
    page.drawError = 1282;
    expect(updateShaderParameters(host, gainShader(1.2))).toBe(true);
    await expect(waitForShadersComplete(host)).rejects.toThrow(/1282/);
  });

  it('reports a failing fill draw to updateAction', async () => {
    const graphic = connect(bound());
    await load(graphic, 'realtime');
    page.drawError = 1282;
    expect(await graphic.updateAction({ data: { gain: 1.5 }, skipAnimation: true })).toMatchObject({
      statusCode: 550,
      statusMessage: expect.stringMatching(/1282/),
    });
  });

  it('includes queued paint in submitted readiness with a running loop', async () => {
    const root = scope();
    const host = container(root);
    setShaderLoopProbe(root.host, () => true);
    renderElementContent(host, fill);
    cleanup.push(() => disposeElementContent(host));
    await waitForElementContentReady(host);
    const last = () => picture(outputs(host)[0]!);
    expect(last().gain).toBe(0.4);
    renderElementContent(host, { ...fill, fill: gainShader(1.6) });
    await waitForElementContentReady(host, 'submitted');
    expect(last().gain).toBe(1.6);
    expect(last().coverage).toMatchObject({ slot: 'fill' });
  });

  it('does not acknowledge a newer paint while its mask is still pending', async () => {
    const host = container(scope());
    const alpha = document.createElement('canvas');
    const latest = document.createElement('canvas');
    let release!: () => void;
    const blocked = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.mocked(masks.createShaderPaintMask).mockReturnValue({
      ready: Promise.resolve(),
      update: async (time) => {
        if (time !== 750) return alpha;
        await blocked;
        return latest;
      },
      textTint: () => null,
      dispose() {},
    });
    cleanup.push(() => disposeElementContent(host));
    renderElementContent(host, fill);
    await waitForElementContentReady(host);
    renderAnimatedElementAtTime(host, fill, 250);
    renderElementContent(host, { ...fill, fill: gainShader(1.2) });
    renderAnimatedElementAtTime(host, fill, 750);
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    try {
      const waiting = waitForElementContentReady(host).then(() => picture(outputs(host)[0]!));
      await vi.runAllTimersAsync();
      release();
      await vi.runAllTimersAsync();
      const draw = await waiting;
      expect(draw.coverage === latest).toBe(true);
      expect(draw.gain).toBe(1.2);
      expect(draw.time).toBe(1.5);
    } finally {
      release();
      vi.useRealTimers();
    }
  });

  it('draws a live update on the next graphic frame', async () => {
    const graphic = connect(layer());
    await load(graphic, 'realtime');
    const host = graphic.shadowRoot!.querySelector<HTMLElement>('[data-ograf-layer-id]')!;
    const output = outputs(host)[0]!;
    expect(updateShaderParameters(host, gainShader(1.3))).toBe(true);
    frame();
    expect(picture(output).gain).toBe(1.3);
    expect(picture(output).time).toBeGreaterThan(0);
  });

  it('draws a healthy fill when a lost stroke makes the graphic skip its layer', async () => {
    const graphic = connect(layer(text));
    await load(graphic, 'realtime');
    const root = graphic.shadowRoot!;
    const fillHost = root.querySelector<HTMLElement>('[data-ograf-shader-slot-host="fill"]')!;
    const stroke = root.querySelector('[data-ograf-shader-slot="stroke"]') as unknown as Surface;
    const output = outputs(fillHost)[0]!;
    const lost = picture(stroke).gpu;
    expect(lost === picture(output).gpu).toBe(false);
    lost.lose();
    try {
      expect(updateShaderParameters(fillHost, gainShader(1.7))).toBe(true);
      frame();
      expect(picture(output).gain).toBe(1.7);
    } finally {
      lost.restore();
    }
  });

  it('draws a skipped layer by the next frame while its sibling ticks', async () => {
    const root = scope();
    setShaderLoopProbe(root.host, () => true);
    const [active, skipped] = [container(root), container(root)] as const;
    for (const host of [active, skipped]) {
      mountShader(host, shader, size);
      cleanup.push(() => disposeShader(host));
    }
    requestAnimationFrame(() => renderShaderAtTime(active, 250));
    expect(updateShaderParameters(skipped, gainShader(1.4))).toBe(true);
    frame();
    expect(picture(outputs(active)[0]!).time).toBe(0.5);
    expect(picture(outputs(skipped)[0]!).gain).toBe(1.4);
  });
});

const small = Array<number>(15).fill(1);
const layouts = [
  { name: '9+3+1+1+1+1+1', counts: [9, 3, 1, 1, 1, 1, 1] },
  { name: 'many first', counts: [24, ...small] },
  { name: 'many last', counts: [...small, 24] },
];

function raw(root: ShadowRoot | null, refuse2D = false) {
  const canvas = document.createElement('canvas');
  root?.appendChild(canvas);
  const output = canvas as unknown as Surface;
  output.isOutput = true;
  output.refuse2D = refuse2D;
  const renderer = createShaderRenderer(canvas, shader, size);
  cleanup.push(() => renderer.dispose());
  return { renderer, output };
}

function verifySurvivors(original: Surface[], current: Surface[]) {
  expect(current.length).toBe(original.length);
  current.forEach((canvas, i) => {
    expect(canvas === original[i], 'another graphic replaced the canvas').toBe(true);
    expect(canvas.width).toBeGreaterThan(1);
    expect(picture(canvas).gpu.releases).not.toHaveBeenCalled();
  });
}

function expectLimits() {
  expect(page.peak).toBeLessThanOrEqual(14);
  expect(page.peakOwn).toBeLessThanOrEqual(10);
  expect(page.peakPerGraphic).toBeLessThanOrEqual(8);
}

type DrawContext = ReturnType<typeof picture>['gpu'];

async function fullPage() {
  // Two large graphics exhaust direct slots and leave unequal overflow loads.
  // Add smaller graphics until the page is full or already sharing across roots.
  const shared = new Map<DrawContext, number>();
  let full = false;
  // Leave room for six newcomers within the 16-graphic scenario.
  for (let owner = 0; owner < 10 && !full; owner++) {
    const count = owner < 2 ? 9 : 3;
    const before = page.live.length;
    const graphic = connect(...Array.from({ length: count }, () => layer()));
    await load(graphic, 'realtime');
    const canvases = outputs(graphic.shadowRoot!);
    expect(canvases.length).toBe(count);
    for (const canvas of canvases) {
      const { gpu } = picture(canvas);
      if (gpu.surface !== canvas) shared.set(gpu, (shared.get(gpu) ?? 0) + 1);
    }
    full = page.live.length === 14 || page.live.length === before;
  }
  expect(full, 'setup must reach capacity before testing admission').toBe(true);
  expectLimits();
  expect(shared.size).toBeGreaterThan(1);
  expect(Math.max(...shared.values())).toBeGreaterThan(Math.min(...shared.values()));
  return shared;
}

async function joinPage(gain: number) {
  const newcomer = connect(layer(gainShader(gain)));
  await load(newcomer, 'realtime');
  const canvases = outputs(newcomer.shadowRoot!);
  expect(canvases).toHaveLength(1);
  const draw = picture(canvases[0]!);
  expect(draw.gain).toBe(gain);
  expect(draw.time).toBe(0);
  expect(draw.gpu.lost).toBe(false);
  return draw.gpu;
}

describe('page pressure', () => {
  it('loads on a healthy shared context while the lightest one is lost on a full page', async () => {
    const shared = await fullPage();
    const [lightest] = [...shared].sort((a, b) => a[1] - b[1])[0]!;
    lightest.lose();
    try {
      const healthy = new Set([...shared.keys()].filter((gpu) => !gpu.lost));
      expect(healthy.size).toBe(shared.size - 1);
      const used = await joinPage(1.3);
      expect(lightest.lost).toBe(true);
      expect(
        healthy.has(used),
        'newcomer must reuse a healthy shared context before restoration',
      ).toBe(true);
    } finally {
      lightest.restore();
    }
    expectLimits();
  });

  it('assigns each newcomer to a shared context with the fewest layers on a full page', async () => {
    const shared = await fullPage();
    const used = new Set<DrawContext>();
    for (const gain of [1.1, 1.2, 1.3, 1.4, 1.5, 1.6]) {
      const minimum = Math.min(...shared.values());
      const gpu = await joinPage(gain);
      expect(
        shared.get(gpu),
        'expected the minimum pre-join layer count on an existing context',
      ).toBe(minimum);
      shared.set(gpu, minimum + 1);
      used.add(gpu);
    }
    expect(used.size).toBeGreaterThan(1);
    expectLimits();
  });

  it.each(layouts)('bounds the peak across GraphicElement loads, $name', async ({ counts }) => {
    const graphics: Graphic[] = [];
    for (const count of counts) {
      const graphic = connect(...Array.from({ length: count }, () => layer()));
      graphics.push(graphic);
      await load(graphic, 'realtime');
      const mounted = outputs(graphic.shadowRoot!);
      expect(mounted.length).toBe(count);
      for (const output of mounted) expect(picture(output).gain).toBe(0.4);
      checkAccounting(graphics.flatMap((g) => outputs(g.shadowRoot!)));
    }
    // Remove middle scopes first. What matters is the peak, even during a load or disposal.
    while (graphics.length) {
      const [graphic] = graphics.splice(Math.floor(graphics.length / 2), 1);
      expect(await graphic!.dispose()).toMatchObject({ statusCode: 200 });
      checkAccounting(graphics.flatMap((g) => outputs(g.shadowRoot!)));
    }
    expect(page.live).toHaveLength(0);
    expect(direct()).toBe(0);
    expectLimits();
  });

  it.each(layouts)('bounds the peak for createShaderRenderer, $name', async ({ counts }) => {
    const groups = counts.map((count) => {
      const root = scope();
      return Array.from({ length: count }, () => raw(root));
    });
    const canvases = groups.flat().map((entry) => entry.output);
    checkAccounting(canvases);
    for (const group of groups) {
      for (const { renderer, output } of group) {
        renderer.render(750);
        expect(picture(output).time).toBe(1.5);
        renderer.dispose();
        checkAccounting(canvases);
      }
    }
    expect(direct()).toBe(0);
    expect(page.live).toHaveLength(0);
    expectLimits();
  });

  it('bounds createShaderRenderer even for detached preview canvases', () => {
    const entries = Array.from({ length: 20 }, () => raw(null));
    for (const { output } of entries) expect(picture(output).gain).toBe(0.4);
    checkAccounting();
    expectLimits();
  });

  it('preserves every canvas and in-flight fence across other loads, updates and removal', async () => {
    const first = connect(...Array.from({ length: 9 }, () => layer()));
    await load(first, 'realtime');
    const root = first.shadowRoot!;
    const original = outputs(root);
    expect(original).toHaveLength(9);
    frame();
    const started = original.map((canvas) => picture(canvas));
    expect(started.every((draw) => draw.serial > draw.gpu.fenced)).toBe(true);
    const verify = () => {
      verifySurvivors(original, outputs(root));
      original.forEach((output, i) => {
        const draw = picture(output);
        expect(draw.time).toBeCloseTo(started[i]!.time!);
        expect(draw.gpu === started[i]!.gpu).toBe(true);
      });
    };
    const pending = expect(waitForShadersComplete(root)).resolves.toBeUndefined();
    // Allocate before the fence poll. No other graphic owns these renderers.
    const others = small.map(() => connect(bound()));
    verify();
    await pending;
    const duringWait = async <T>(operation: () => Promise<T>) => {
      // Submit a fresh draw at the same time so the wait cannot reuse a completed revision.
      const firstHost = root.querySelector<HTMLElement>('[data-ograf-layer-id]')!;
      renderShaderAtTime(firstHost, started[0]!.time! * 500);
      const [, result] = await Promise.all([waitForShadersComplete(root), operation()]);
      verify();
      return result;
    };
    for (const other of others) {
      await duringWait(() => load(other, 'realtime'));
      const response = await duringWait(() =>
        other.updateAction({ data: { gain: 1.1 }, skipAnimation: true }),
      );
      expect(response).toMatchObject({ statusCode: 200 });
    }
    for (const other of others.reverse()) {
      expect(await duringWait(() => other.dispose())).toMatchObject({ statusCode: 200 });
    }
  });

  it('keeps factory output and pending completion independent of other owners', async () => {
    const root = scope();
    const originals = Array.from({ length: 9 }, () => raw(root));
    const canvases = originals.map((entry) => entry.output);
    const verify = () => {
      verifySurvivors(canvases, [...root.querySelectorAll('canvas')] as unknown as Surface[]);
      for (const output of canvases) expect(picture(output).time).toBe(1.5);
    };
    const waits = originals.map(({ renderer }) => {
      renderer.render(750);
      return renderer.completeFrame();
    });
    const others = small.map(() => raw(scope()));
    verify();
    for (const { renderer } of others) {
      renderer.updateParameters(gainShader(1.3));
      verify();
      renderer.dispose();
      verify();
    }
    await Promise.all(waits);
    for (const { renderer, output } of originals) {
      renderer.render(250);
      expect(picture(output).time).toBe(0.5);
    }
  });
});

describe('accounting and recovery', () => {
  it.each(['compile', 'creation'])('isolates a graphic load failure during %s', async (failure) => {
    const healthy = connect(layer());
    await load(healthy, 'realtime');
    const original = outputs(healthy.shadowRoot!);
    const count = direct();
    page.badCompile = failure === 'compile';
    page.refuseGL = failure === 'creation';
    const broken = connect(layer());
    const response = await broken.load({
      renderType: 'realtime',
      renderCharacteristics: { resolution: size, frameRate: 10 },
      data: {},
    });
    expect(response?.statusCode).toBe(550);
    expect(response?.statusMessage).toMatch(
      failure === 'compile' ? /compilation failed/ : /WebGL/i,
    );
    page.badCompile = page.refuseGL = false;
    expect(await broken.dispose()).toMatchObject({ statusCode: 200 });
    expect(direct()).toBe(count);
    checkAccounting();
    frame();
    verifySurvivors(original, outputs(healthy.shadowRoot!));
    expect(picture(original[0]!).time).toBeGreaterThan(0);
  });

  it.each(['compile', 'creation'])(
    'returns reservations on failed %s and admits the next renderer',
    (failure) => {
      const other = raw(scope());
      const before = direct();
      const root = scope();
      page.badCompile = failure === 'compile';
      page.refuseGL = failure === 'creation';
      expect(() => raw(root)).toThrow(failure === 'compile' ? /compilation failed/ : /WebGL/i);
      page.badCompile = page.refuseGL = false;
      expect(direct()).toBe(before);
      expect(page.live).toHaveLength(1);
      checkAccounting();
      other.renderer.render(350);
      expect(picture(other.output).time).toBe(0.7);
      const next = raw(root);
      expect(picture(next.output).gain).toBe(0.4);
      checkAccounting();
    },
  );

  it.each([true, false])('releases once after loss with restoration = %s', async (restore) => {
    const { renderer, output } = raw(scope());
    renderer.render(750);
    const gpu = picture(output).gpu;
    const pending = renderer.completeFrame();
    gpu.lose();
    await expect(pending).rejects.toThrow(/lost/i);
    checkAccounting();
    if (restore) {
      const before = gpu.serial;
      gpu.restore();
      await renderer.completeFrame();
      expect(picture(output).serial).toBeGreaterThan(before);
      expect(picture(output).time).toBe(1.5);
      checkAccounting();
    }
    renderer.dispose();
    renderer.dispose();
    expect(direct()).toBe(0);
    const final = gpu.serial;
    gpu.restore();
    expect(gpu.serial).toBe(final);
    checkAccounting();
  });

  it('redraws every consumer of each restored surface across graphics', async () => {
    const graphics = small.map(() => connect(layer(), layer()));
    for (const graphic of graphics) await load(graphic, 'non-realtime');
    const consumers = graphics.flatMap((graphic) => outputs(graphic.shadowRoot!));
    expect(consumers).toHaveLength(30);
    for (const [i, graphic] of graphics.entries()) {
      expect(await graphic.goToTime({ timestamp: 100 * (i + 1) })).toMatchObject({
        statusCode: 200,
      });
    }
    // Discover sharing by observing the actual WebGL-to-2D copies, never by assuming a pool layout.
    const sources = new Set(consumers.map((canvas) => picture(canvas).gpu));
    expect(sources.size).toBeLessThan(consumers.length);
    for (const gpu of sources) {
      const affected = consumers.filter((output) => picture(output).gpu === gpu);
      const before = gpu.serial;
      gpu.lose();
      checkAccounting();
      gpu.restore();
      checkAccounting();
      for (const output of affected) {
        const draw = picture(output);
        expect(draw.serial).toBeGreaterThan(before);
        expect(draw.time).toBeCloseTo((Math.floor(consumers.indexOf(output) / 2) + 1) * 0.2);
      }
    }
  });

  it('disposes one lost consumer without stranding its surviving sibling', () => {
    const root = scope(false);
    const first = raw(root);
    const second = raw(root);
    second.renderer.render(1250);
    const gpu = picture(first.output).gpu;
    expect(picture(second.output).gpu === gpu).toBe(true);
    gpu.lose();
    first.renderer.dispose();
    checkAccounting();
    expect(gpu.releases).not.toHaveBeenCalled();
    const before = gpu.serial;
    gpu.restore();
    expect(picture(second.output).serial).toBeGreaterThan(before);
    expect(picture(second.output).time).toBe(2.5);
    second.renderer.dispose();
    checkAccounting();
  });
});

describe('2D refusal', () => {
  it('counts a fallback on a shared scope or clearly refuses it', () => {
    const root = scope(false);
    const sibling = raw(root);
    const original = picture(sibling.output);
    let fallback: ReturnType<typeof raw> | undefined;
    try {
      fallback = raw(root, true);
    } catch (error) {
      expect(String(error)).toMatch(/context|WebGL|2D/i);
    }
    if (fallback) {
      expect(picture(fallback.output).gpu.surface === fallback.output).toBe(true);
      expect(direct()).toBe(1);
      checkAccounting();
      fallback.renderer.dispose();
    }
    expect(direct()).toBe(0);
    expect(picture(sibling.output) === original).toBe(true);
    sibling.renderer.render(500);
    expect(picture(sibling.output).time).toBe(1);
  });

  it('refuses a ninth direct layer in one graphic without disturbing its siblings', async () => {
    const root = scope();
    const hosts = Array.from({ length: 8 }, () => container(root));
    for (const host of hosts) {
      mountShader(host, shader, size);
      cleanup.push(() => disposeShader(host));
    }
    await waitForShadersComplete(root);
    const before = outputs(root);
    expect(before).toHaveLength(8);
    const extra = container(root);
    page.refuse2D = true;
    mountShader(extra, shader, size);
    cleanup.push(() => disposeShader(extra));
    const physicalDirects = outputs(root).filter((c) => c.gpu && !c.gpu.releases.mock.calls.length);
    expect(physicalDirects.length).toBeLessThanOrEqual(8);
    expect(direct()).toBe(physicalDirects.length);
    if (extra.dataset.ografShaderError) {
      await expect(waitForShadersComplete(extra)).rejects.toThrow(/context|WebGL|2D/i);
    } else {
      await waitForShadersComplete(extra);
      expect(picture(outputs(extra)[0]!).gain).toBe(0.4);
    }
    for (const host of hosts) renderShaderAtTime(host, 500);
    verifySurvivors(before, hosts.flatMap(outputs));
  });

  it('rejects only the new layer when no more 2D or direct outputs fit', async () => {
    page.refuse2D = true;
    const accepted: HTMLElement[] = [];
    const roots = Array.from({ length: 16 }, () => scope());
    let failed: HTMLElement | undefined;
    for (let i = 0; i <= 16; i++) {
      const host = container(roots[i % roots.length]!);
      mountShader(host, shader, size);
      cleanup.push(() => disposeShader(host));
      if (host.dataset.ografShaderError) {
        failed = host;
        break;
      }
      accepted.push(host);
    }
    expect(accepted.length).toBeGreaterThan(0);
    expectLimits();
    expect(direct()).toBe(accepted.length);
    expect(failed).toBeDefined();
    await expect(waitForShadersComplete(failed!)).rejects.toThrow(/context|WebGL|2D/i);
    expect(failed!.querySelector('[role="alert"]')?.textContent).toMatch(/context|WebGL|2D/i);
    for (const host of accepted) {
      renderShaderAtTime(host, 500);
      await waitForShadersComplete(host);
      expect(picture(outputs(host)[0]!).time).toBe(1);
    }
  });
});

describe('independent runtime copies', () => {
  it('shares the physical limit across separately imported runtimes', async () => {
    vi.resetModules();
    const second = await import('./shaderRendering');
    const groups = layouts[0]!.counts.map((count, i) => {
      const root = scope();
      const create = i % 2 ? second.createShaderRenderer : createShaderRenderer;
      return Array.from({ length: count }, () => {
        const canvas = root.appendChild(document.createElement('canvas'));
        const renderer = create(canvas, shader, size);
        cleanup.push(() => renderer.dispose());
        return { renderer, output: canvas as unknown as Surface };
      });
    });
    expect(second.createShaderRenderer === createShaderRenderer).toBe(false);
    for (const { renderer, output } of groups.flat()) {
      renderer.render(500);
      expect(picture(output).time).toBe(1);
      renderer.dispose();
    }
    expect(second.shaderContextCounts()).toEqual({ live: 0, lost: 0 });
    expect(direct()).toBe(0);
    expectLimits();
  });

  it('restores all users under pressure across independently imported graphics', async () => {
    vi.resetModules();
    const second = await import('./shaderRendering');
    const owners = Array.from({ length: 16 }, (_, index) => {
      const runtime = index % 2 ? second : { mountShader, disposeShader, renderShaderAtTime };
      const root = scope();
      const hosts = Array.from({ length: 3 }, () => container(root));
      hosts.forEach((host, i) => {
        runtime.mountShader(host, shader, size);
        cleanup.push(() => runtime.disposeShader(host));
        runtime.renderShaderAtTime(host, index * 100 + i * 10);
      });
      return hosts;
    });
    const users = owners.flatMap((hosts) => hosts.flatMap(outputs));
    expect(users).toHaveLength(48);
    const before = users.map((output) => picture(output));
    for (const gpu of new Set(before.map((draw) => draw.gpu))) {
      gpu.lose();
      gpu.restore();
    }
    users.forEach((output, i) => {
      const draw = picture(output);
      expect(draw.serial).toBeGreaterThan(before[i]!.serial);
      expect(draw.time).toBe(before[i]!.time);
    });
    expect(second.shaderContextCounts().lost).toBe(0);
    for (const dispose of cleanup.splice(0).reverse()) await dispose();
    expect(second.shaderContextCounts()).toEqual({ live: 0, lost: 0 });
  });

  it('preserves count-only reservations from an older export', async () => {
    const original = Reflect.get(globalThis, symbol);
    const older = { count: 9 };
    vi.stubGlobal(symbol, older);
    vi.resetModules();
    const renderers: ReturnType<typeof createShaderRenderer>[] = [];
    try {
      const next = await import('./shaderRendering');
      const root = scope();
      const canvases: Surface[] = [];
      for (let i = 0; i < 9; i++) {
        const canvas = root.appendChild(document.createElement('canvas'));
        renderers.push(next.createShaderRenderer(canvas, shader, size));
        canvases.push(canvas as unknown as Surface);
        expect(direct()).toBe(9 + canvases.filter((c) => picture(c).gpu.surface === c).length);
        expect(older.count).toBe(direct());
      }
      expect(older.count).toBeLessThanOrEqual(16);
      for (const renderer of renderers) renderer.dispose();
      expect(older.count).toBe(9);
      expect(direct()).toBe(9);
      expect(next.shaderContextCounts()).toEqual({ live: 0, lost: 0 });
    } finally {
      for (const renderer of renderers) renderer.dispose();
      vi.stubGlobal(symbol, original);
      vi.resetModules();
    }
  });
});

// The first graphic is the sole one-layer candidate. Filling the other 13
// reservations makes the next graphic borrow its surface on a capped page.
function fillOtherScopes() {
  for (let i = 0; i < 13; i++) {
    const root = scope(false);
    raw(root);
    raw(root);
  }
  expect(page.live.length).toBe(14);
}

function expectNoError(root: HTMLElement | ShadowRoot) {
  const selector =
    '[role="alert"], [data-ograf-shader-error], [data-ograf-shader-error-message], [data-ograf-shader-fill-error], [data-ograf-effect-error]';
  if ('matches' in root) expect(root.matches(selector)).toBe(false);
  expect(root.querySelector(selector)).toBeNull();
}

function shaderHost(graphic: Graphic) {
  return graphic.shadowRoot!.querySelector<HTMLElement>('[data-ograf-layer-id]')!;
}

function mountedLayer(root: ShadowRoot) {
  const host = container(root);
  cleanup.push(() => disposeShader(host));
  mountShader(host, shader, size);
  return host;
}

describe('WebGL error ownership', () => {
  it.each([
    { fault: 'draw', first: 'healthy' },
    { fault: 'draw', first: 'failing' },
    { fault: 'mask upload', first: 'healthy' },
    { fault: 'mask upload', first: 'failing' },
  ])(
    'isolates a $fault error across graphics with the $first update first',
    async ({ fault, first }) => {
      const healthy = connect(bound());
      await load(healthy, 'non-realtime');
      fillOtherScopes();
      const failing = connect(bound());
      await load(failing, 'non-realtime');
      const gpu = picture(outputs(failing.shadowRoot!)[0]!).gpu;
      // Target the offending command, not the next caller of getError.
      let armed = true;
      if (fault === 'draw') {
        const upload = gpu.gl.uniform1f.getMockImplementation()!;
        gpu.gl.uniform1f.mockImplementation((location, value) => {
          upload(location, value);
          if (armed && location.name === 'gain' && value === 1.6) {
            armed = false;
            page.drawError = 1282;
          }
        });
      } else page.failMaskFor = failing.shadowRoot!;
      const good = () => healthy.updateAction({ data: { gain: 1.2 }, skipAnimation: true });
      const bad = () => failing.updateAction({ data: { gain: 1.6 }, skipAnimation: true });
      const responses = await Promise.all(first === 'healthy' ? [good(), bad()] : [bad(), good()]);
      const [ok, error] = first === 'healthy' ? responses : responses.reverse();
      if (fault === 'draw') {
        expect(armed).toBe(false);
        expect(page.drawError).toBe(0);
      } else expect(page.failMaskFor).toBeUndefined();
      expect([ok?.statusCode, error?.statusCode]).toEqual([200, 550]);
      expect(error?.statusMessage).toMatch(/1282/);
      expect(picture(outputs(healthy.shadowRoot!)[0]!).gain).toBe(1.2);
      expectNoError(healthy.shadowRoot!);
      await waitForElementContentReady(healthy.shadowRoot!);
    },
  );

  it.each(['healthy', 'failing'])(
    'isolates factory draw errors with the %s fence requested first',
    async (first) => {
      const healthy = raw(scope(false));
      fillOtherScopes();
      const failing = raw(scope(false));
      healthy.renderer.render(250);
      const fail = async () => {
        page.drawError = 1282;
        failing.renderer.render(500);
        await failing.renderer.completeFrame();
      };
      const wait = () => healthy.renderer.completeFrame();
      const pending = first === 'healthy' ? [wait(), fail()] : [fail(), wait()];
      const results = await Promise.allSettled(pending);
      if (first === 'failing') results.reverse();
      expect(page.drawError).toBe(0);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
      await expect(pending[first === 'healthy' ? 1 : 0]).rejects.toThrow(/1282/);
      expect(picture(healthy.output).time).toBe(0.5);
      await healthy.renderer.completeFrame();
    },
  );

  it.each(['draw', 'mask upload'])(
    'leaves an earlier healthy graphic fence intact after another graphic’s %s error',
    async (fault) => {
      reserveForLoops();
      const owner = connect(layer());
      await load(owner, 'non-realtime');
      expect(page.live.length).toBe(14);
      const borrower = connect(layer());
      await load(borrower, 'non-realtime');
      const healthy = shaderHost(owner);
      const failing = shaderHost(borrower);
      const root = borrower.shadowRoot!;
      renderShaderAtTime(healthy, 250);
      const first = waitForShadersComplete(owner.shadowRoot!);
      const second = (async () => {
        if (fault === 'draw') {
          page.drawError = 1282;
          renderShaderAtTime(failing, 500);
        } else {
          const mask = Object.assign(document.createElement('canvas'), { maskOwner: root });
          page.failMaskFor = root;
          setShaderCoverage(failing, mask);
          // Let the other layer submit work between upload and draw.
          await Promise.resolve();
          renderShaderAtTime(failing, 500);
        }
        await waitForShadersComplete(root);
      })();
      const follow = async () => {
        if (fault === 'mask upload') renderShaderAtTime(healthy, 350);
        await waitForShadersComplete(healthy);
      };
      const results = await Promise.allSettled([Promise.all([first, follow()]), second]);
      expect(page.failMaskFor).toBeUndefined();
      expect(page.drawError).toBe(0);
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
      await expect(second).rejects.toThrow(/1282/);
      expectNoError(owner.shadowRoot!);
      await waitForElementContentReady(owner.shadowRoot!);
    },
  );

  it('keeps a healthy wait valid when a new graphic fails during texture setup', async () => {
    const healthy = connect(layer());
    await load(healthy, 'non-realtime');
    fillOtherScopes();
    const root = healthy.shadowRoot!;
    const layerHost = root.querySelector<HTMLElement>('[data-ograf-layer-id]')!;
    renderShaderAtTime(layerHost, 250);
    const waiting = waitForShadersComplete(root);
    page.setupError = 1282;
    const newcomer = mountedLayer(scope(false));
    const failed = waitForShadersComplete(newcomer);
    const results = await Promise.allSettled([waiting, failed]);
    expect(page.setupError).toBe(0);
    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
    await expect(failed).rejects.toThrow(/1282/);
    expect(await healthy.goToTime({ timestamp: 500 })).toMatchObject({ statusCode: 200 });
    expect(picture(outputs(root)[0]!).time).toBe(1);
    expectNoError(root);
  });

  it('keeps an earlier graphic’s draw error when a new graphic initializes', async () => {
    reserveForLoops();
    const owner = connect(layer());
    await load(owner, 'non-realtime');
    expect(page.live.length).toBe(14);
    page.drawError = 1282;
    const failed = (async () => {
      renderShaderAtTime(shaderHost(owner), 500);
      await waitForShadersComplete(owner.shadowRoot!);
    })();
    const newcomer = connect(layer());
    const healthy = newcomer.shadowRoot!;
    const results = await Promise.allSettled([failed, waitForShadersComplete(healthy)]);
    expect(page.drawError).toBe(0);
    expect(results.map((r) => r.status)).toEqual(['rejected', 'fulfilled']);
    await expect(failed).rejects.toThrow(/1282/);
    expectNoError(healthy);
    await load(newcomer, 'non-realtime');
    expect(picture(outputs(healthy)[0]!).gain).toBe(0.4);
    expectNoError(healthy);
  });
});

it('reloads a released graphic away from its lost former surface and recovers the borrower', async () => {
  const graphic = connect(bound());
  await load(graphic, 'non-realtime');
  fillOtherScopes();
  const borrower = raw(scope(false));
  borrower.renderer.render(750);
  const before = picture(borrower.output);
  expect(await graphic.dispose()).toMatchObject({ statusCode: 200 });
  before.gpu.lose();
  try {
    await load(graphic, 'non-realtime', 1.3);
    const draw = picture(outputs(graphic.shadowRoot!)[0]!);
    expect(draw.gpu.lost).toBe(false);
    expect(draw.gpu === before.gpu).toBe(false);
    expect(draw.gain).toBe(1.3);
    expectNoError(graphic.shadowRoot!);
  } finally {
    before.gpu.restore();
  }
  await borrower.renderer.completeFrame();
  const recovered = picture(borrower.output);
  expect(recovered.serial).toBeGreaterThan(before.serial);
  expect(recovered.time).toBe(1.5);
  expect(picture(outputs(graphic.shadowRoot!)[0]!).gain).toBe(1.3);
});

describe('exact page limits', () => {
  function redraw(entries: ReturnType<typeof raw>[]) {
    for (const { renderer, output } of entries) {
      const before = picture(output);
      renderer.render(500);
      const after = picture(output);
      expect(after.gpu === before.gpu).toBe(true);
      expect(after.serial).toBeGreaterThan(before.serial);
      expect(after.time).toBe(1);
      expect(after.gpu.releases).not.toHaveBeenCalled();
    }
  }

  it.each(['scoped', 'detached'])(
    'refuses only the eleventh private %s output when Canvas2D is unavailable',
    async (kind) => {
      page.refuse2D = true;
      const create = () => raw(kind === 'scoped' ? scope() : null);
      const existing = Array.from({ length: 10 }, create);
      const pending = existing[0]!.renderer.completeFrame();
      let failure: unknown;
      try {
        create();
      } catch (error) {
        failure = error;
      }
      await pending;
      redraw(existing);
      expectLimits();
      expect(failure).toBeInstanceOf(Error);
      expect(String(failure)).toMatch(/context|limit|budget|2D/i);
      checkAccounting(existing.map((entry) => entry.output));
    },
  );

  it('bounds private detached outputs before the total limit is reached', () => {
    const entries = Array.from({ length: 11 }, () => raw(null));
    redraw(entries);
    expectLimits();
    checkAccounting(entries.map((entry) => entry.output));
  });

  it.each(['graphic', 'page'])('respects the %s limit after one refused WebGL context', (limit) => {
    const root = scope();
    const existing = Array.from({ length: limit === 'graphic' ? 8 : 10 }, () =>
      raw(limit === 'graphic' ? root : scope()),
    );
    page.refuseNextGL = true;
    let extra: ReturnType<typeof raw> | undefined;
    try {
      extra = raw(root);
    } catch (error) {
      expect(String(error)).toMatch(/context|WebGL|limit|budget/i);
    }
    expect(page.refuseNextGL).toBe(false);
    redraw(existing);
    expectLimits();
    if (extra) redraw([extra]);
    checkAccounting([...existing, ...(extra ? [extra] : [])].map((entry) => entry.output));
  });

  it('reserves all fourteen lost shared contexts and rejects only the newcomer', async () => {
    const owners = Array.from({ length: 14 }, () => raw(scope(false)));
    const originals = page.live;
    expect(originals.length).toBe(14);
    const before = owners.map(({ output }) => picture(output));
    for (const gpu of originals) gpu.lose();
    let failure: unknown;
    try {
      raw(scope(false));
    } catch (error) {
      failure = error;
    } finally {
      for (const gpu of originals) gpu.restore();
    }
    for (const [i, { renderer, output }] of owners.entries()) {
      await renderer.completeFrame();
      const recovered = picture(output);
      expect(recovered.gpu === before[i]!.gpu).toBe(true);
      expect(recovered.serial).toBeGreaterThan(before[i]!.serial);
    }
    redraw(owners);
    expectLimits();
    expect(failure).toBeInstanceOf(Error);
    expect(String(failure)).toMatch(/context|limit|budget|lost/i);
    expect(page.live.length).toBe(14);
    checkAccounting(owners.map((entry) => entry.output));
  });

  it('keeps ten direct outputs drawing while all four shared contexts are lost', async () => {
    const directOwners = Array.from({ length: 10 }, () => raw(scope()));
    const sharedOwners = Array.from({ length: 4 }, () => raw(scope(false)));
    const shared = sharedOwners.map(({ output }) => picture(output).gpu);
    expect(new Set(shared).size).toBe(4);
    expect(page.live.length).toBe(14);
    for (const gpu of shared) gpu.lose();
    try {
      const pending = directOwners[0]!.renderer.completeFrame();
      const newcomer = mountedLayer(scope(false));
      const result = await Promise.allSettled([pending, waitForShadersComplete(newcomer)]);
      redraw(directOwners);
      expectLimits();
      expect(result.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
      expect(newcomer.querySelector('[role="alert"]')?.textContent).toMatch(
        /context|limit|budget|lost/i,
      );
    } finally {
      for (const gpu of shared) gpu.restore();
    }
    redraw(sharedOwners);
    checkAccounting([...directOwners, ...sharedOwners].map((entry) => entry.output));
    expectLimits();
  });

  it('reports unavailable WebGL 2 on an empty page without WebGL', async () => {
    page.refuseGL = true;
    const unavailable = /WebGL\s*2.*unavailable|unavailable.*WebGL\s*2/i;
    expect(() => raw(null)).toThrow(unavailable);
    const graphic = connect(layer());
    const response = await graphic.load({
      renderType: 'realtime',
      data: {},
      renderCharacteristics: { resolution: size, frameRate: 10 },
    });
    expect(response?.statusCode).toBe(550);
    expect(response?.statusMessage).toMatch(unavailable);
    expect(page.contexts).toHaveLength(0);
  });
});

// Exhaust private slots first. Three busy pools leave one free shared slot.
// Its first graphic stays the unique lightest owner as more graphics join.
function reserveForLoops() {
  for (let i = 0; i < 10; i++) raw(scope());
  for (let i = 0; i < 3; i++) {
    const root = scope(false);
    for (let j = 0; j < 6; j++) raw(root);
  }
  expect(page.live.length).toBe(13);
}

async function playing(content: CompiledLayer) {
  const graphic = connect(content);
  await load(graphic, 'realtime');
  expect(await graphic.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
  return graphic;
}

describe('shared realtime loops', () => {
  it.each(['shader', 'fill', 'effect'])(
    'draws a realtime %s frame without reading WebGL errors',
    async (kind) => {
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      expect(page.live.length).toBe(14);
      const input = document.createElement('canvas');
      const authored = createRectangleLayer();
      if (kind === 'effect') {
        vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => async () => input);
        addEffect(authored, 'shader', { blendMode: 'normal' });
      }
      const graphic = await playing(
        kind === 'effect'
          ? layer(rectangle, { effects: authored.effects })
          : layer(kind === 'fill' ? fill : shader),
      );
      const reads = () =>
        page.contexts.reduce((n, gpu) => n + gpu.gl.getError.mock.calls.length, 0);
      // Finish checked play work before measuring the unchecked playback callbacks.
      await waitForShaderEffectStacksReady(graphic.shadowRoot!);
      for (let i = 0; i < 3; i++) {
        const peerOutput = outputs(peer.shadowRoot!)[0]!;
        const peerSerial = picture(peerOutput).serial;
        const output = outputs(graphic.shadowRoot!)[0];
        const start = kind === 'effect' ? page.effectDraws : picture(output!).serial;
        const before = reads();
        frame();
        await new Promise((resolve) => setTimeout(resolve, 0));
        expect(picture(peerOutput).serial).toBeGreaterThan(peerSerial);
        if (kind === 'effect') expect(page.effectDraws).toBeGreaterThan(start);
        else {
          const draw = picture(output!);
          expect(draw.serial).toBeGreaterThan(start);
          expect(draw.gain).toBe(0.4);
          if (kind === 'fill') expect(draw.coverage).toMatchObject({ slot: 'fill' });
        }
        expect(reads() - before).toBe(0);
      }
      expectNoError(graphic.shadowRoot!);
      expectNoError(peer.shadowRoot!);
    },
  );

  async function neighbors(inject = true) {
    reserveForLoops();
    const bad = await playing(layer(gainShader(1.9)));
    expect(page.live.length).toBe(14);
    const live = await playing(bound());
    const offline = connect(bound());
    await load(offline, 'non-realtime');
    if (inject) page.failGain = 1.9;
    return { bad, live, offline };
  }

  function faultyFrame() {
    const before = page.faults;
    frame();
    expect(page.faults).toBeGreaterThan(before);
  }

  it.each(['live', 'offline'] as const)(
    'protects a healthy %s graphic from repeated loop errors through update and seek',
    async (mode) => {
      const group = await neighbors();
      const healthy = group[mode];
      const root = healthy.shadowRoot!;
      faultyFrame();
      expect(
        await healthy.updateAction({ data: { gain: 1.25 }, skipAnimation: true }),
      ).toMatchObject({
        statusCode: 200,
      });
      faultyFrame();
      expect(await healthy.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
      const draw = picture(outputs(root)[0]!);
      expect(draw.time).toBeCloseTo(0.7);
      expect(draw.gain).toBe(1.25);
      await waitForElementContentReady(root);
      expectNoError(root);
      expectNoError(group[mode === 'live' ? 'offline' : 'live'].shadowRoot!);
    },
  );

  it.each(['owner', 'neighbors'])(
    'isolates two simultaneous loop error flags with the %s checked first',
    async (first) => {
      const { bad, live, offline } = await neighbors();
      page.loopErrors = [1280, 1282];
      const faulty = picture(outputs(bad.shadowRoot!)[0]!).gpu;
      faultyFrame();
      faultyFrame();
      expect(faulty.peakFlags).toBe(2);
      const checkOwner = async () => {
        const result = await bad.updateAction({ data: {}, skipAnimation: true });
        expect(result?.statusCode).toBe(550);
        expect(result?.statusMessage).toMatch(/1280|1282/);
      };
      if (first === 'owner') await checkOwner();
      for (const healthy of [live, offline]) {
        const root = healthy.shadowRoot!;
        expect(
          await healthy.updateAction({ data: { gain: 1.35 }, skipAnimation: true }),
        ).toMatchObject({ statusCode: 200 });
        expect(await healthy.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
        await waitForElementContentReady(root);
        expect(picture(outputs(root)[0]!).gain).toBe(1.35);
        expectNoError(root);
      }
      if (first === 'neighbors') await checkOwner();
      for (const healthy of [live, offline]) {
        await waitForShadersComplete(healthy.shadowRoot!);
        expectNoError(healthy.shadowRoot!);
      }
    },
  );

  function fillHost(graphic: Graphic) {
    return graphic.shadowRoot!.querySelector<HTMLElement>('[data-ograf-shader-slot-host="fill"]')!;
  }

  it.each(['live', 'offline'] as const)(
    'keeps a healthy %s fence valid when a faulty loop draws before its poll',
    async (mode) => {
      const group = await neighbors(false);
      const healthy = group[mode];
      const root = healthy.shadowRoot!;
      // Stop this graphic's loop before injection so it cannot replace the fenced picture.
      expect(await healthy.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
      page.failGain = 1.9;
      renderShaderAtTime(fillHost(healthy), 750);
      const output = outputs(root)[0]!;
      const submitted = picture(output);
      const pending = waitForShadersComplete(root);
      expect(submitted.gpu.fenced).toBeGreaterThanOrEqual(submitted.serial);
      faultyFrame();
      await pending;
      expect(picture(output).time).toBe(1.5);
      await waitForElementContentReady(root);
      expectNoError(root);
      expectNoError(group[mode === 'live' ? 'offline' : 'live'].shadowRoot!);
    },
  );

  it('loads a healthy newcomer while a realtime neighbor repeatedly fails', async () => {
    const { live, offline } = await neighbors();
    faultyFrame();
    faultyFrame();
    const newcomer = connect(layer(gainShader(1.4)));
    expectNoError(newcomer.shadowRoot!);
    await load(newcomer, 'realtime');
    expect(picture(outputs(newcomer.shadowRoot!)[0]!).gain).toBe(1.4);
    for (const graphic of [live, offline, newcomer]) expectNoError(graphic.shadowRoot!);
  });

  it.each(['updateAction', 'waitForElementContentReady'])(
    'delivers the loop error to its owner through %s after a healthy neighbor completes',
    async (boundary) => {
      const { bad, offline } = await neighbors();
      faultyFrame();
      faultyFrame();
      // A different graphic submits and checks its own frame before the owner waits.
      renderShaderAtTime(fillHost(offline), 250);
      await waitForShadersComplete(offline.shadowRoot!);
      expectNoError(offline.shadowRoot!);
      if (boundary === 'updateAction') {
        const result = await bad.updateAction({ data: {}, skipAnimation: true });
        expect(result?.statusCode).toBe(550);
        expect(result?.statusMessage).toMatch(/1282/);
      } else await expect(waitForElementContentReady(bad.shadowRoot!)).rejects.toThrow(/1282/);
      expectNoError(offline.shadowRoot!);
    },
  );
});

describe('shared texture and restoration errors', () => {
  it.each(['tint', 'image'] as const)(
    'isolates a late %s upload from another graphic’s pending fence',
    async (kind) => {
      const healthy = mountedLayer(scope(false));
      fillOtherScopes();
      const host = container(scope(false));
      cleanup.push(() => disposeShader(host));
      page.holdImages = true;
      mountShader(host, kind === 'image' ? imageShader : shader, size, false, kind === 'tint');
      const first = picture(outputs(host)[0]!);
      expect(first.image).toBeUndefined();
      renderShaderAtTime(healthy, 250);
      const pending = waitForShadersComplete(healthy);
      page.failUpload = kind;
      const submit = async () => {
        if (kind === 'tint') {
          setShaderTextTint(host, document.createElement('canvas'));
          await Promise.resolve();
          renderShaderAtTime(host, 500);
        } else {
          expect(page.decodes).toHaveLength(1);
          page.decodes.shift()!();
        }
        await waitForElementContentReady(host);
      };
      const failed = submit();
      // The healthy submission falls between the tint upload and its draw.
      const follow = async () => {
        renderShaderAtTime(healthy, 350);
        await waitForShadersComplete(healthy);
      };
      const results = await Promise.allSettled([Promise.all([pending, follow()]), failed]);
      expect(page.failUpload).toBeUndefined();
      expect(results.map((r) => r.status)).toEqual(['fulfilled', 'rejected']);
      await expect(failed).rejects.toThrow(/1282/);
      expect(picture(outputs(healthy)[0]!).time).toBe(0.7);
      expectNoError(healthy);
    },
  );

  it('attributes a restoration setup error to the first graphic while its neighbor recovers', async () => {
    const bad = mountedLayer(scope(false));
    const gpu = picture(outputs(bad)[0]!).gpu;
    fillOtherScopes();
    const healthy = mountedLayer(scope(false));
    renderShaderAtTime(healthy, 350);
    const before = picture(outputs(healthy)[0]!);
    gpu.lose();
    page.setupError = 1282;
    gpu.restore();
    expect(page.setupError).toBe(0);
    // The first listener rebuilds the original layer before the borrower.
    await waitForElementContentReady(healthy);
    expect(picture(outputs(healthy)[0]!).time).toBe(0.7);
    if (before.gpu === gpu)
      expect(picture(outputs(healthy)[0]!).serial).toBeGreaterThan(before.serial);
    await expect(waitForElementContentReady(bad)).rejects.toThrow(/1282/);
    expectNoError(healthy);
  });
});

describe('retired shader errors', () => {
  it.each(['newcomer', 'replacement'])(
    'discards a removed layer’s unread draw error with the %s mounted first',
    async (first) => {
      reserveForLoops();
      const anchor = mountedLayer(scope(false));
      expect(page.live.length).toBe(14);
      const old = mountedLayer(scope(false));
      page.drawError = 1282;
      renderShaderAtTime(old, 250);
      expect(page.drawError).toBe(0);
      disposeShader(old);
      expectNoError(old);
      outputs(old)[0]?.remove();
      expectNoError(old);
      const remount = () => mountShader(old, gainShader(1.3), size);
      if (first === 'replacement') remount();
      const newcomer = connect(layer(gainShader(1.6)));
      expectNoError(newcomer.shadowRoot!);
      await load(newcomer, 'realtime');
      expectNoError(old);
      if (first === 'newcomer') {
        await waitForElementContentReady(old);
        remount();
      }
      renderShaderAtTime(anchor, 350);
      await Promise.all(
        [old, anchor, newcomer.shadowRoot!].map((root) => waitForElementContentReady(root)),
      );
      expect(picture(outputs(old)[0]!).gain).toBe(1.3);
      expect(picture(outputs(newcomer.shadowRoot!)[0]!).gain).toBe(1.6);
      expect(picture(outputs(anchor)[0]!).time).toBe(0.7);
      for (const root of [old, anchor, newcomer.shadowRoot!]) expectNoError(root);
    },
  );
});

describe('offline draw counts', () => {
  it.each(['updateAction', 'goToTime'])(
    'bounds draws per layer during %s and draws nothing on subsequent waits',
    async (action) => {
      reserveForLoops();
      const peer = connect(layer());
      await load(peer, 'non-realtime');
      expect(page.live.length).toBe(14);
      const target = connect(
        layer(shader, { bindings: [{ dataKey: 'second', targetProperty: 'parameters.gain' }] }),
        bound(),
      );
      await load(target, 'non-realtime');
      const root = target.shadowRoot!;
      const start = page.drawGains.length;
      const update = action === 'updateAction';
      const result = update
        ? await target.updateAction({ data: { gain: 1.6, second: 1.2 }, skipAnimation: true })
        : await target.goToTime({ timestamp: 750 });
      expect(result?.statusCode).toBe(200);
      const draws = page.drawGains.slice(start);
      const canvases = outputs(root);
      expect(canvases.length).toBe(2);
      const pictures = canvases.map(picture);
      // The base updates the fill's uniforms before its mask. Seeks sample all layers twice.
      expect(draws.sort()).toEqual(update ? [1.2, 1.6, 1.6] : [0.4, 0.4, 0.5, 0.5]);
      expect(pictures.map((p) => p.gain).sort()).toEqual(update ? [1.2, 1.6] : [0.4, 0.5]);
      for (const draw of pictures) expect(draw.time).toBe(update ? 0 : 1.5);
      const after = page.drawGains.length;
      await waitForElementContentReady(root);
      await waitForShadersComplete(root);
      expect(page.drawGains.length).toBe(after);
      expectNoError(peer.shadowRoot!);
    },
  );
});

describe('recovery after a frame error', () => {
  it.each(['reported', 'unreported', 'unreported loop'])(
    'clears the %s error when the graphic is rebuilt after loss',
    async (state) => {
      reserveForLoops();
      const peer = connect(layer(gainShader(1.1)));
      await load(peer, 'non-realtime');
      expect(page.live.length).toBe(14);
      const graphic = connect(layer(gainShader(1.9)));
      const loop = state === 'unreported loop';
      await load(graphic, loop ? 'realtime' : 'non-realtime');
      const root = graphic.shadowRoot!;
      const output = outputs(root)[0]!;
      const gpu = picture(output).gpu;
      page.drawError = 1282;
      if (loop) frame();
      else renderShaderAtTime(shaderHost(graphic), 250);
      expect(page.drawError).toBe(0);
      if (state === 'reported') {
        const answer = await graphic.updateAction({ data: {}, skipAnimation: true });
        expect(answer?.statusCode).toBe(550);
        expect(answer?.statusMessage).toMatch(/1282/);
      }
      // No caller waits for either unreported submission before the loss.
      const before = gpu.serial;
      gpu.lose();
      gpu.restore();
      await waitForElementContentReady(root);
      const rebuilt = picture(outputs(root)[0]!);
      expect(rebuilt.serial).toBeGreaterThan(before);
      expect(rebuilt.gain).toBe(1.9);
      expectNoError(root);
      expect(await graphic.goToTime({ timestamp: 750 })).toMatchObject({ statusCode: 200 });
      expect(picture(outputs(root)[0]!).time).toBe(1.5);
      await waitForShadersComplete(root);
      await waitForElementContentReady(peer.shadowRoot!);
      expectNoError(root);
      expectNoError(peer.shadowRoot!);
    },
  );
});

function withEffect(element: Element, passes = 1) {
  const authored = createRectangleLayer();
  for (let i = 0; i < passes; i++) addEffect(authored, 'shader', { blendMode: 'normal' });
  return layer(element, { effects: authored.effects });
}

describe('effect inputs on a full page', () => {
  it('uploads and draws a slow loop capture without reading WebGL errors', async () => {
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    expect(page.live.length).toBe(14);
    const delayed = document.createElement('canvas');
    let hold = false;
    let started = false;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => async () => {
      if (!hold) return document.createElement('canvas');
      hold = false;
      started = true;
      await gate;
      return delayed;
    });
    // A moving canvas invalidates the cached capture on every content frame.
    const graphic = await playing(withEffect(shader));
    await waitForShaderEffectStacksReady(graphic.shadowRoot!);
    const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));
    const reads = () =>
      page.contexts.reduce((count, gpu) => count + gpu.gl.getError.mock.calls.length, 0);
    const before = reads();
    let uploads: number;
    const peerOutput = outputs(peer.shadowRoot!)[0]!;
    hold = true;
    try {
      frame();
      await turn();
      expect(started).toBe(true);
      const serial = picture(peerOutput).serial;
      frame();
      for (let i = 0; i < 3; i++) await turn();
      expect(picture(peerOutput).serial).toBeGreaterThan(serial);
      expect(page.effectCaptures.has(delayed as unknown as Surface)).toBe(false);
      uploads = page.effectUploads;
    } finally {
      release();
      // Drain both the delayed revision and any frame queued behind it before teardown.
      await turn();
    }
    expect(page.effectUploads).toBeGreaterThan(uploads);
    expect(page.effectCaptures.has(delayed as unknown as Surface)).toBe(true);
    const afterRelease = page.effectDraws;
    frame();
    await turn();
    expect(page.effectDraws).toBeGreaterThan(afterRelease);
    expect(reads() - before).toBe(0);
    expectNoError(graphic.shadowRoot!);
    expectNoError(peer.shadowRoot!);
  });

  it('charges an offline effect input upload error only to the graphic with the effect', async () => {
    reserveForLoops();
    const healthy = connect(layer());
    await load(healthy, 'non-realtime');
    expect(page.live.length).toBe(14);
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation(
      () => async () => document.createElement('canvas'),
    );
    const graphic = connect(withEffect(rectangle));
    await load(graphic, 'non-realtime');
    renderShaderAtTime(shaderHost(healthy), 350);
    const waiting = waitForShadersComplete(healthy.shadowRoot!).then(() => {
      expect(page.failUpload, 'the effect upload must precede healthy completion').toBeUndefined();
    });
    page.failUpload = 'effect';
    const seek = graphic.goToTime({ timestamp: 750 });
    const [, answer] = await Promise.all([waiting, seek]);
    expect(page.failUpload).toBeUndefined();
    expect(answer?.statusCode).toBe(550);
    expect(answer?.statusMessage).toMatch(/1282/);
    expect(picture(outputs(healthy.shadowRoot!)[0]!).time).toBe(0.7);
    expect(await healthy.goToTime({ timestamp: 500 })).toMatchObject({ statusCode: 200 });
    expectNoError(healthy.shadowRoot!);
  });
});

const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

function holdOnce() {
  let remaining = 0;
  let started = false;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  return {
    arm(pass = 1) {
      remaining = pass;
    },
    get started() {
      return started;
    },
    wait() {
      if (!remaining || --remaining) return;
      started = true;
      return gate;
    },
    release,
  };
}

const sources = [
  { kind: 'shader', element: shader, targetProperty: 'parameters.gain' },
  { kind: 'fill', element: fill, targetProperty: 'fill.parameters.gain' },
  // The scene model exposes strokePaint on text only.
  {
    kind: 'stroke',
    element: createTextElement({ content: 'NEWS', strokeWidth: 4, strokePaint: shader }),
    targetProperty: 'strokePaint.parameters.gain',
  },
] as const;

function capturedLayer(source: (typeof sources)[number]) {
  const hold = holdOnce();
  const gains = new Map<Surface, number | undefined>();
  let delayed: Surface | undefined;
  vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
    // Sample synchronously, before a delayed capture or source update can finish.
    const snapshot = document.createElement('canvas');
    gains.set(snapshot as unknown as Surface, outputs(host)[0]?.picture?.gain);
    const gate = hold.wait();
    if (gate) {
      delayed = snapshot as unknown as Surface;
      await gate;
    }
    return snapshot;
  });
  const entry = withEffect(source.element);
  entry.bindings = [{ dataKey: 'gain', targetProperty: source.targetProperty }];
  const graphic = connect(entry);
  const gain = () => {
    const output = graphic.shadowRoot!.querySelector(
      '[data-ograf-shader-effect-output]',
    ) as unknown as Surface;
    expect(output.style.display).toBe('block');
    expect(output.effectInput).toBeDefined();
    return gains.get(output.effectInput!);
  };
  return { graphic, hold, gain, usedDelayed: () => !!delayed && page.effectCaptures.has(delayed) };
}

describe('visible shader effect input', () => {
  it.each(sources.flatMap((source) => [false, true].map((busy) => ({ ...source, busy }))))(
    'presents the updated $kind through its effect without another frame, busy = $busy',
    async (source) => {
      if (source.busy) {
        reserveForLoops();
        await playing(layer(gainShader(1.1)));
        expect(page.live.length).toBe(14);
      }
      const { graphic, hold, gain } = capturedLayer(source);
      await load(graphic, 'realtime');
      expect(gain()).toBe(0.5);
      if (source.busy) {
        hold.arm();
        frame();
        await turn();
      }
      const busyAtUpdate = hold.started;
      const updating = graphic
        .updateAction({ data: { gain: 1.7 }, skipAnimation: true })
        .then((answer) => ({ answer, visible: gain() }));
      if (source.busy) {
        await turn();
        hold.release();
      }
      const { answer, visible } = await updating;
      expect(busyAtUpdate).toBe(source.busy);
      expect(answer?.statusCode).toBe(200);
      expect(visible).toBe(1.7);
      expectNoError(graphic.shadowRoot!);
    },
  );

  it.each(sources)(
    'finishes a delayed $kind effect capture in the loop without reading errors',
    async (source) => {
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      expect(page.live.length).toBe(14);
      const { graphic, hold, gain, usedDelayed } = capturedLayer(source);
      await load(graphic, 'realtime');
      expect(await graphic.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
      await waitForShaderEffectStacksReady(graphic.shadowRoot!);
      const reads = () =>
        page.contexts.reduce((n, gpu) => n + gpu.gl.getError.mock.calls.length, 0);
      const before = reads();
      const peerOutput = outputs(peer.shadowRoot!)[0]!;
      const old = picture(peerOutput).serial;
      hold.arm();
      try {
        frame();
        for (let i = 0; i < 3; i++) await turn();
        expect(hold.started).toBe(true);
        expect(picture(peerOutput).serial).toBeGreaterThan(old);
      } finally {
        hold.release();
        await turn();
      }
      expect(usedDelayed()).toBe(true);
      for (let i = 0; i < 2; i++) {
        const start = page.effectDraws;
        frame();
        await turn();
        expect(page.effectDraws).toBeGreaterThan(start);
      }
      expect(gain()).toBe(0.5);
      expect(reads() - before).toBe(0);
      expectNoError(graphic.shadowRoot!);
    },
  );
});

describe('shared graphic boundaries', () => {
  it.each(['goToTime', 'load'])(
    'reports a single %s draw error in the same task as a healthy frame',
    async (action) => {
      reserveForLoops();
      const owner = await playing(layer(gainShader(1.7)));
      expect(page.live.length).toBe(14);
      const neighbor = await playing(layer(gainShader(1.1)));
      const output = outputs(owner.shadowRoot!)[0]!;
      const before = picture(output).serial;
      frame();
      expect(picture(output).serial).toBeGreaterThan(before);
      page.drawErrorGain = 1.7;
      page.drawError = 1282;
      const result = await (action === 'goToTime'
        ? owner.goToTime({ timestamp: 750 })
        : owner.load({
            renderType: 'realtime',
            data: {},
            renderCharacteristics: { resolution: size, frameRate: 10 },
          }));
      expect(page.drawError).toBe(0);
      expect(await neighbor.updateAction({ data: {}, skipAnimation: true })).toMatchObject({
        statusCode: 200,
      });
      expect(await neighbor.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
      expect(picture(outputs(neighbor.shadowRoot!)[0]!).gain).toBe(1.1);
      expectNoError(neighbor.shadowRoot!);
      expect(result?.statusCode).toBe(550);
      expect(result?.statusMessage).toMatch(/1282/);
    },
  );

  it('keeps the first layer’s error when its last drawing sibling leaves before the first borrower', async () => {
    reserveForLoops();
    const root = scope(false);
    const first = raw(root);
    const last = raw(root);
    expect(page.live.length).toBe(14);
    expect(picture(first.output).gpu === picture(last.output).gpu).toBe(true);
    page.drawError = 1282;
    first.renderer.render(200);
    expect(page.drawError).toBe(0);
    last.renderer.render(250);
    expect(picture(last.output).time).toBe(0.5);
    last.renderer.dispose();
    const borrower = raw(scope(false));
    await borrower.renderer.completeFrame();
    expect(picture(borrower.output).gain).toBe(0.4);
    await expect(first.renderer.completeFrame()).rejects.toThrow(/1282/);
  });

  it('reloads a disposed graphic on the least used surface while borrowers stay behind', async () => {
    for (let i = 0; i < 10; i++) raw(scope());
    const owner = connect(layer(gainShader(1.3)));
    await load(owner, 'realtime');
    const original = picture(outputs(owner.shadowRoot!)[0]!).gpu;
    const group = (n: number) => {
      const root = scope(false);
      return Array.from({ length: n }, () => raw(root));
    };
    const others = [...group(2), ...group(3), ...group(4)];
    expect(page.live.length).toBe(14);
    const borrowers = group(5);
    expect(await owner.dispose()).toMatchObject({ statusCode: 200 });
    const counts = new Map<DrawContext, number>();
    for (const { output } of [...others, ...borrowers]) {
      const gpu = picture(output).gpu;
      counts.set(gpu, (counts.get(gpu) ?? 0) + 1);
    }
    const min = Math.min(...counts.values());
    await load(owner, 'realtime');
    const draw = picture(outputs(owner.shadowRoot!)[0]!);
    expect(draw.gain).toBe(1.3);
    expect(counts.get(draw.gpu), 'reload must select an existing minimum-load context').toBe(min);
    if ((counts.get(original) ?? 0) > min) expect(draw.gpu === original).toBe(false);
    for (const { renderer, output } of borrowers) {
      renderer.render(350);
      expect(picture(output).time).toBe(0.7);
    }
  });

  async function sharedPlayback() {
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    expect(page.live.length).toBe(14);
    const owner = await playing(
      layer(shader, { bindings: [{ dataKey: 'gain', targetProperty: 'parameters.gain' }] }),
    );
    const root = owner.shadowRoot!;
    const output = outputs(root)[0]!;
    expect(picture(output).gpu.surface === output).toBe(false);
    const neighbor = outputs(peer.shadowRoot!)[0]!;
    const update = (gain: number) => owner.updateAction({ data: { gain }, skipAnimation: true });
    return { root, output, update, peer, neighbor };
  }

  it('tolerates a one-shot shared loop draw error through the next wait and update', async () => {
    const { root, output, update, peer, neighbor } = await sharedPlayback();
    const reads = () => page.contexts.reduce((n, gpu) => n + gpu.gl.getError.mock.calls.length, 0);
    const before = reads();
    const previous = picture(output).serial;
    page.drawErrorGain = 0.5;
    page.drawError = 1282;
    frame();
    await turn();
    expect(picture(output).serial).toBeGreaterThan(previous);
    expect(page.drawError).toBe(0);
    expect(reads()).toBe(before);
    const retained = picture(neighbor);
    expect(retained.gain).toBe(1.1);

    await waitForShadersComplete(root);
    expectNoError(root);
    expect(await update(1.7)).toMatchObject({ statusCode: 200 });
    expect(picture(output).gain).toBe(1.7);
    expectNoError(root);
    expect(picture(neighbor) === retained).toBe(true);
    await waitForShadersComplete(peer.shadowRoot!);
    expectNoError(peer.shadowRoot!);
  });

  it('reports a one-shot shared update draw error after the frame without affecting its neighbor', async () => {
    const { output, update, peer, neighbor } = await sharedPlayback();
    const previous = picture(output).serial;
    frame();
    // Let the frame finish before the update. No further loop frame runs before the answer.
    await turn();
    expect(picture(output).serial).toBeGreaterThan(previous);
    const retained = picture(neighbor);
    page.drawErrorGain = 1.7;
    page.drawError = 1282;
    const failed = await update(1.7);
    expect(page.drawError, 'the changed draw must run before the answer').toBe(0);
    expect(failed?.statusCode).toBe(550);
    expect(failed?.statusMessage).toMatch(/1282/);
    expect(picture(neighbor) === retained).toBe(true);
    expect(await peer.updateAction({ data: {}, skipAnimation: true })).toMatchObject({
      statusCode: 200,
    });
    expect(picture(neighbor).gain).toBe(1.1);
    expectNoError(peer.shadowRoot!);
  });

  it.each(['persistent shared', 'transient direct'])(
    'handles a %s error on the live update immediately after a frame',
    async (kind) => {
      const directOutput = kind === 'transient direct';
      if (!directOutput) reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      if (!directOutput) expect(page.live.length).toBe(14);
      const owner = await playing(
        layer(shader, { bindings: [{ dataKey: 'gain', targetProperty: 'parameters.gain' }] }),
      );
      const root = owner.shadowRoot!;
      const output = outputs(root)[0]!;
      expect(picture(output).gpu.surface === output).toBe(directOutput);
      frame();
      const neighbor = outputs(peer.shadowRoot!)[0]!;
      const retained = picture(neighbor);
      const start = page.drawGains.length;
      if (kind === 'persistent shared') page.failGain = 1.7;
      else {
        page.drawErrorGain = 1.7;
        page.drawError = 1282;
      }
      const result = await owner.updateAction({ data: { gain: 1.7 }, skipAnimation: true });
      const draws = page.drawGains.slice(start).filter((gain) => gain === 1.7).length;
      expect(draws, 'the update must submit the changed gain before answering').toBeGreaterThan(0);
      expect(page.drawError).toBe(0);
      expect(picture(neighbor) === retained).toBe(true);
      await waitForShadersComplete(peer.shadowRoot!);
      expectNoError(peer.shadowRoot!);
      if (kind === 'persistent shared') expect(page.faults).toBe(draws);
      expect(result?.statusCode).toBe(550);
      expect(result?.statusMessage).toMatch(/1282/);
    },
  );
});

describe('checked shader requests', () => {
  for (const to of ['realtime', 'non-realtime'] as const) {
    it.each(['image', 'fill', 'text fill', 'text stroke'])(
      'includes the ready %s under its effect when switching to ' + to,
      async (kind) => {
        const snapshots = new Map<Surface, boolean>();
        const hasSource = (out: Surface) => {
          const draw = picture(out);
          return kind === 'image'
            ? (draw.image as HTMLImageElement | undefined)?.complete === true
            : (draw.coverage as { slot?: string } | undefined)?.slot ===
                (kind === 'text stroke' ? 'stroke' : 'fill');
        };
        // Sample synchronously where selfStyledCapture calls toDataURL. The fixture carries this
        // specific snapshot through the padded input, texture upload, blend and final output.
        vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
          const snapshot = document.createElement('canvas');
          snapshots.set(snapshot as unknown as Surface, hasSource(outputs(host)[0]!));
          return snapshot;
        });
        const source =
          kind === 'image'
            ? imageShader
            : kind === 'fill'
              ? fill
              : kind === 'text fill'
                ? createTextElement({ content: 'NEWS', fill: shader })
                : createTextElement({ content: 'NEWS', strokeWidth: 4, strokePaint: shader });
        const owner = connect(withEffect(source));
        await waitForElementContentReady(owner.shadowRoot!);
        await load(owner, to === 'realtime' ? 'non-realtime' : 'realtime');
        expect(await owner.goToTime({ timestamp: 700 })).toMatchObject({ statusCode: 200 });
        const root = owner.shadowRoot!;
        const visible = () => {
          const output = root.querySelector(
            '[data-ograf-shader-effect-output]',
          ) as unknown as Surface;
          expect(output.style.display).toBe('block');
          expect(output.effectInput).toBeDefined();
          return snapshots.get(output.effectInput!);
        };
        expect(visible()).toBe(true);
        // Already decoded sources can be reused. Hold only new decodes while the effect starts.
        page.holdImages = true;
        const pending = load(owner, to);
        await turn();
        page.holdImages = false;
        for (const decode of page.decodes.splice(0)) decode();
        await pending;
        expect(hasSource(outputs(root)[0]!)).toBe(true);
        const atLoad = visible();
        expect(await owner.goToTime({ timestamp: 0 })).toMatchObject({ statusCode: 200 });
        expect({ atLoad, atZero: visible() }).toEqual({ atLoad: true, atZero: true });
      },
    );
  }

  // A full page with the peer on the least occupied surface. No frame() during updateAction.
  async function withPeer(entry: CompiledLayer) {
    reserveForLoops();
    const peer = connect(layer());
    await load(peer, 'realtime');
    const owner = connect(entry);
    await load(owner, 'realtime');
    const output = outputs(owner.shadowRoot!)[0]!;
    const neighbor = outputs(peer.shadowRoot!)[0]!;
    // Old revisions allocate separate surfaces. Exercise the same public actions there.
    if (page.live.length === 14) expect(picture(output).gpu === picture(neighbor).gpu).toBe(true);
    return { owner, peer, output };
  }

  it.each(['shader', 'fill', 'effect upload', 'effect draw'])(
    'reports a one-shot %s error in an awaited update with an effect',
    async (kind) => {
      let sourceFaultConsumed = false;
      vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
        if (outputs(host)[0]?.picture?.gain === 1.7 && page.drawError === 0)
          sourceFaultConsumed = true;
        return document.createElement('canvas');
      });
      const entry = withEffect(kind === 'fill' ? fill : shader);
      entry.bindings = [
        {
          dataKey: 'gain',
          targetProperty: kind === 'fill' ? 'fill.parameters.gain' : 'parameters.gain',
        },
      ];
      const { peer, owner, output } = await withPeer(entry);
      expect(picture(output).gain).toBe(0.5);
      let fired = false;
      if (kind === 'effect upload') page.failUpload = 'effect';
      else if (kind === 'effect draw') {
        // Arm only the stage draw that follows the new input upload, after all its setup draws.
        const before = page.effectUploads;
        const gl = picture(output).gpu.gl;
        const original = gl.drawArrays.getMockImplementation()!;
        gl.drawArrays.mockImplementation((...args) => {
          if (page.effectUploads > before && !fired) {
            page.drawError = 1282;
            fired = true;
          }
          return original(...args);
        });
      } else {
        page.drawErrorGain = 1.7;
        page.drawError = 1282;
      }
      const result = await owner.updateAction({ data: { gain: 1.7 }, skipAnimation: true });
      if (kind === 'shader' || kind === 'fill')
        expect(sourceFaultConsumed, 'the changed draw must precede its capture').toBe(true);
      expect(page.drawError).toBe(0);
      expect(page.failUpload).toBeUndefined();
      if (kind === 'effect draw') expect(fired).toBe(true);
      expect(await peer.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
      expect(result?.statusCode).toBe(550);
      expect(result?.statusMessage).toMatch(/1282/);
    },
  );

  it('reports a mask upload error when a data update changes the text with no loop frame', async () => {
    const text = createTextElement({ fill: shader, content: 'OLD' });
    const { owner, peer } = await withPeer(
      layer(text, { bindings: [{ dataKey: 'news', targetProperty: 'content' }] }),
    );
    page.failMaskFor = owner.shadowRoot!;
    const result = await owner.updateAction({ data: { news: 'NEW' }, skipAnimation: true });
    expect(page.failMaskFor).toBeUndefined();
    expect(await peer.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
    expect(result?.statusCode).toBe(550);
    expect(result?.statusMessage).toMatch(/1282/);
  });

  it('checks the only remaining graphic as a single owner after the other graphic leaves', async () => {
    const { owner, peer, output } = await withPeer(layer());
    const gpu = picture(output).gpu;
    expect(await peer.dispose()).toMatchObject({ statusCode: 200 });
    page.drawError = 1282;
    frame();
    expect(page.drawError).toBe(0);
    expect(picture(output).gpu === gpu).toBe(true);
    await expect(waitForShadersComplete(owner.shadowRoot!)).rejects.toThrow(/1282/);
  });

  it.each(['departing', 'remaining'])(
    'attributes a last shared frame error to the %s graphic after departure',
    async (who) => {
      const { owner, peer, output } = await withPeer(layer(gainShader(1.6)));
      const retained = picture(output).gpu;
      const departing = outputs(peer.shadowRoot!)[0]!;
      const previous = picture(departing).serial;
      const start = page.faults;
      if (who === 'departing') {
        page.drawErrorGain = 0.4;
        page.drawError = 1282;
      } else page.failGain = 1.6;
      frame();
      expect(picture(departing).serial).toBeGreaterThan(previous);
      expect(page.drawError).toBe(0);
      if (who === 'remaining') expect(page.faults).toBeGreaterThan(start);
      expect(await peer.dispose()).toMatchObject({ statusCode: 200 });
      expect(picture(output).gpu === retained).toBe(true);
      const waiting = waitForShadersComplete(owner.shadowRoot!);
      if (who === 'remaining') await expect(waiting).rejects.toThrow(/1282/);
      else {
        await waiting;
        expectNoError(owner.shadowRoot!);
        expect(picture(output).gain).toBe(1.6);
      }
    },
  );

  it('checks a single owner after a potential borrower is refused a 2D destination', async () => {
    reserveForLoops();
    const owner = await playing(layer(gainShader(1.6)));
    const output = outputs(owner.shadowRoot!)[0]!;
    const gpu = picture(output).gpu;
    expect(page.live.length).toBe(14);
    const host = container(scope(false));
    cleanup.push(() => disposeShader(host));
    page.refuse2D = true;
    try {
      mountShader(host, shader, size);
    } finally {
      page.refuse2D = false;
    }
    // Older runtimes may fall back to a private context. It never joins the owner.
    const attempted = outputs(host)[0]!;
    expect(attempted.picture?.gpu === gpu).toBe(false);
    page.drawErrorGain = 1.6;
    page.drawError = 1282;
    frame();
    expect(page.drawError).toBe(0);
    expect(picture(output).gpu === gpu).toBe(true);
    await expect(waitForShadersComplete(owner.shadowRoot!)).rejects.toThrow(/1282/);
  });

  it('does not flush a later update from a stack removed at the font await', async () => {
    vi.resetModules();
    const [runtime, fx, gl, copy] = await Promise.all([
      import('./GraphicElement'),
      import('./shaderEffectCompositing'),
      import('./shaderRendering'),
      import('./selfStyledCapture'),
    ]);
    const owner = connectUsing(runtime.GraphicElement, layer());
    await load(owner, 'realtime');
    const host = owner.shadowRoot!.querySelector<HTMLElement>('[data-ograf-layer-id]')!;
    const out = outputs(host)[0]!;
    vi.spyOn(copy, 'selfStyledCapture').mockImplementation(
      () => async () => document.createElement('canvas'),
    );
    // Even an empty font list yields. Retire the effect and queue new uniforms on the same host.
    fx.applyShaderEffectStack(host, withEffect(shader).effects, 750);
    fx.removeShaderEffectStack(host);
    expect(gl.updateShaderParameters(host, gainShader(1.7))).toBe(true);
    const before = picture(out).serial;
    const stageDraws = page.effectDraws;
    await turn();
    const after = picture(out).serial;
    expect(host.querySelector('[data-ograf-shader-effect-output]')).toBeNull();
    frame();
    await gl.waitForShadersComplete(host);
    expect(picture(out).gain).toBe(1.7);
    expect(after).toBe(before);
    expect(page.effectDraws).toBe(stageDraws);
  });
});

const boundEffect = () =>
  ({
    ...withEffect(shader),
    bindings: [{ dataKey: 'gain', targetProperty: 'parameters.gain' }],
  }) satisfies CompiledLayer;

describe('pictures at a fixed timeline time', () => {
  it.each(['gain', 'text'])(
    'shows the last offline %s update through its effect without seeking',
    async (kind) => {
      const snapshots = new Map<Surface, string | number | undefined>();
      vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
        const copy = document.createElement('canvas');
        const draw = outputs(host)[0]?.picture;
        snapshots.set(
          copy as unknown as Surface,
          kind === 'gain' ? draw?.gain : (draw?.coverage as { text?: string } | undefined)?.text,
        );
        return copy;
      });
      const entry =
        kind === 'gain'
          ? boundEffect()
          : withEffect(createTextElement({ content: 'OLD', fill: shader }));
      if (kind === 'text') entry.bindings = [{ dataKey: 'news', targetProperty: 'content' }];
      const owner = connect(entry);
      await waitForElementContentReady(owner.shadowRoot!);
      await load(owner, 'non-realtime');
      const seen = [];
      for (const value of kind === 'gain' ? [0.8, 1.7] : ['EAST', 'WEST']) {
        const result = await owner.updateAction({
          data: kind === 'gain' ? { gain: value } : { news: value },
          skipAnimation: true,
        });
        expect(result?.statusCode).toBe(200);
        const output = owner.shadowRoot!.querySelector(
          '[data-ograf-shader-effect-output]',
        ) as unknown as Surface;
        expect(output.style.display).toBe('block');
        expect(output.effectInput).toBeDefined();
        seen.push(snapshots.get(output.effectInput!));
      }
      expect(seen).toEqual(kind === 'gain' ? [0.8, 1.7] : ['EAST', 'WEST']);
    },
  );

  it.each(['one picture per playing frame', 'two pictures per live gain update'])(
    'takes at most %s',
    async (kind) => {
      const copy = vi.fn(async () => document.createElement('canvas'));
      vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => copy);
      const owner = await playing(boundEffect());
      await waitForShaderEffectStacksReady(owner.shadowRoot!);
      let total = 0;
      for (let i = 0; i < 4; i++) {
        const start = copy.mock.calls.length;
        frame();
        await turn();
        const count = copy.mock.calls.length - start;
        expect(count).toBeLessThanOrEqual(1);
        total += count;
      }
      expect(total).toBeGreaterThan(0);
      if (kind === 'one picture per playing frame') return;
      await waitForShaderEffectStacksReady(owner.shadowRoot!);
      const before = copy.mock.calls.length;
      expect(await owner.updateAction({ data: { gain: 1.7 }, skipAnimation: true })).toMatchObject({
        statusCode: 200,
      });
      await turn();
      expect(copy.mock.calls.length - before).toBeLessThanOrEqual(2);
    },
  );
});

describe('requests queued behind playback', () => {
  it.each(['fill', 'effect'].flatMap((kind) => [false, true].map((extra) => ({ kind, extra }))))(
    'reports a queued $kind upload error with another frame = $extra',
    async ({ kind, extra }) => {
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      const hold = holdOnce();
      let fired = false;
      const paint = kind === 'fill';
      if (paint) {
        vi.spyOn(masks, 'createShaderPaintMask').mockImplementation(
          (host, element, _size, options) => ({
            ready: Promise.resolve(),
            dispose() {},
            textTint: () => null,
            update: async () => {
              const pending = hold.wait();
              if (pending) await pending;
              if (!fired && element.type === 'text' && element.content === 'NEW') {
                page.failMaskFor = host.getRootNode();
                fired = true;
              }
              return Object.assign(document.createElement('canvas'), {
                slot: options?.slot,
                maskOwner: host.getRootNode(),
              });
            },
          }),
        );
      } else {
        vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => async () => {
          const pending = hold.wait();
          if (pending) await pending;
          else if (hold.started && !fired) {
            // Only the next capture can arm the fault. The held input must upload normally.
            fired = true;
            page.failUpload = 'effect';
          }
          return document.createElement('canvas');
        });
      }
      const entry = paint
        ? layer(createTextElement({ content: 'OLD', fill: shader }), {
            bindings: [{ dataKey: 'news', targetProperty: 'content' }],
          })
        : boundEffect();
      const owner = await playing(entry);
      if (page.live.length === 14)
        expect(
          picture(outputs(owner.shadowRoot!)[0]!).gpu ===
            picture(outputs(peer.shadowRoot!)[0]!).gpu,
        ).toBe(true);
      await waitForElementContentReady(owner.shadowRoot!);
      // Start a loop frame just as the update's initial readiness wait returns.
      // Starting it before updateAction would block the update at that first wait.
      const ready = contentRendering.waitForElementContentReady;
      vi.spyOn(contentRendering, 'waitForElementContentReady').mockImplementationOnce(
        async (root, ...args) => {
          await ready(root, ...args);
          hold.arm();
          frame();
          await turn();
        },
      );
      const host = shaderHost(owner);
      const initial = host.dataset.ografRenderedElement;
      const updating = owner.updateAction({
        data: paint ? { news: 'NEW' } : { gain: 1.7 },
        skipAnimation: true,
      });
      try {
        for (let i = 0; i < 12 && host.dataset.ografRenderedElement === initial; i++) await turn();
        expect(hold.started).toBe(true);
        expect(
          host.dataset.ografRenderedElement,
          'the update must arrive while playback is busy',
        ).not.toBe(initial);
        if (extra) {
          frame();
          await turn();
        }
        expect(fired).toBe(false);
      } finally {
        hold.release();
      }
      const answer = await updating;
      expect(fired).toBe(true);
      expect(page.failMaskFor).toBeUndefined();
      expect(page.failUpload).toBeUndefined();
      expect(await peer.goToTime({ timestamp: 350 })).toMatchObject({ statusCode: 200 });
      expectNoError(peer.shadowRoot!);
      expect(answer?.statusCode).toBe(550);
      expect(answer?.statusMessage).toMatch(/1282/);
    },
  );
});

function errorReads() {
  return page.contexts.reduce((n, gpu) => n + gpu.gl.getError.mock.calls.length, 0);
}

function playbackDocument() {
  const prior = document;
  const doc = Object.assign(new EventTarget(), prior);
  const view = Object.assign(new EventTarget(), {
    document: doc,
    getComputedStyle,
    requestAnimationFrame,
    cancelAnimationFrame,
    performance,
    setTimeout,
    clearTimeout,
  });
  vi.stubGlobal('document', Object.assign(doc, { defaultView: view }));
  cleanup.push(() => {
    vi.stubGlobal('document', prior);
  });
}

describe('playback origins', () => {
  it('runs a pointer Function with a bound gain on every playing frame without reading errors', async () => {
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    playbackDocument();
    // Replace only the isolated JS worker. Real pointer input, pacing, data commits and draws run.
    const ticks: number[] = [];
    vi.spyOn(sandbox, 'createLogicFunctionSandbox').mockImplementation(() => ({
      ready: Promise.resolve(),
      dispose() {},
      async invoke(ctx) {
        if (ctx.event.type === 'tick' && ctx.pointer) {
          const gain = ctx.pointer.x / size.width;
          ticks.push(gain);
          return { data: { value: gain }, wakeAt: ctx.nowMs + 16 };
        }
        return { wakeAt: ctx.nowMs + 16 };
      },
    }));
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    expect(page.live.length).toBe(14);
    const owner = connectConfigured(
      GraphicElement,
      [
        {
          id: 'pointer',
          name: 'Pointer',
          version: 1,
          type: 'javascript',
          enabled: true,
          pointer: true,
          source:
            '(ctx) => ctx.pointer ? {data:{value:ctx.pointer.x/640},wakeAt:ctx.nowMs+16} : {wakeAt:ctx.nowMs+16}',
          inputs: {},
          outputs: { value: 'gain' },
          actions: [],
          emits: {},
          media: {},
          initialState: {},
        },
      ],
      layer(shader, { bindings: [{ dataKey: 'gain', targetProperty: 'parameters.gain' }] }),
    );
    await load(owner, 'realtime');
    expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    await turn();
    const output = outputs(owner.shadowRoot!)[0]!;
    const neighbor = outputs(peer.shadowRoot!)[0]!;
    if (page.live.length === 14) expect(picture(output).gpu === picture(neighbor).gpu).toBe(true);
    const before = errorReads();
    const seen = [];
    for (const x of [0.2, 0.3, 0.4, 0.6, 0.7]) {
      expect(owner.applySharedInput({ type: 'pointer-move', position: { x, y: 0.5 } })).toBe(true);
      now += 25;
      frame();
      await turn();
      seen.push(picture(output).gain);
    }
    expect(ticks).toEqual([0.2, 0.3, 0.4, 0.6, 0.7]);
    expect(new Set(seen).size, JSON.stringify(seen)).toBeGreaterThanOrEqual(4);
    expect(errorReads() - before).toBe(0);
    expectNoError(owner.shadowRoot!);
  });

  it.each(['timeline', 'clock', 'text animation'])(
    'plays a %s on a full page without reading errors',
    async (kind) => {
      playbackDocument();
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      expect(page.live.length).toBe(14);
      const entry =
        kind === 'timeline'
          ? layer(fill, {
              animationTracks: {
                'fill.parameters.gain': [
                  { id: 'a', frame: 0, value: 0, easing: 'linear' },
                  { id: 'b', frame: 10, value: 2, easing: 'linear' },
                ],
              },
            })
          : layer(
              createTextElement({
                content: 'NEWS',
                fill: shader,
                ...(kind === 'clock'
                  ? {
                      clock: normalizeClockTimerSettings({
                        mode: 'count-down',
                        initialValueMs: 10000,
                        source: 'automatic',
                        autoStart: true,
                        format: 'ss.SSS',
                      }),
                    }
                  : {
                      textAnimation: normalizeTextAnimation({
                        type: 'fade',
                        durationFrames: 30,
                        replayOnUpdate: true,
                      }),
                    }),
              }),
            );
      if (kind === 'text animation')
        entry.bindings = [{ dataKey: 'news', targetProperty: 'content' }];
      const owner = connect(entry);
      await load(owner, 'realtime');
      const output = () => outputs(owner.shadowRoot!)[0]!;
      const neighbor = outputs(peer.shadowRoot!)[0]!;
      if (page.live.length === 14)
        expect(picture(output()).gpu === picture(neighbor).gpu).toBe(true);
      const moving = kind === 'timeline';
      const playingNow = owner.playAction({ skipAnimation: !moving });
      if (!moving) expect(await playingNow).toMatchObject({ statusCode: 200 });
      if (kind === 'text animation')
        expect(
          await owner.updateAction({ data: { news: 'NEW' }, skipAnimation: false }),
        ).toMatchObject({ statusCode: 200 });
      for (let i = 0; i < 3; i++) await turn();
      const values: (string | number | undefined)[] = [];
      const before = errorReads();
      for (let i = 0; i < 4; i++) {
        const serial = picture(output()).serial;
        const other = picture(neighbor).serial;
        now += 70;
        frame();
        await turn();
        const draw = picture(output());
        expect(draw.serial).toBeGreaterThan(serial);
        expect(picture(neighbor).serial).toBeGreaterThan(other);
        values.push(
          kind === 'timeline'
            ? draw.gain
            : kind === 'clock'
              ? (draw.coverage as { text: string }).text
              : shaderHost(owner).dataset.ografTextAnimationFrame,
        );
      }
      const reads = errorReads() - before;
      now += 1500;
      frame();
      const result = await playingNow;
      expect(result.statusCode, result.statusMessage).toBe(200);
      expect(new Set(values).size, JSON.stringify(values)).toBeGreaterThanOrEqual(3);
      expect(reads).toBe(0);
      expectNoError(owner.shadowRoot!);
      expectNoError(peer.shadowRoot!);
    },
  );
});

function primary(graphic: Graphic) {
  return outputs(graphic.shadowRoot!)[0]!;
}

function expectSharedWhenFull(...graphics: Graphic[]) {
  // The base still opens a new surface past the ceiling. Check the owner policy
  // on that base too, and require the intended placement when the cap holds.
  if (page.live.length === 14)
    expect(new Set(graphics.map((graphic) => picture(primary(graphic)).gpu)).size).toBe(1);
}

describe('checked draws and their owners', () => {
  it.each(['gain', 'text'])(
    'does not redraw a completed live %s update on an immediate second wait',
    async (kind) => {
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      const entry =
        kind === 'gain'
          ? layer(shader, { bindings: [{ dataKey: 'gain', targetProperty: 'parameters.gain' }] })
          : layer(createTextElement({ content: 'OLD', fill: shader }), {
              bindings: [{ dataKey: 'news', targetProperty: 'content' }],
            });
      const owner = await playing(entry);
      expectSharedWhenFull(peer, owner);
      const result = await owner.updateAction({
        data: kind === 'gain' ? { gain: 1.7 } : { news: 'NEW' },
        skipAnimation: true,
      });
      expect(result?.statusCode).toBe(200);
      if (kind === 'gain') expect(picture(primary(owner)).gain).toBe(1.7);
      else expect(picture(primary(owner)).coverage).toMatchObject({ text: 'NEW' });
      const draws = page.drawGains.length;
      await waitForShadersComplete(owner.shadowRoot!);
      expect(page.drawGains.length).toBe(draws);
      expectNoError(peer.shadowRoot!);
    },
  );

  it('reports a failed shader draw from a data Function to the update caller', async () => {
    playbackDocument();
    const writes: number[] = [];
    vi.spyOn(sandbox, 'createLogicFunctionSandbox').mockImplementation(() => ({
      ready: Promise.resolve(),
      dispose() {},
      async invoke(ctx) {
        if (ctx.event.type !== 'data') return {};
        const gain = Number(ctx.data.input);
        writes.push(gain);
        return { data: { output: gain } };
      },
    }));
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    const owner = connectConfigured(
      GraphicElement,
      [
        {
          id: 'driver',
          name: 'Driver',
          version: 1,
          type: 'javascript',
          enabled: true,
          source: "ctx => ctx.event.type === 'data' ? {data:{output:ctx.data.input}} : {}",
          inputs: { input: 'level' },
          outputs: { output: 'gain' },
          actions: [],
          emits: {},
          media: {},
          initialState: {},
        },
      ],
      layer(shader, { bindings: [{ dataKey: 'gain', targetProperty: 'parameters.gain' }] }),
    );
    await load(owner, 'realtime');
    expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    await turn();
    expectSharedWhenFull(peer, owner);
    page.drawErrorGain = 1.7;
    page.drawError = 1282;
    const result = await owner.updateAction({ data: { level: 1.7 }, skipAnimation: true });
    expect(writes).toContain(1.7);
    expect(page.drawError, 'the Function output must draw before the update answers').toBe(0);
    expect(result?.statusCode).toBe(550);
    expect(result?.statusMessage).toMatch(/1282/);
    await waitForShadersComplete(peer.shadowRoot!);
    expectNoError(peer.shadowRoot!);
  });

  it('keeps errors separate for two survivors when the third graphic leaves', async () => {
    reserveForLoops();
    const departing = await playing(layer(gainShader(1.3)));
    const healthy = await playing(layer(gainShader(1.1)));
    const faulty = await playing(layer(gainShader(1.7)));
    expectSharedWhenFull(departing, healthy, faulty);
    expect(await departing.dispose()).toMatchObject({ statusCode: 200 });
    page.failGain = 1.7;
    frame();
    expect(page.faults).toBeGreaterThan(0);
    await waitForShadersComplete(healthy.shadowRoot!);
    expectNoError(healthy.shadowRoot!);
    expect(picture(primary(healthy)).gain).toBe(1.1);
    await expect(waitForShadersComplete(faulty.shadowRoot!)).rejects.toThrow(/1282/);
  });

  it('waits without replaying the layers of a single graphic on one shared context', async () => {
    reserveForLoops();
    const owner = connect(layer(gainShader(1.3)), layer(gainShader(1.7)));
    await load(owner, 'realtime');
    expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    const canvases = outputs(owner.shadowRoot!);
    expect(canvases).toHaveLength(2);
    expect(new Set(canvases.map((out) => picture(out).gpu)).size).toBe(1);
    expect(page.live.length).toBe(14);
    const start = page.drawGains.length;
    frame();
    expect(page.drawGains.slice(start)).toEqual(expect.arrayContaining([1.3, 1.7]));
    const submitted = page.drawGains.length;
    await waitForShadersComplete(owner.shadowRoot!);
    expect(page.drawGains.length).toBe(submitted);
  });
});

function trackedEffect() {
  const snapshots = new Map<Surface, number | undefined>();
  vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
    const copy = document.createElement('canvas');
    snapshots.set(copy as unknown as Surface, outputs(host)[0]?.picture?.gain);
    return copy;
  });
  const entry = withEffect(shader);
  entry.animationTracks = {
    'fill.parameters.gain': [
      { id: 'a', frame: 0, value: 0.2, easing: 'linear' },
      { id: 'b', frame: 10, value: 1.8, easing: 'linear' },
    ],
  };
  const graphic = connect(entry);
  const visible = () => {
    const displayed = shaderHost(graphic).querySelector(
      '[data-ograf-shader-effect-output]',
    ) as unknown as Surface;
    expect(displayed.style.display).toBe('block');
    expect(displayed.effectInput).toBeDefined();
    return snapshots.get(displayed.effectInput!);
  };
  return { graphic, snapshots, visible };
}

describe('sampled effect pictures', () => {
  it('shows the skipped step gain under an effect without advancing content time', async () => {
    const { graphic, visible } = trackedEffect();
    await load(graphic, 'realtime');
    const before = picture(primary(graphic)).time;
    const previous = visible();
    expect(await graphic.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    expect(picture(primary(graphic)).time).toBe(before);
    expect(previous).not.toBe(1.8);
    expect(visible()).toBeCloseTo(1.8);
  });

  it.each(['before the loop', 'in normal order'])(
    'samples a playing shader under an effect %s',
    async (order) => {
      playbackDocument();
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      const { graphic, snapshots, visible } = trackedEffect();
      await load(graphic, 'realtime');
      expectSharedWhenFull(peer, graphic);
      // The content callbacks already exist. The timeline registers on Take In.
      const early = order === 'before the loop';
      let content = early ? takeFrame() : undefined;
      const play = graphic.playAction({ skipAnimation: false });
      for (let i = 0; i < 3; i++) await turn();
      let timeline = early ? takeFrame() : undefined;
      const before = errorReads();
      const samples = [];
      const counts = [];
      for (let i = 0; i < 4; i++) {
        const start = snapshots.size;
        now += 100;
        if (timeline) timeline();
        else frame();
        await turn();
        counts.push(snapshots.size - start);
        samples.push(early ? visible() : picture(primary(graphic)).gain);
        if (content) {
          timeline = takeFrame();
          content();
          await turn();
          content = takeFrame();
        }
      }
      const reads = errorReads() - before;
      now += 1200;
      timeline?.();
      content?.();
      frame();
      expect(await play).toMatchObject({ statusCode: 200 });
      expect(reads).toBe(0);
      expect(new Set(samples).size, JSON.stringify(samples)).toBeGreaterThanOrEqual(3);
      if (early)
        expect(
          counts.filter((n) => n > 0).length,
          JSON.stringify({ samples, counts }),
        ).toBeGreaterThanOrEqual(3);
      else {
        expect(Math.max(...counts)).toBe(1);
      }
    },
  );

  it('refreshes an in-flight effect wait when its source image arrives during capture', async () => {
    const seen = new Map<Surface, boolean>();
    const hold = holdOnce();
    hold.arm();
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
      const snapshot = document.createElement('canvas');
      const input = picture(outputs(host)[0]!).image as HTMLImageElement | undefined;
      seen.set(snapshot as unknown as Surface, input?.complete === true);
      const pending = hold.wait();
      if (pending) await pending;
      return snapshot;
    });
    page.holdImages = true;
    const graphic = connect(withEffect(imageShader));
    const root = graphic.shadowRoot!;
    const waiting = waitForShaderEffectStacksReady(root).then(() => {
      const out = root.querySelector('[data-ograf-shader-effect-output]') as unknown as Surface;
      expect(out.style.display).toBe('block');
      return seen.get(out.effectInput!);
    });
    try {
      await turn();
      expect(hold.started).toBe(true);
      expect([...seen.values()]).toEqual([false]);
      expect(page.decodes.length).toBeGreaterThan(0);
      page.holdImages = false;
      for (const decode of page.decodes.splice(0)) decode();
      expect(picture(primary(graphic)).image).toMatchObject({ complete: true });
    } finally {
      hold.release();
    }
    expect(await waiting).toBe(true);
  });
});

// The page double has no browser MutationObserver. Watch only actual text data
// and animated segment opacity changes, including records drained by a wait.
function watchText() {
  const prior = globalThis.MutationObserver;
  const active = new Set<TextObserver>();
  let changes = 0;
  class TextObserver {
    constructor(readonly callback: MutationCallback) {}
    host?: HTMLElement;
    values = new Map<Node, string>();
    observe(host: HTMLElement) {
      this.host = host;
      active.add(this);
      this.takeRecords();
    }
    disconnect() {
      active.delete(this);
    }
    takeRecords() {
      const records: MutationRecord[] = [];
      const host = this.host!;
      const current = new Map<Node, string>();
      const walker = document.createTreeWalker(host, 4);
      for (let node = walker.nextNode(); node; node = walker.nextNode())
        current.set(node, node.textContent ?? '');
      for (const segment of host.querySelectorAll<HTMLElement>('[data-ograf-text-segment]'))
        current.set(segment, segment.style.opacity);
      for (const [target, value] of current) {
        const oldValue = this.values.get(target);
        if (oldValue === undefined || oldValue === value) continue;
        const text = target.nodeType === 3;
        records.push({
          type: text ? 'characterData' : 'attributes',
          target,
          attributeName: text ? null : 'style',
          oldValue,
        } as MutationRecord);
      }
      this.values = current;
      changes += records.length;
      return records;
    }
    deliver() {
      const records = this.takeRecords();
      if (records.length) this.callback(records, this as unknown as MutationObserver);
    }
  }
  vi.stubGlobal('MutationObserver', TextObserver);
  cleanup.push(() => {
    vi.stubGlobal('MutationObserver', prior);
  });
  return {
    deliver() {
      for (const obs of active) obs.deliver();
    },
    get changes() {
      return changes;
    },
  };
}

describe('observed text under an effect', () => {
  it('checks the upload of an in-place text change during an awaited update', async () => {
    const mutations = watchText();
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    let armed = false;
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
      if (host.textContent?.includes('NEW') && !armed) {
        page.failUpload = 'effect';
        armed = true;
      }
      return document.createElement('canvas');
    });
    const entry = withEffect(createTextElement({ content: 'OLD' }));
    entry.bindings = [{ dataKey: 'news', targetProperty: 'content' }];
    const owner = await playing(entry);
    const host = shaderHost(owner);
    await waitForShaderEffectStacksReady(host);
    // A plain text remount would replace the observer. Patch just the existing
    // text node so only a mutation can invalidate the cached picture.
    const render = contentRendering.renderElementContent;
    vi.spyOn(contentRendering, 'renderElementContent').mockImplementation(
      (target, element, ...args) => {
        if (target !== host || element.type !== 'text') return render(target, element, ...args);
        const leaf = document.createTreeWalker(host, 4).nextNode()!;
        leaf.textContent = element.content;
        queueMicrotask(() => mutations.deliver());
      },
    );
    const before = mutations.changes;
    const result = await owner.updateAction({ data: { news: 'NEW' }, skipAnimation: true });
    expect(mutations.changes).toBeGreaterThan(before);
    expect(armed).toBe(true);
    expect(page.failUpload).toBeUndefined();
    expect(result?.statusCode).toBe(550);
    expect(result?.statusMessage).toMatch(/1282/);
    await waitForShadersComplete(peer.shadowRoot!);
  });

  it('captures animated text mutations in playback without reading errors', async () => {
    playbackDocument();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const mutations = watchText();
    const copy = vi.fn(async () => document.createElement('canvas'));
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => copy);
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    const entry = withEffect(
      createTextElement({
        content: 'OLD',
        textAnimation: normalizeTextAnimation({
          type: 'fade',
          durationFrames: 30,
          replayOnUpdate: true,
        }),
      }),
    );
    entry.bindings = [{ dataKey: 'news', targetProperty: 'content' }];
    const owner = await playing(entry);
    await waitForShaderEffectStacksReady(owner.shadowRoot!);
    expect(
      await owner.updateAction({ data: { news: 'NEWS' }, skipAnimation: false }),
    ).toMatchObject({ statusCode: 200 });
    await waitForShaderEffectStacksReady(owner.shadowRoot!);
    mutations.deliver();
    await turn();
    const before = errorReads();
    for (let i = 0; i < 4; i++) {
      const changes = mutations.changes;
      const captures = copy.mock.calls.length;
      const serial = picture(primary(peer)).serial;
      now += 100;
      frame();
      mutations.deliver();
      await turn();
      expect(mutations.changes).toBeGreaterThan(changes);
      expect(copy.mock.calls.length).toBeGreaterThan(captures);
      expect(picture(primary(peer)).serial).toBeGreaterThan(serial);
    }
    expect(errorReads() - before).toBe(0);
    expectNoError(owner.shadowRoot!);
  });
});

describe('overtaken shader requests', () => {
  it.each(['source draw', 'effect upload'])(
    'preserves a checked %s when a timeline sample overtakes the update',
    async (fault) => {
      playbackDocument();
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      const effect = fault === 'effect upload';
      const hold = holdOnce();
      let armed = false;
      if (effect)
        vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => async () => {
          const pending = hold.wait();
          if (pending) await pending;

          return document.createElement('canvas');
        });
      const source = createShaderElement({
        fragmentSource: `#pragma ograf gain slider min(0.0) max(2.0)
const float gain = 0.4;
#pragma ograf phase slider min(0.0) max(2.0)
const float phase = 0.0;
void mainImage(out vec4 c, in vec2 p) { c = vec4(gain, phase, 0., 1.); }`,
      });
      const entry = effect ? withEffect(source) : layer(source);
      entry.bindings = [{ dataKey: 'gain', targetProperty: 'parameters.gain' }];
      entry.animationTracks = {
        'fill.parameters.phase': [
          { id: 'a', frame: 0, value: 0, easing: 'linear' },
          { id: 'b', frame: 10, value: 2, easing: 'linear' },
        ],
      };
      const owner = connect(entry);
      await load(owner, 'realtime');
      expectSharedWhenFull(peer, owner);
      const host = shaderHost(owner);
      const out = primary(owner);
      const content = takeFrame();
      const play = owner.playAction({ skipAnimation: false });
      for (let i = 0; i < 3; i++) await turn();
      const timeline = takeFrame();
      const ready = contentRendering.waitForElementContentReady;
      const initial = host.dataset.ografRenderedElement;
      let overtaken = false;
      const samples = vi.spyOn(shaderRendering, 'updateShaderParameters');
      let sampled = false;
      let pendingGain: number | undefined;
      vi.spyOn(contentRendering, 'waitForElementContentReady').mockImplementation(
        async (root, ...args) => {
          if (root !== owner.shadowRoot || overtaken) return ready(root, ...args);
          if (host.dataset.ografRenderedElement === initial) {
            await ready(root, ...args);
            if (effect) {
              hold.arm();
              content();
              await turn();
            }
            return;
          }
          // The bound change is committed. Sample phase before the content loop
          // or the completion wait gets a chance to draw the pending gain.
          overtaken = true;
          pendingGain = picture(out).gain;
          now += 250;
          samples.mockClear();
          timeline();
          sampled = samples.mock.calls.some(
            ([target, value]) =>
              target === host &&
              value.parameters?.gain === 1.7 &&
              Number(value.parameters?.phase) > 0,
          );
          if (effect) {
            // The held frame still uploads its input. Fail only the following
            // queued revision at texImage2D, even if it reuses a cached canvas.
            const gl = picture(out).gpu.gl;
            const upload = gl.texImage2D.getMockImplementation()!;
            const prior = page.effectUploads;
            gl.texImage2D.mockImplementation((...args) => {
              if (
                !armed &&
                page.effectUploads > prior &&
                args.length === 6 &&
                args[5]?.copiedFrom
              ) {
                armed = true;
                page.failUpload = 'effect';
              }
              return upload(...args);
            });
            hold.release();
          }
          return ready(root, ...args);
        },
      );
      if (!effect) {
        page.drawErrorGain = 1.7;
        page.drawError = 1282;
      }
      const answer = await owner.updateAction({ data: { gain: 1.7 }, skipAnimation: true });
      const phase = page.faultPhase;
      const outstanding = page.drawError;
      const consumed = armed && page.failUpload === undefined;
      // Cancel the unfinished Take In. Another tick could rethrow the same
      // latched GL failure after we already have the answer under test.
      hold.release();
      page.drawError = 0;
      await Promise.all([play, owner.stopAction({ skipAnimation: true })]);
      expect(overtaken).toBe(true);
      expect(sampled, 'the playing timeline must sample phase on the updated layer').toBe(true);
      if (effect) {
        expect(hold.started).toBe(true);
        expect(consumed).toBe(true);
      } else {
        expect(pendingGain).toBe(0.5);
        expect(outstanding, 'the changed draw must run before the response').toBe(0);
        expect(phase).toBeGreaterThan(0);
      }
      expect(answer?.statusCode).toBe(550);
      expect(answer?.statusMessage).toMatch(/1282/);
      await waitForShadersComplete(peer.shadowRoot!);
      expectNoError(peer.shadowRoot!);
    },
  );
});

type PausePoint = 'capture' | 'between passes' | 'second pass';

// Isolate the public live/lost counters in each case. An orphaned stage on a
// broken runtime must fail its own test without contaminating the next graphic.
async function effectRuntime(point: PausePoint) {
  vi.resetModules();
  const [runtime, gl, fx, content, copy, paint] = await Promise.all([
    import('./GraphicElement'),
    import('./shaderRendering'),
    import('./shaderEffectCompositing'),
    import('./renderElement'),
    import('./selfStyledCapture'),
    import('./shaderPaintMask'),
  ]);
  mockMasks(paint);
  const hold = holdOnce();
  vi.spyOn(copy, 'selfStyledCapture').mockImplementation(() => async () => {
    const pending = point === 'capture' ? hold.wait() : undefined;
    if (pending) await pending;
    return document.createElement('canvas');
  });
  if (point !== 'capture') {
    // Delay only the public readiness result. Both effects use their real GL renderers.
    const create = gl.createShaderRenderer;
    vi.spyOn(gl, 'createShaderRenderer').mockImplementation((...args) => {
      const renderer = create(...args);
      if (!args[0].dataset.ografShaderEffectStage) return renderer;
      return {
        ...renderer,
        ready: async () => {
          await renderer.ready();
          const pending = hold.wait();
          if (pending) await pending;
        },
      };
    });
  }
  const before = gl.shaderContextCounts();
  const live = page.live.length;
  const released = () => {
    expect.soft(gl.shaderContextCounts()).toEqual(before);
    expect.soft(page.live.length).toBe(live);
  };
  return { Runtime: runtime.GraphicElement, fx, content, hold, released };
}

describe('retiring effect stacks', () => {
  it('releases the fill and its effect after the first offline load', async () => {
    const { Runtime, content, released } = await effectRuntime('capture');
    const graphic = connectUsing(Runtime, withEffect(fill));
    await load(graphic, 'non-realtime');
    await content.waitForElementContentReady(graphic.shadowRoot!);
    expect(page.effectDraws).toBeGreaterThan(0);
    expect(await graphic.dispose()).toMatchObject({ statusCode: 200 });
    await turn();
    released();
  });

  const points: PausePoint[] = ['capture', 'between passes', 'second pass'];
  it.each(points.flatMap((point) => ['switch', 'dispose'].map((action) => ({ point, action }))))(
    'retires a pending $point on $action without leaking or hiding replacement content',
    async ({ point, action }) => {
      const { Runtime, fx, content, hold, released } = await effectRuntime(point);
      const entry = withEffect(shader, point === 'capture' ? 1 : 2);
      const graphic = connectUsing(Runtime, entry);
      await load(graphic, 'realtime');
      const host = shaderHost(graphic);
      fx.removeShaderEffectStack(host);
      outputs(host)[0]!.style.opacity = '0.65';
      fx.applyShaderEffectStack(host, entry.effects, 0);
      await content.waitForElementContentReady(host);
      expect(outputs(host)[0]!.style.opacity).toBe('0');
      // Count readiness calls in this frame, independently of earlier mounts.
      hold.arm(point === 'second pass' ? 2 : 1);
      frame();
      await turn();
      const started = hold.started;
      const transition = action === 'switch' ? load(graphic, 'non-realtime') : graphic.dispose();
      try {
        await turn();
      } finally {
        hold.release();
      }
      const answer = await transition;
      await turn();
      expect(started, 'the old stack must be waiting before the transition').toBe(true);
      if (action === 'switch') {
        const current = shaderHost(graphic);
        await content.waitForElementContentReady(current);
        const effects = current.querySelectorAll<HTMLElement>('[data-ograf-shader-effect-output]');
        expect(effects.length).toBe(1);
        expect.soft(effects[0]!.style.display).toBe('block');
        expect.soft(effects[0]!.style.opacity).not.toBe('0');
        const replacement = outputs(current)[0]!;
        expect.soft(replacement.style.opacity).toBe('0');
        expectNoError(current);
        fx.removeShaderEffectStack(current);
        await turn();
        expect.soft(replacement.style.opacity).toBe('0.65');
        expect.soft(replacement.style.display).not.toBe('none');
        expect(current.querySelector('[data-ograf-shader-effect-output]')).toBeNull();
        expectNoError(current);
        expect(await graphic.dispose()).toMatchObject({ statusCode: 200 });
      } else expect(answer).toMatchObject({ statusCode: 200 });
      await turn();
      released();
    },
  );
});

describe('shared layer changes', () => {
  it('draws a new layer on a healthy surface while its own graphic has a lost context', async () => {
    const root = scope(false);
    const first = mountedLayer(root);
    const original = outputs(first)[0]!;
    const lost = picture(original).gpu;
    expect(lost.surface === original).toBe(false);
    lost.lose();
    try {
      const added = mountedLayer(root);
      const output = outputs(added)[0]!;
      expect(lost.lost).toBe(true);
      expect(output.picture, added.dataset.ografShaderError).toBeDefined();
      expectNoError(added);
      const draw = picture(output);
      expect(draw.gpu === lost).toBe(false);
      expect(draw.gpu.lost).toBe(false);
      expect(draw.gain).toBe(0.4);
      await waitForShadersComplete(added);
    } finally {
      lost.restore();
    }
  });

  it('preserves the first error when the last sibling leaves after another graphic joins', async () => {
    reserveForLoops();
    const root = scope(false);
    const first = raw(root);
    const last = raw(root);
    const shared = picture(first.output).gpu;
    expect(page.live.length).toBe(14);
    expect(picture(last.output).gpu === shared).toBe(true);
    page.drawError = 1282;
    first.renderer.render(200);
    expect(page.drawError).toBe(0);
    last.renderer.render(250);
    expect(picture(last.output).time).toBe(0.5);
    const borrower = raw(scope(false));
    last.renderer.dispose();
    await borrower.renderer.completeFrame();
    expect(picture(borrower.output).gain).toBe(0.4);
    await expect(first.renderer.completeFrame()).rejects.toThrow(/1282/);
    expect(
      picture(borrower.output).gpu === shared,
      'the borrower must join the original context',
    ).toBe(true);
  });

  it.each([
    { layers: 2, peer: false },
    { layers: 2, peer: true },
    { layers: 3, peer: true },
  ])(
    'keeps $layers offline layers together across replacement, peer = $peer',
    async ({ layers, peer }) => {
      const root = scope(false);
      const removed = mountedLayer(root);
      const kept = Array.from({ length: layers - 1 }, () => mountedLayer(root));
      const original = picture(outputs(removed)[0]!).gpu;
      expect(page.live.length).toBe(1);
      for (const host of kept) expect(picture(outputs(host)[0]!).gpu === original).toBe(true);
      const neighbor = peer ? mountedLayer(scope(false)) : undefined;
      const before = page.live.length;
      expect(before).toBeLessThan(14);
      disposeShader(removed);
      removed.remove();
      const added = mountedLayer(root);
      expect(page.live.length).toBe(before);
      expect(shaderContextCounts().live).toBe(before);
      expect(picture(outputs(added)[0]!).gpu === original).toBe(true);
      for (const host of [...kept, added]) {
        renderShaderAtTime(host, 350);
        expect(picture(outputs(host)[0]!).time).toBe(0.7);
      }
      await waitForShadersComplete(root);
      if (neighbor) {
        await waitForShadersComplete(neighbor);
        expect(picture(outputs(neighbor)[0]!).gain).toBe(0.4);
      }
    },
  );
});

describe('effect capture isolation', () => {
  it('takes a playing effect picture without drawing another graphic’s pending update', async () => {
    const captures: HTMLElement[] = [];
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation((host) => async () => {
      captures.push(host);
      return document.createElement('canvas');
    });
    const first = await playing(layer(gainShader(1.1)));
    const entry = withEffect(shader);
    const second = await playing(entry);
    const firstHost = shaderHost(first);
    const secondHost = shaderHost(second);
    const output = outputs(firstHost)[0]!;
    const initial = picture(output);
    const draws = initial.gpu.gl.drawArrays;
    expect(initial.gpu.surface === output).toBe(true);
    const before = draws.mock.calls.length;
    expect(updateShaderParameters(firstHost, gainShader(1.7))).toBe(true);
    expect(draws.mock.calls.length).toBe(before);
    expect(updateShaderParameters(secondHost, gainShader(1.3))).toBe(true);
    captures.length = 0;
    const effects = page.effectDraws;
    applyShaderEffectStack(secondHost, entry.effects, 375);
    await waitForShaderEffectStacksReady(secondHost);
    expect(captures.includes(secondHost)).toBe(true);
    expect(page.effectDraws).toBeGreaterThan(effects);
    expect(draws.mock.calls.length).toBe(before);
    expect(picture(output) === initial).toBe(true);
    frame();
    expect(picture(output).gain).toBe(1.7);
    await waitForShaderEffectStacksReady(secondHost);
  });

  it.each(['success', 'failure'])(
    'leaves the source visible after a removed effect capture ends in %s',
    async (outcome) => {
      // Isolate the counters if a retired stack allocates a stage after removal.
      vi.resetModules();
      const [gl, filters, fx, copy] = await Promise.all([
        import('./shaderRendering'),
        import('./effectCompositing'),
        import('./shaderEffectCompositing'),
        import('./selfStyledCapture'),
      ]);
      const hold = holdOnce();
      let finished = false;
      vi.spyOn(copy, 'selfStyledCapture').mockImplementation(() => async () => {
        const pending = hold.wait();
        if (pending) {
          await pending;
          finished = true;
          if (outcome === 'failure') throw new Error('retired picture failed');
        }
        return document.createElement('canvas');
      });
      const host = container(scope(false));
      gl.mountShader(host, shader, size);
      cleanup.push(() => {
        filters.disposeLayerEffects(host);
        gl.disposeShader(host);
      });
      const source = outputs(host)[0]!;
      source.style.opacity = '0.65';
      const { effects } = withEffect(shader);
      filters.applyLayerEffectsFilter(host, effects, 0);
      await fx.waitForShaderEffectStacksReady(host);
      expect(source.style.opacity).toBe('0');
      hold.arm();
      filters.applyLayerEffectsFilter(host, effects, 250);
      try {
        await turn();
        expect(hold.started).toBe(true);
        filters.applyLayerEffectsFilter(host, createLayerEffects(), 250);
        expect(host.querySelector('[data-ograf-shader-effect-output]')).toBeNull();
      } finally {
        hold.release();
      }
      await turn();
      expect(finished).toBe(true);
      await fx.waitForShaderEffectStacksReady(host);
      expect(outputs(host)[0] === source).toBe(true);
      expect(source.style.opacity).toBe('0.65');
      expect(source.style.display).not.toBe('none');
      expect(host.querySelector('[data-ograf-shader-effect-output]')).toBeNull();
      expect(host.dataset.ografEffectError).toBeUndefined();
      expectNoError(host);
    },
  );
});

describe('pending shader draws', () => {
  it.each(['draw', 'removal'])('forgets a queued canvas immediately after %s', async (action) => {
    // This export is absent on the original base. Resolve it only when the case runs,
    // alongside the renderer from the same module cache.
    const modulePath = './pendingShaderDraws';
    const gl = await import('./shaderRendering');
    const { pendingShaderDraws }: { pendingShaderDraws: Map<HTMLCanvasElement, () => void> } =
      await import(modulePath);
    const root = scope();
    const host = container(root);
    gl.setShaderLoopProbe(root.host, () => true);
    gl.mountShader(host, shader, size);
    cleanup.push(() => gl.disposeShader(host));
    const canvas = host.querySelector<HTMLCanvasElement>('[data-ograf-shader-canvas]')!;
    const output = outputs(host)[0]!;
    const initial = picture(output);
    expect(pendingShaderDraws.size).toBe(0);
    expect(gl.updateShaderParameters(host, gainShader(1.7))).toBe(true);
    expect(picture(output) === initial).toBe(true);
    expect(pendingShaderDraws.size).toBe(1);
    expect(typeof pendingShaderDraws.get(canvas)).toBe('function');
    if (action === 'draw') {
      gl.renderShaderAtTime(host, 350);
      expect(picture(output).gain).toBe(1.7);
    } else {
      gl.disposeShader(host);
      host.remove();
    }
    expect(pendingShaderDraws.size).toBe(0);
  });
});

describe('coordinated playback and frame ownership', () => {
  const gainLayer = layer(shader, {
    bindings: [{ dataKey: 'gain', targetProperty: 'parameters.gain' }],
  });
  it.each(['reports a failed draw', 'does not replay a successful draw'])(
    '%s when a content frame draws gain while a sibling mask waits',
    async (outcome) => {
      const fail = outcome === 'reports a failed draw';
      reserveForLoops();
      const peer = connect(layer());
      await load(peer, 'realtime');
      const hold = holdOnce();
      hold.arm();
      vi.mocked(masks.createShaderPaintMask).mockImplementation((_host, element) => ({
        ready:
          element.type === 'text' && element.content === 'NEW'
            ? (hold.wait() ?? Promise.resolve())
            : Promise.resolve(),
        update: async () => document.createElement('canvas'),
        textTint: () => null,
        dispose() {},
      }));
      const owner = connect(
        gainLayer,
        layer(createTextElement({ content: 'OLD', fill: shader }), {
          bindings: [{ dataKey: 'news', targetProperty: 'content' }],
        }),
      );
      await load(owner, 'realtime');
      expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
      const out = primary(owner);
      expectSharedWhenFull(peer, owner);
      if (fail) {
        page.drawErrorGain = 1.7;
        page.drawError = 1282;
      }
      const changedDraws = () => page.drawGains.filter((gain) => gain === 1.7).length;

      const answer = owner.updateAction({ data: { gain: 1.7, news: 'NEW' }, skipAnimation: true });
      try {
        for (let i = 0; i < 8 && !hold.started; i++) await turn();
        expect(hold.started).toBe(true);
        expect(changedDraws()).toBe(0);
        // This is the first frame after the data commit. The font wait is still pending.
        frame();
        await turn();
        expect(page.drawError).toBe(0);
        expect(picture(out).gain).toBe(1.7);
        expect(changedDraws()).toBe(1);
      } finally {
        hold.release();
      }
      const response = await answer;
      if (!fail) expect(changedDraws()).toBe(1);
      expect(await peer.updateAction({ data: {}, skipAnimation: true })).toMatchObject({
        statusCode: 200,
      });
      expect(response?.statusCode).toBe(fail ? 550 : 200);
    },
  );
  // Coordinated templates live inside their own nested shadow roots.
  function templateOutput(root: ParentNode): Surface | undefined {
    const out = outputs(root)[0];
    if (out) return out;
    for (const child of root.children) {
      const found = templateOutput(child.shadowRoot ?? child);
      if (found) return found;
    }
  }
  async function coordinated(entry: CompiledLayer, data: Record<string, unknown> = {}) {
    playbackDocument();
    Object.assign(document, { fonts: { ready: Promise.resolve() } });
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    reserveForLoops();
    const peer = connect(gainLayer);
    await load(peer, 'realtime');
    const source: CompiledTransitionLogicDescriptor = {
      version: 1,
      id: 'news',
      name: 'News',
      ...size,
      frameRate: 10,
      definition: {
        version: 6,
        id: 'logic',
        name: 'News',
        defaultTransitionId: 'cut',
        slots: [{ id: 'main', name: 'Main', order: 0, updateMode: 'in-place' }],
        states: [{ id: 'title', name: 'Title', slotId: 'main', templateId: 'title' }],
        transitions: [
          {
            id: 'cut',
            name: 'Cut',
            durationFrames: 10,
            outgoingFrames: 10,
            incomingStartFrame: 0,
            incomingFrames: 10,
            sharedFrames: 10,
            easing: 'linear',
          },
        ],
        routes: [],
        sharedInstances: [],
        initialSharedValues: [],
      },
      templates: [
        {
          id: 'title',
          name: 'Title',
          descriptor: { ...descriptor([entry], []), updateTransitionFrames: 4 },
          dataDefaults: {},
          sharedLayers: [],
          sharedDataBindings: [],
        },
      ],
      sharedInstances: [],
    };
    class Test extends CoordinatedGraphicElement {
      static transitionDescriptor = source;
    }
    const g = new Test();
    cleanup.push(async () => {
      expect(await g.dispose()).toMatchObject({ statusCode: 200 });
    });
    const loaded = await g.load({
      renderType: 'realtime',
      data: { slots: { main: { stateId: 'title', data } } },
      renderCharacteristics: { resolution: size, frameRate: 10 },
    });
    expect(loaded?.statusCode, loaded?.statusMessage).toBe(200);
    function advance() {
      now += 100;
      frame();
    }
    function output() {
      const out = templateOutput(g.shadowRoot!)!;
      expect(out).toBeDefined();
      if (page.live.length === 14)
        expect(picture(out).gpu === picture(primary(peer)).gpu).toBe(true);
      return out;
    }
    async function step(count = 1) {
      for (let i = 0; i < count; i++) {
        advance();
        // Let the frame's readiness callbacks and any asynchronous uploads finish.
        for (let j = 0; j < 3; j++) await turn();
      }
    }
    // The original command may already have answered when its last frame fails.
    async function checkRetainedError(data: Record<string, unknown> = { gain: 1.3 }) {
      const next = await g.customAction({
        id: 'transition.patch',
        payload: { slotId: 'main', data },
        skipAnimation: true,
      });
      expect(next).toMatchObject({
        statusCode: 550,
        statusMessage: expect.stringContaining('1282'),
      });
      expect(await peer.updateAction({ data: { gain: 1.1 }, skipAnimation: true })).toMatchObject({
        statusCode: 200,
      });
    }
    return { g, peer, advance, output, step, checkRetainedError };
  }

  function pointerFunctions(chain: boolean): NonNullable<CompiledGraphicDescriptor['functions']> {
    const pointer: NonNullable<CompiledGraphicDescriptor['functions']>[number] = {
      id: 'pointer',
      name: 'Pointer',
      version: 1,
      type: 'javascript',
      enabled: true,
      pointer: true,
      source:
        '(ctx) => ctx.event.type==="tick" && ctx.pointer ? {data:{value:ctx.pointer.x/640},wakeAt:ctx.nowMs+16} : {wakeAt:ctx.nowMs+16}',
      inputs: {},
      outputs: { value: chain ? 'pos' : 'gain' },
      actions: [],
      emits: {},
      media: {},
      initialState: {},
    };
    return chain
      ? [
          pointer,
          {
            ...pointer,
            id: 'remap',
            name: 'Remap',
            pointer: false,
            inputs: { axis: 'pos' },
            outputs: { value: 'gain' },
            source: '(ctx) => ctx.event.type==="data"?{data:{value:ctx.event.changed.axis}}:{}',
          },
        ]
      : [pointer];
  }
  it('keeps direct pointer ticks under an effect free of GL reads', async () => {
    playbackDocument();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const copy = vi.fn(async () => document.createElement('canvas'));
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => copy);
    // Return each worker response on a later task. Keep real dispatch, binding, effect and frame queues.
    vi.spyOn(sandbox, 'createLogicFunctionSandbox').mockImplementation(() => ({
      ready: Promise.resolve(),
      dispose() {},
      async invoke(ctx) {
        await turn();
        if (ctx.event.type === 'tick' && ctx.pointer)
          return { data: { value: ctx.pointer.x / size.width }, wakeAt: ctx.nowMs + 16 };
        return 'pointer' in ctx ? { wakeAt: ctx.nowMs + 16 } : {};
      },
    }));
    reserveForLoops();
    const peer = connect(layer());
    await load(peer, 'realtime');
    const owner = connectConfigured(GraphicElement, pointerFunctions(false), boundEffect());
    await load(owner, 'realtime');
    expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    await turn();
    const out = primary(owner);
    expectSharedWhenFull(peer, owner);

    const before = errorReads(),
      capturesBefore = copy.mock.calls.length;
    const seen = [];
    for (const x of [0.2, 0.3, 0.4, 0.6, 0.7]) {
      expect(owner.applySharedInput({ type: 'pointer-move', position: { x, y: 0.5 } })).toBe(true);
      now += 25;
      frame();
      for (let i = 0; i < 5; i++) await turn();
      seen.push(picture(out).gain);
    }
    expect(new Set(seen).size).toBeGreaterThanOrEqual(4);
    expect(copy.mock.calls.length).toBeGreaterThan(capturesBefore);
    expect(
      errorReads() - before,
      `gains ${seen.join(', ')}, ${copy.mock.calls.length - capturesBefore} captures`,
    ).toBe(0);
  });

  const titleText = () =>
    layer(createTextElement({ content: 'OLD', fill: shader }), {
      bindings: [{ dataKey: 'news', targetProperty: 'content' }],
    });

  it.each(['shader draw', 'mask upload'])(
    'reports a failed %s in a frame of coordinated Play',
    async (kind) => {
      const mask = kind === 'mask upload';
      const { g, peer, output, advance } = await coordinated(
        mask ? titleText() : layer(gainShader(1.7)),
      );
      let answered = false;
      const play = g.playAction({ skipAnimation: false }).then((response) => {
        answered = true;
        return response;
      });
      await turn();
      await turn();
      const out = output();
      expect(picture(out)).toMatchObject(mask ? { coverage: { text: 'OLD' } } : { gain: 1.7 });
      expect(answered).toBe(false);
      if (mask) page.failMaskFor = (out as unknown as HTMLCanvasElement).getRootNode();
      else {
        page.drawErrorGain = 1.7;
        page.drawError = 1282;
      }
      advance();
      await turn();
      const consumed = mask ? !page.failMaskFor : !page.drawError;
      for (let i = 0; i < 12 && !answered; i++) {
        advance();
        await turn();
      }
      expect(answered).toBe(true);
      const result = await play;
      expect(await peer.updateAction({ data: { gain: 1.1 }, skipAnimation: true })).toMatchObject({
        statusCode: 200,
      });
      expect(consumed, 'the first advancing Play frame must hit the fault').toBe(true);
      expect(result.statusCode, result.statusMessage).not.toBe(200);
    },
  );

  it('retains a coordinated switch mask error for the next action', async () => {
    const { g, output, advance, checkRetainedError } = await coordinated(titleText(), {
      news: 'OLD',
    });
    expect(await g.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    await turn();
    const out = output();
    expect(picture(out).coverage).toMatchObject({ text: 'OLD' });
    let answered = false;
    let step = 0;
    let changedAt = -1;
    // Fail only the first upload of NEW. OLD keeps animating until the switch.
    const gl = picture(out).gpu.gl;
    const upload = gl.texImage2D.getMockImplementation()!;
    gl.texImage2D.mockImplementation((...args) => {
      const input = args.length === 6 ? args[5] : undefined;
      if (input?.text === 'NEW' && input.maskOwner && changedAt < 0) {
        changedAt = step;
        page.failMaskFor = input.maskOwner;
      }
      return upload(...args);
    });
    const update = g
      .updateAction({ data: { slots: { main: { data: { news: 'NEW' } } } }, skipAnimation: false })
      .then((result) => {
        answered = true;
        return result;
      });
    await turn();
    for (let i = 0; i < 12 && !answered; i++) {
      step++;
      advance();
      await turn();
    }
    expect(answered).toBe(true);
    const response = await update;

    expect(changedAt, JSON.stringify({ step, response })).toBe(2);
    expect(page.failMaskFor).toBeUndefined();
    await checkRetainedError({ news: 'LATER' });
  });

  it.each(['operator', 'pointer'])(
    'reports a failed merged Function draw with the %s input first',
    async (first) => {
      playbackDocument();
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const functions = pointerFunctions(true);
      const remap = functions[1]!;
      remap.inputs = { axis: 'pos', offset: 'trim' };
      remap.source =
        'ctx => ctx.event.type==="data" ? {data:{value:ctx.data.axis+ctx.data.offset}} : {}';
      const received: unknown[] = [];
      let reply: (() => void) | undefined;
      vi.spyOn(sandbox, 'createLogicFunctionSandbox').mockImplementation(() => ({
        ready: Promise.resolve(),
        dispose() {},
        invoke(ctx) {
          if (ctx.event.type === 'tick' && ctx.pointer) {
            const value = ctx.pointer.x / size.width;
            return new Promise((resolve) => {
              reply = () => resolve({ data: { value } });
            });
          }
          if (ctx.event.type === 'data') {
            received.push(ctx.event.changed);
            return Promise.resolve({
              data: { value: Number(ctx.data.axis) + Number(ctx.data.offset) },
            });
          }
          return Promise.resolve('pointer' in ctx ? { wakeAt: ctx.nowMs + 16 } : {});
        },
      }));
      // Release the tick reply at the external data boundary. One microtask
      // changes which input gets to the merger first, without delaying dispatch.
      class Overlap extends GraphicElement {
        protected override resolveExternalData(data: unknown, current: Record<string, unknown>) {
          if (reply) {
            if (first === 'pointer') reply();
            else queueMicrotask(reply);
          }
          return super.resolveExternalData(data, current);
        }
      }
      reserveForLoops();
      const peer = await playing(layer(gainShader(1.1)));
      const owner = connectConfigured(Overlap, functions, gainLayer);
      await load(owner, 'realtime');
      expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
      await turn();
      expectSharedWhenFull(peer, owner);
      expect(owner.applySharedInput({ type: 'pointer-move', position: { x: 0.7, y: 0.5 } })).toBe(
        true,
      );
      now += 25;
      frame();
      await turn();
      expect(reply).toBeDefined();
      page.drawErrorGain = 1.7;
      page.drawError = 1282;
      const result = await owner.updateAction({ data: { trim: 1 }, skipAnimation: true });
      expect(received).toEqual([{ axis: 0.7, offset: 1 }]);
      const pending = page.drawError;
      const gain = picture(primary(owner)).gain;
      // A late frame can confirm the injected failure was reachable, but cannot fix the answer.
      if (pending) {
        now += 25;
        frame();
        await turn();
        expect(page.drawError).toBe(0);
        expect(picture(primary(owner)).gain).toBe(1.7);
      }

      expect(pending, JSON.stringify({ result, gain, received })).toBe(0);
      expect(result?.statusCode).toBe(550);
      await waitForShadersComplete(peer.shadowRoot!);
    },
  );

  it('checks the gain command emitted by a pointer Function', async () => {
    playbackDocument();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    const functions = pointerFunctions(true);
    const [pointer, listener] = functions;
    Object.assign(pointer!, {
      outputs: {},
      emits: { apply: 'setGain' },
      source:
        'ctx => ctx.event.type==="tick" && ctx.pointer ? {actions:[{name:"apply",payload:1.7}]} : {wakeAt:ctx.nowMs+16}',
    });
    Object.assign(listener!, {
      inputs: {},
      actions: ['setGain'],
      source: 'ctx => ctx.event.type==="custom-action" ? {data:{value:ctx.event.payload}} : {}',
    });
    const commands: unknown[] = [];
    vi.spyOn(sandbox, 'createLogicFunctionSandbox').mockImplementation(() => ({
      ready: Promise.resolve(),
      dispose() {},
      async invoke(ctx) {
        if (ctx.event.type === 'tick' && ctx.pointer)
          return { actions: [{ name: 'apply', payload: 1.7 }] };
        if (ctx.event.type === 'custom-action') {
          commands.push(ctx.event.actionId);
          return { data: { value: Number(ctx.event.payload) } };
        }
        return 'pointer' in ctx ? { wakeAt: ctx.nowMs + 16 } : {};
      },
    }));
    reserveForLoops();
    const peer = connect(layer());
    await load(peer, 'realtime');
    const compiled = descriptor([gainLayer], functions);
    compiled.customActions = [{ id: 'setGain', name: 'Set gain', durationFrames: 0 }];
    const owner = mountDescriptor(GraphicElement, compiled);
    await load(owner, 'realtime');
    expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    await turn();
    expectSharedWhenFull(peer, owner);
    page.drawErrorGain = 1.7;
    page.drawError = 1282;
    expect(owner.applySharedInput({ type: 'pointer-move', position: { x: 0.7, y: 0.5 } })).toBe(
      true,
    );
    now += 25;
    frame();
    for (let i = 0; i < 5 && !commands.length; i++) await turn();
    expect(commands).toEqual(['setGain']);
    if (page.drawError) {
      now += 25;
      frame();
      await turn();
    }
    expect(page.drawError).toBe(0);
    await expect(waitForShadersComplete(owner.shadowRoot!)).rejects.toThrow(/1282/);
    await waitForShadersComplete(peer.shadowRoot!);
  });

  it.each(['Play', 'Take'])(
    'retains the settling draw error of an animated %s for the next action',
    async (command) => {
      const data = { gain: 0.7 };
      const { g, output, step, checkRetainedError } = await coordinated(gainLayer, data);
      const request =
        command === 'Play'
          ? g.playAction({ delta: 1 })
          : g.customAction({
              id: 'transition.take',
              payload: { slotId: 'main', stateId: 'title', data },
            });
      let answered = false;
      const completion = request.then((result) => {
        answered = true;
        return result;
      });
      for (let i = 0; i < 5; i++) await turn();
      await step(9);
      expect(answered).toBe(false);
      expect(g.getPlayoutSnapshot().frame).toBe(9);
      expect(picture(output()).gain).toBe(0.7);
      page.drawErrorGain = 0.7;
      page.drawError = 1282;
      await step();
      expect(page.drawError).toBe(0);
      expect(g.getPlayoutSnapshot().frame).toBe(10);
      await completion;
      if (command === 'Play')
        expect.soft(g.getPlayoutSnapshot().error ?? '', 'Play snapshot').toContain('1282');
      await checkRetainedError();
    },
  );

  it('retains a coordinated effect upload error at the gain switch for the next action', async () => {
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation(
      (host) => async () =>
        Object.assign(document.createElement('canvas'), {
          sourceGain: outputs(host)[0]?.picture?.gain,
        }),
    );
    const { g, output, step, checkRetainedError } = await coordinated(
      {
        ...boundEffect(),
        updateTransition: { style: 'crossfade', durationFrames: 10, distance: 0 },
      },
      { gain: 0.7 },
    );
    expect(await g.playAction({ delta: 1, skipAnimation: true })).toMatchObject({
      statusCode: 200,
    });
    const out = output();
    // Only the effect canvas needs a Web Animation to hold its sampled crossfade pose.
    const effect = out.getRootNode().querySelector('[data-ograf-shader-effect-output]')!;
    Object.assign(effect, { animate: () => ({ cancel() {} }) });
    const gl = picture(out).gpu.gl;
    const upload = gl.texImage2D.getMockImplementation()!;
    let failedAt: number | undefined;
    gl.texImage2D.mockImplementation((...args) => {
      if (failedAt === undefined && args.length === 6 && args[5]?.copiedFrom?.sourceGain === 1.7) {
        failedAt = g.getPlayoutSnapshot().frame;
        page.failUpload = 'effect';
      }
      return upload(...args);
    });
    let answered = false;
    const update = g
      .updateAction({ data: { slots: { main: { data: { gain: 1.7 } } } } })
      .then((result) => {
        answered = true;
        return result;
      });
    for (let i = 0; i < 5; i++) await turn();
    await step(4);
    expect(answered).toBe(false);
    expect(picture(out).gain).toBe(0.7);
    expect(failedAt).toBeUndefined();
    const uploads = page.effectUploads;
    await step();
    expect(picture(out).gain).toBe(1.7);
    expect(page.effectUploads).toBeGreaterThan(uploads);
    expect(failedAt).toBe(5);
    expect(page.failUpload).toBeUndefined();
    await step(5);
    await update;
    await checkRetainedError();
  });

  it.each([false, true])(
    'checks the operator gain with a pointer data event still queued = %s',
    async (overlap) => {
      playbackDocument();
      vi.spyOn(capture, 'selfStyledCapture').mockImplementation(
        () => async () => document.createElement('canvas'),
      );
      let now = 1000;
      vi.spyOn(performance, 'now').mockImplementation(() => now);
      const worker = holdOnce();
      const mask = holdOnce();
      worker.arm();
      mask.arm();
      const writes: string[] = [];
      // Wait represents a second pointer worker still executing. Mix is already
      // queued for the first pointer's output and reads its inputs only when called.
      vi.spyOn(sandbox, 'createLogicFunctionSandbox').mockImplementation((_owner, options) => ({
        ready: Promise.resolve(),
        dispose() {},
        async invoke(ctx) {
          if (options.name === 'Mix') {
            if (ctx.event.type !== 'data') return {};
            const value = Number(ctx.data.level ?? ctx.data.axis);
            writes.push(Object.keys(ctx.event.changed ?? {}).join(',') + '=' + value);
            return { data: { output: value } };
          }
          if (ctx.event.type === 'tick' && ctx.pointer) {
            if (options.name === 'Wait') {
              await worker.wait();
              return {};
            }
            return { data: { value: ctx.pointer.x / size.width } };
          }
          return { wakeAt: ctx.nowMs + 16 };
        },
      }));
      vi.mocked(masks.createShaderPaintMask).mockImplementation((_host, element) => ({
        ready:
          element.type === 'text' && element.content === 'NEW'
            ? (mask.wait() ?? Promise.resolve())
            : Promise.resolve(),
        update: async () => document.createElement('canvas'),
        textTint: () => null,
        dispose() {},
      }));
      reserveForLoops();
      const peer = connect(layer());
      await load(peer, 'realtime');
      const pointer = pointerFunctions(true)[0]!;
      pointer.source =
        'ctx=>ctx.event.type==="tick"&&ctx.pointer?{data:{value:ctx.pointer.x/640}}:{wakeAt:ctx.nowMs+16}';
      const owner = connectConfigured(
        GraphicElement,
        [
          pointer,
          {
            ...pointer,
            id: 'wait',
            name: 'Wait',
            source: 'ctx=>ctx.event.type==="tick"?{}:{wakeAt:ctx.nowMs+16}',
            outputs: {},
          },
          {
            ...pointer,
            id: 'mix',
            name: 'Mix',
            pointer: false,
            inputs: { axis: 'pos', level: 'manual' },
            outputs: { output: 'gain' },
            source: 'ctx=>ctx.event.type==="data"?{data:{output:ctx.data.level??ctx.data.axis}}:{}',
          },
        ],
        boundEffect(),
        titleText(),
      );
      await load(owner, 'realtime');
      expect(await owner.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
      await turn();
      const out = primary(owner);
      expect(owner.applySharedInput({ type: 'pointer-move', position: { x: 0.25, y: 0.5 } })).toBe(
        true,
      );
      now += 25;
      frame();
      for (let i = 0; i < 5; i++) await turn();
      expect(worker.started).toBe(true);
      expect(writes).toEqual([]);
      expectSharedWhenFull(peer, owner);
      if (!overlap) {
        worker.release();
        for (let i = 0; i < 6; i++) await turn();
        now += 25;
        frame();
        for (let i = 0; i < 4; i++) await turn();
        expect(writes).toEqual(['axis=0.25']);
      }
      // Keep the operator's action open while its new text waits for fonts.
      // Arm before dispatch so the control and the queued case fail the same first draw.
      page.drawErrorGain = 1.7;
      page.drawError = 1282;
      let faultAtResponse: number | undefined;
      const update = owner
        .updateAction({ data: { manual: 1.7, news: 'NEW' }, skipAnimation: true })
        .then((result) => {
          faultAtResponse = page.drawError;
          return result;
        });
      try {
        for (let i = 0; i < 12 && !mask.started; i++) await turn();
        expect(mask.started).toBe(true);
        if (overlap) expect(writes).toEqual([]);
        worker.release();
        for (let i = 0; i < 6; i++) await turn();
        now += 25;
        frame();
        for (let i = 0; i < 4; i++) await turn();
        expect(writes).toEqual([overlap ? 'axis=1.7' : 'axis=0.25', 'level=1.7']);
        expect(page.drawError).toBe(0);
        expect(picture(out).gain).toBe(1.7);
      } finally {
        worker.release();
        mask.release();
      }
      const response = await update;
      expect(faultAtResponse).toBe(0);
      expect((await peer.updateAction({ data: {}, skipAnimation: true }))?.statusCode).toBe(200);
      expect(response?.statusCode).toBe(550);
      expect(response?.statusMessage).toContain('1282');
    },
  );
});

describe('shader draw and capture boundaries', () => {
  it('does not replay an already checked playback frame on a second wait', async () => {
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    const graphic = await playing(layer(shader));
    expectSharedWhenFull(peer, graphic);
    const out = primary(graphic);
    frame();
    const submitted = picture(out).serial;
    await waitForShadersComplete(graphic.shadowRoot!);
    const checked = picture(out).serial;
    expect(checked).toBeGreaterThan(submitted);
    await waitForShadersComplete(graphic.shadowRoot!);
    expect(picture(out).serial).toBe(checked);
  });

  it('reports an effect upload failure when a wait joins a playback capture', async () => {
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    const { graphic, hold } = capturedLayer(sources[0]);
    await load(graphic, 'realtime');
    expectSharedWhenFull(peer, graphic);
    hold.arm();
    frame();
    await turn();
    // The frame began without a caller. Its input is still waiting to be uploaded.
    const waiting = waitForShaderEffectStacksReady(graphic.shadowRoot!);
    page.failUpload = 'effect';
    hold.release();
    expect(hold.started).toBe(true);
    await expect(waiting).rejects.toThrow(/1282/);
    expect(page.failUpload).toBeUndefined();
    await waitForShadersComplete(peer.shadowRoot!);
  });

  it('checks an operator gain when a playback sample joins the pending draw', async () => {
    reserveForLoops();
    const peer = await playing(layer(gainShader(1.1)));
    const graphic = await playing(layer(shader));
    expectSharedWhenFull(peer, graphic);
    const host = shaderHost(graphic);
    const out = primary(graphic);
    const before = picture(out).serial;
    expect(updateShaderParameters(host, gainShader(1.7))).toBe(true);
    // A playback sample keeps the operator's gain and changes the speed before either is drawn.
    runWork(true, () => {
      expect(updateShaderParameters(host, { ...gainShader(1.7), speed: 3 })).toBe(true);
    });
    expect(picture(out).serial).toBe(before);
    page.drawErrorGain = 1.7;
    page.drawError = 1282;
    frame();
    expect(page.drawError).toBe(0);
    expect(picture(out).gain).toBe(1.7);
    await expect(waitForShadersComplete(graphic.shadowRoot!)).rejects.toThrow(/1282/);
    await waitForShadersComplete(peer.shadowRoot!);
  });

  it('refreshes an effect after a uniform-only change at the same content time', async () => {
    const { graphic, gain } = capturedLayer(sources[0]);
    await load(graphic, 'non-realtime');
    expect(gain()).toBe(0.5);
    const out = primary(graphic);
    const time = picture(out).time;
    expect(updateShaderParameters(shaderHost(graphic), gainShader(1.7))).toBe(true);
    expect(picture(out).gain).toBe(1.7);
    expect(picture(out).time).toBe(time);
    await waitForShaderEffectStacksReady(graphic.shadowRoot!, 'submitted');
    expect(gain()).toBe(1.7);
  });

  it('includes a late shader image in the submitted effect before its first wait resolves', async () => {
    const host = container(scope(false));
    const hold = holdOnce();
    const snapshots = new Map<Surface, boolean>();
    vi.spyOn(capture, 'selfStyledCapture').mockImplementation(() => async () => {
      const copy = document.createElement('canvas');
      const input = picture(outputs(host)[0]!).image as HTMLImageElement | undefined;
      snapshots.set(copy as unknown as Surface, input?.complete === true);
      await hold.wait();
      return copy;
    });
    cleanup.push(() => {
      removeShaderEffectStack(host);
      disposeShader(host);
    });
    page.holdImages = true;
    mountShader(host, imageShader, size);
    hold.arm();
    applyShaderEffectStack(host, withEffect(imageShader).effects, 0);
    // Keep a single capture in flight. A second request or GPU wait could hide a stale first result.
    const waiting = waitForShaderEffectStacksReady(host, 'submitted');
    try {
      await turn();
      expect(hold.started).toBe(true);
      expect([...snapshots.values()]).toEqual([false]);
      page.holdImages = false;
      for (const decode of page.decodes.splice(0)) decode();
      expect(picture(outputs(host)[0]!).image).toMatchObject({ complete: true });
    } finally {
      hold.release();
    }
    await waiting;
    const output = host.querySelector('[data-ograf-shader-effect-output]') as unknown as Surface;
    expect(snapshots.get(output.effectInput!)).toBe(true);
  });
});
