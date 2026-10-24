import { describe, expect, it, vi } from 'vitest';
import type { CompiledGraphicDescriptor } from '@ograf-editor/ograf-types';
import {
  createDefaultTransform,
  createLayerEffects,
  createTextElement,
} from '@ograf-editor/scene-model';

const mock = vi.hoisted(() => {
  const animations: Array<{
    cancelled: boolean;
    keyframes: Keyframe[];
    options: KeyframeAnimationOptions;
  }> = [];
  let readyCalls = 0;
  let readyGateAt: number | null = null;
  let readyGate: Promise<void> | null = null;
  const rafCallbacks: FrameRequestCallback[] = [];
  class Host {
    style: Record<string, string> = {};
    dataset: Record<string, string> = {};
    children: Host[] = [];
    firstElementChild: Host | null = null;
    shadowRoot: Host | null = null;
    ownerDocument = {};
    textContent = '';
    attachShadow() {
      return (this.shadowRoot = new Host());
    }
    replaceChildren() {
      this.children = [];
    }
    appendChild(child: Host) {
      this.children.push(child);
      return child;
    }
    addEventListener() {}
    removeEventListener() {}
    querySelectorAll() {
      return [];
    }
    querySelector() {
      return null;
    }
    animate(keyframes: Keyframe[], options: KeyframeAnimationOptions) {
      const record = { cancelled: false, keyframes, options };
      animations.push(record);
      return {
        finished: Promise.resolve(),
        cancel() {
          record.cancelled = true;
        },
      } as unknown as Animation;
    }
  }
  vi.stubGlobal('HTMLElement', Host);
  vi.stubGlobal('document', { createElement: () => new Host() });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    rafCallbacks.push(callback);
    return rafCallbacks.length;
  });
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return {
    Host,
    animations,
    get readyCalls() {
      return readyCalls;
    },
    set readyGateAt(value: number | null) {
      readyGateAt = value;
    },
    set readyGate(value: Promise<void> | null) {
      readyGate = value;
    },
    async waitForContentReady() {
      readyCalls += 1;
      if (readyCalls === readyGateAt) await readyGate;
    },
    runAnimationFrame(time: number) {
      rafCallbacks.splice(0).forEach((callback) => callback(time));
    },
    reset() {
      readyCalls = 0;
      readyGateAt = null;
      readyGate = null;
      animations.length = 0;
      rafCallbacks.length = 0;
    },
  };
});

vi.mock('./buildRuntimeTimeline', () => ({
  buildRuntimeTimeline: () => ({
    frame: () => 0,
    seek() {},
    dispose() {},
    pause() {},
    setClockOwner() {},
  }),
}));
vi.mock('gsap', () => ({ default: { set: () => {} } }));
vi.mock('./documentFonts', () => ({ registerDocumentFonts: async () => {} }));
vi.mock('lottie-web/build/player/lottie_light_canvas.js', () => ({ default: {} }));
vi.mock('./maskRendering', () => ({ applyCompiledMasks: () => {} }));
vi.mock('./effectCompositing', () => ({ applyLayerEffectsFilter: () => {} }));
vi.mock('./shaderRendering', () => ({
  ShaderContextLostError: class ShaderContextLostError extends Error {},
  shaderBackingSizeForLayer: () => ({ width: 1, height: 1 }),
}));
vi.mock('./shaderPaintRendering', () => ({ shaderStrokePaddingForLayer: () => 0 }));
vi.mock('./renderElement', () => ({
  renderElementContent: (host: InstanceType<typeof mock.Host>, element: { content?: string }) => {
    const child = host.firstElementChild ?? new mock.Host();
    child.textContent = element.content ?? '';
    host.firstElementChild = child;
    if (!host.children.includes(child)) host.appendChild(child);
  },
  resolveBoundElement: (
    layer: {
      element: Record<string, unknown>;
      bindings?: Array<{ dataKey: string; targetProperty: string }>;
    },
    data: Record<string, unknown>,
  ) => {
    const element = { ...layer.element };
    for (const binding of layer.bindings ?? []) {
      if (binding.targetProperty === 'content' && data[binding.dataKey] !== undefined)
        element.content = String(data[binding.dataKey]);
    }
    return element;
  },
  resolveBoundEffects: (_layer: unknown, _data: unknown, effects: unknown) => effects,
  applyAnimatedPaint: () => {},
  disposeElementContent: () => {},
  lottieBackingSizeForLayer: () => ({ width: 1, height: 1 }),
  renderAnimatedElementAtTime: () => {},
  refreshLottiePresentation: () => {},
  setLottieDeterministicRendering: () => {},
  waitForElementContentReady: () => mock.waitForContentReady(),
}));

import { GraphicElement } from './GraphicElement';

const descriptor = (): CompiledGraphicDescriptor => ({
  width: 1920,
  height: 1080,
  frameRate: 60,
  backgroundColor: 'transparent',
  layers: [
    {
      id: 'identity',
      isVisible: true,
      element: createTextElement({
        content: 'INITIAL',
        autoFit: 'fixed',
        fontFamily: 'Arial',
        fontSize: 42,
        verticalAlign: 'middle',
      }),
      effects: createLayerEffects(),
      keyframes: [
        {
          id: 'start',
          frame: 0,
          easing: 'linear',
          transform: createDefaultTransform({ x: 0, y: 0, width: 800, height: 100 }),
        },
      ],
      animationTracks: {},
      bindings: [{ dataKey: 'identity', targetProperty: 'content' }],
      visualRules: [],
    },
  ],
  keyframes: [
    { id: 'start', frame: 0, role: 'start' },
    { id: 'end', frame: 120, role: 'end' },
  ],
  transitions: [],
  startKeyframeId: 'start',
  endKeyframeId: 'end',
  stepKeyframeIds: [],
  stepCount: 0,
  customActions: [],
  updateTransitionFrames: 9,
  updateInterruption: 'replace',
});

describe('realtime update animation lifecycle', () => {
  it('retires finished fill effects when the same instance is loaded for non-realtime output', async () => {
    mock.reset();
    class Graphic extends GraphicElement {
      static descriptor = descriptor();
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    const characteristics = { resolution: { width: 1920, height: 1080 }, frameRate: 60 };
    expect(
      await graphic.load({
        renderType: 'realtime',
        renderCharacteristics: characteristics,
        data: { identity: 'INITIAL' },
      }),
    ).toMatchObject({ statusCode: 200 });
    expect(await graphic.updateAction({ data: { identity: 'UPDATED' } })).toMatchObject({
      statusCode: 200,
    });
    expect(mock.animations).toHaveLength(2);
    expect(mock.animations.map((animation) => animation.options.fill)).toEqual([
      'forwards',
      'both',
    ]);
    // Both phases use fill:forwards. The outgoing effect must be retired when its incoming
    // replacement is attached, and the incoming effect must be retired when it finishes.
    expect(mock.animations.every((animation) => animation.cancelled)).toBe(true);

    expect(
      await graphic.load({
        renderType: 'non-realtime',
        renderCharacteristics: characteristics,
        data: { identity: 'INITIAL' },
      }),
    ).toMatchObject({ statusCode: 200 });

    expect(mock.animations.every((animation) => animation.cancelled)).toBe(true);
    await graphic.dispose();
  });

  it('does not let a superseded replace update continue after deferred content readiness', async () => {
    mock.reset();
    class Graphic extends GraphicElement {
      static descriptor = descriptor();
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    const characteristics = { resolution: { width: 1920, height: 1080 }, frameRate: 60 };
    expect(
      await graphic.load({
        renderType: 'realtime',
        renderCharacteristics: characteristics,
        data: { identity: 'INITIAL' },
      }),
    ).toMatchObject({ statusCode: 200 });

    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    // load performs two readiness checks; update's first check is #3 and its post-apply
    // check is #4. Hold the latter while a second replace update takes ownership.
    mock.readyGateAt = mock.readyCalls + 2;
    mock.readyGate = gate;
    const superseded = graphic.updateAction({ data: { identity: 'SUPERSEDED' } });
    await vi.waitFor(() => expect(mock.readyCalls).toBeGreaterThanOrEqual(4));
    expect(mock.animations[0]!.cancelled).toBe(false);
    const current = graphic.updateAction({ data: { identity: 'CURRENT' } });
    expect(await current).toMatchObject({ statusCode: 200 });
    release();
    expect(await superseded).toMatchObject({ statusCode: 200 });

    // The superseded update contributes its OUT animation only. It must not start an IN
    // animation after the newer generation has applied and completed its own transition.
    expect(mock.animations).toHaveLength(3);
    expect(
      mock.animations.filter((animation) => animation.keyframes.at(-1)?.opacity === 1),
    ).toHaveLength(1);
    await graphic.dispose();
  });

  it('cancels the current outgoing effect if post-apply content readiness rejects', async () => {
    mock.reset();
    class Graphic extends GraphicElement {
      static descriptor = descriptor();
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    const characteristics = { resolution: { width: 1920, height: 1080 }, frameRate: 60 };
    expect(
      await graphic.load({
        renderType: 'realtime',
        renderCharacteristics: characteristics,
        data: { identity: 'INITIAL' },
      }),
    ).toMatchObject({ statusCode: 200 });
    let reject!: (error: Error) => void;
    const gate = new Promise<void>((_resolve, rejectPromise) => {
      reject = rejectPromise;
    });
    mock.readyGateAt = mock.readyCalls + 2;
    mock.readyGate = gate;
    const updating = graphic.updateAction({ data: { identity: 'REJECTED' } });
    await vi.waitFor(() => expect(mock.readyCalls).toBeGreaterThanOrEqual(4));
    expect(mock.animations[0]!.cancelled).toBe(false);
    reject(new Error('content readiness failed'));
    expect(await updating).toMatchObject({
      statusCode: expect.any(Number),
      statusMessage: 'content readiness failed',
    });
    expect(mock.animations.every((animation) => animation.cancelled)).toBe(true);
    await graphic.dispose();
  });

  it('does not let a stale readiness rejection cancel the current replace generation', async () => {
    mock.reset();
    class Graphic extends GraphicElement {
      static descriptor = descriptor();
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    const characteristics = { resolution: { width: 1920, height: 1080 }, frameRate: 60 };
    expect(
      await graphic.load({
        renderType: 'realtime',
        renderCharacteristics: characteristics,
        data: { identity: 'INITIAL' },
      }),
    ).toMatchObject({ statusCode: 200 });
    let rejectStale!: (error: Error) => void;
    const staleGate = new Promise<void>((_resolve, rejectPromise) => {
      rejectStale = rejectPromise;
    });
    mock.readyGateAt = mock.readyCalls + 2;
    mock.readyGate = staleGate;
    const stale = graphic.updateAction({ data: { identity: 'STALE' } });
    await vi.waitFor(() => expect(mock.readyCalls).toBe(4));

    let releaseCurrent!: () => void;
    const currentGate = new Promise<void>((resolve) => {
      releaseCurrent = resolve;
    });
    mock.readyGateAt = mock.readyCalls + 2;
    mock.readyGate = currentGate;
    const current = graphic.updateAction({ data: { identity: 'CURRENT' } });
    await vi.waitFor(() => expect(mock.readyCalls).toBe(6));
    expect(mock.animations[1]!.cancelled).toBe(false);

    rejectStale(new Error('stale content readiness failed'));
    expect(await stale).toMatchObject({
      statusCode: expect.any(Number),
      statusMessage: 'stale content readiness failed',
    });
    expect(mock.animations[1]!.cancelled).toBe(false);
    releaseCurrent();
    expect(await current).toMatchObject({ statusCode: 200 });
    await graphic.dispose();
  });

  it.each(['dispose', 'disconnect'] as const)(
    'does not resume a replace update after %s teardown',
    async (teardown) => {
      mock.reset();
      class Graphic extends GraphicElement {
        static descriptor = descriptor();
      }
      const graphic = new Graphic();
      graphic.connectedCallback();
      const characteristics = { resolution: { width: 1920, height: 1080 }, frameRate: 60 };
      expect(
        await graphic.load({
          renderType: 'realtime',
          renderCharacteristics: characteristics,
          data: { identity: 'INITIAL' },
        }),
      ).toMatchObject({ statusCode: 200 });
      let release!: () => void;
      const gate = new Promise<void>((resolve) => {
        release = resolve;
      });
      mock.readyGateAt = mock.readyCalls + 2;
      mock.readyGate = gate;
      const updating = graphic.updateAction({ data: { identity: 'AFTER-TEARDOWN' } });
      await vi.waitFor(() => expect(mock.readyCalls).toBeGreaterThanOrEqual(4));
      expect(mock.animations[0]!.cancelled).toBe(false);

      if (teardown === 'dispose') {
        expect(await graphic.dispose()).toMatchObject({ statusCode: 200 });
      } else {
        graphic.disconnectedCallback();
        await new Promise<void>((resolve) => queueMicrotask(resolve));
      }
      expect(mock.animations[0]!.cancelled).toBe(true);
      const readinessCallsAtTeardown = mock.readyCalls;
      release();
      expect(await updating).toMatchObject({ statusCode: 200 });
      expect(mock.readyCalls).toBe(readinessCallsAtTeardown);
      expect(mock.animations).toHaveLength(1);
    },
  );

  it('uses and restores rule-owned opacity across update animation phases', async () => {
    mock.reset();
    const authored = descriptor();
    authored.layers[0]!.visualRules = [
      {
        id: 'stop-fade',
        name: 'Fade on stop',
        enabled: true,
        trigger: 'stop',
        dataKey: '',
        sourcePath: [],
        operator: 'equals',
        conditions: [{ dataKey: 'phase', sourcePath: [], operator: 'equals', value: 'go' }],
        actions: [{ type: 'visibility', visible: false, transitionFrames: 18 }],
      },
    ];
    class Graphic extends GraphicElement {
      static descriptor = authored;
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    const characteristics = { resolution: { width: 1920, height: 1080 }, frameRate: 60 };
    expect(
      await graphic.load({
        renderType: 'realtime',
        renderCharacteristics: characteristics,
        data: { identity: 'INITIAL', phase: 'go' },
      }),
    ).toMatchObject({ statusCode: 200 });
    const clock = vi.spyOn(performance, 'now').mockReturnValue(1000);
    expect(await graphic.stopAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    // Visibility transitions are 18 frames at 60 fps (300 ms). Sample the rule fade halfway.
    clock.mockReturnValue(1150);
    mock.runAnimationFrame(1150);
    const root = graphic.shadowRoot as unknown as InstanceType<typeof mock.Host>;
    const layerHost = root.children.find((child) => child.style.position === 'absolute')!;
    const content = layerHost.firstElementChild!;
    expect(Number(content.style.opacity)).toBeCloseTo(0.5, 1);

    expect(await graphic.updateAction({ data: { identity: 'UPDATED' } })).toMatchObject({
      statusCode: 200,
    });
    const [out, incoming] = mock.animations;
    expect(out!.keyframes[0]!.opacity).toBeCloseTo(0.5, 1);
    expect(incoming!.keyframes.at(-1)!.opacity).toBeCloseTo(0.5, 1);
    expect(content.style.opacity).toBe('0.5');
    clock.mockRestore();
    await graphic.dispose();
  });

  it('restores schedule-owned opacity when load or update cancellation takes ownership', async () => {
    const characteristics = { resolution: { width: 1920, height: 1080 }, frameRate: 60 };
    const createScheduled = async () => {
      mock.reset();
      class Graphic extends GraphicElement {
        static descriptor = descriptor();
      }
      const graphic = new Graphic();
      graphic.connectedCallback();
      expect(
        await graphic.load({
          renderType: 'non-realtime',
          renderCharacteristics: characteristics,
          data: { identity: 'INITIAL' },
        }),
      ).toMatchObject({ statusCode: 200 });
      expect(
        await graphic.setActionsSchedule({
          schedule: [
            {
              timestamp: 280,
              action: { type: 'updateAction', params: { data: { identity: 'SCHEDULED' } } },
            },
          ],
        }),
      ).toMatchObject({ statusCode: 200 });
      expect(await graphic.goToTime({ timestamp: 317.5 })).toMatchObject({ statusCode: 200 });
      const root = graphic.shadowRoot as unknown as InstanceType<typeof mock.Host>;
      const content = root.children.find(
        (child) => child.style.position === 'absolute',
      )!.firstElementChild!;
      expect(Number(content.style.opacity)).toBeGreaterThan(0);
      expect(Number(content.style.opacity)).toBeLessThan(1);
      return { graphic, content };
    };

    const forLoad = await createScheduled();
    expect(
      await forLoad.graphic.load({
        renderType: 'realtime',
        renderCharacteristics: characteristics,
        data: { identity: 'INITIAL' },
      }),
    ).toMatchObject({ statusCode: 200 });
    expect(forLoad.content.style.opacity).toBe('');
    await forLoad.graphic.dispose();

    const forSkipUpdate = await createScheduled();
    expect(
      await forSkipUpdate.graphic.updateAction({
        data: { identity: 'SKIPPED' },
        skipAnimation: true,
      }),
    ).toMatchObject({ statusCode: 200 });
    expect(forSkipUpdate.content.style.opacity).toBe('');
    await forSkipUpdate.graphic.dispose();

    const forReplaceUpdate = await createScheduled();
    expect(
      await forReplaceUpdate.graphic.updateAction({ data: { identity: 'REPLACED' } }),
    ).toMatchObject({ statusCode: 200 });
    expect(forReplaceUpdate.content.style.opacity).toBe('');
    await forReplaceUpdate.graphic.dispose();
  });
});
