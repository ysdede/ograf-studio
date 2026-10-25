import { describe, expect, it, vi } from 'vitest';
import type { CompiledGraphicDescriptor } from '@ograf-editor/ograf-types';
import {
  createDefaultTransform,
  createLayerEffects,
  createTextElement,
} from '@ograf-editor/scene-model';

const mock = vi.hoisted(() => {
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
  }
  vi.stubGlobal('HTMLElement', Host);
  vi.stubGlobal('document', { createElement: () => new Host() });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return { Host, observeFrame: undefined as (() => void) | undefined };
});

vi.mock('./buildRuntimeTimeline', () => ({
  buildRuntimeTimeline: () => {
    let frameTime = 0;
    return {
      frame: () => frameTime,
      seek(value: number) {
        frameTime = value;
      },
      durationFrames: () => 46,
      setClockOwner() {},
      animateTo(target: number, callbacks: { onUpdate: () => void; onComplete: () => void }) {
        frameTime = 34;
        callbacks.onUpdate();
        mock.observeFrame?.();
        frameTime = target;
        callbacks.onUpdate();
        callbacks.onComplete();
        return { cancel() {} };
      },
      dispose() {},
      pause() {},
    };
  },
}));
vi.mock('gsap', () => ({
  default: {
    set: (host: { style: Record<string, string> }, values: Record<string, unknown>) => {
      for (const [key, value] of Object.entries(values)) host.style[key] = String(value);
    },
  },
}));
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
  waitForElementContentReady: async () => {},
}));

import { GraphicElement } from './GraphicElement';

const textLayer = (id: string, dataKey: string): CompiledGraphicDescriptor['layers'][number] => ({
  id,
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
  bindings: [{ dataKey, targetProperty: 'content' }],
  visualRules: [],
});

const descriptor = (): CompiledGraphicDescriptor => ({
  width: 1920,
  height: 1080,
  frameRate: 60,
  backgroundColor: 'transparent',
  layers: [textLayer('identity', 'identity'), textLayer('accent', 'accent')],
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
});

const seek = async (graphic: GraphicElement, timestamp: number) => {
  const result = await graphic.goToTime({ timestamp });
  if (result?.statusCode !== 200) throw new Error(JSON.stringify(result));
};

import { sampleCompiledLayerVisualState } from './loopRendering';
import { createLayerLoopClip } from '@ograf-editor/scene-model';

const phasedDescriptor = (): CompiledGraphicDescriptor => {
  const authored = descriptor();
  authored.keyframes = [
    { id: 'start', frame: 0, role: 'start' },
    { id: 'hold', frame: 28, role: 'step' },
    { id: 'end', frame: 46, role: 'end' },
  ];
  authored.stepKeyframeIds = ['hold'];
  authored.stepCount = 1;
  authored.transitions = [
    { fromKeyframeId: 'start', toKeyframeId: 'hold', durationFrames: 28, easing: 'linear' },
    { fromKeyframeId: 'hold', toKeyframeId: 'end', durationFrames: 18, easing: 'linear' },
  ];
  authored.layers[0]!.animationTracks.opacity = [
    { id: 'panel-hold', frame: 28, value: 1, easing: 'linear' },
    { id: 'panel-exit-start', frame: 38, value: 1, easing: 'linear' },
    { id: 'panel-end', frame: 46, value: 0, easing: 'linear' },
  ];
  authored.layers[1]!.animationTracks.opacity = [
    { id: 'meta-hold', frame: 28, value: 1, easing: 'linear' },
    { id: 'meta-end', frame: 34, value: 0, easing: 'linear' },
    { id: 'meta-global-end', frame: 46, value: 0, easing: 'linear' },
  ];
  return authored;
};

describe('authored phased OUT regression', () => {
  it('canonical visual sampler preserves panel hold and completed metadata at frame34', () => {
    const authored = phasedDescriptor();
    expect(sampleCompiledLayerVisualState(authored.layers[0]!, 34).transform.opacity).toBe(1);
    expect(sampleCompiledLayerVisualState(authored.layers[1]!, 34).transform.opacity).toBe(0);
  });
  it('public scheduled STOP must preserve the authored metadata-first exit', async () => {
    class Graphic extends GraphicElement {
      static descriptor = phasedDescriptor();
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    try {
      expect(
        await graphic.load({
          renderType: 'non-realtime',
          renderCharacteristics: { resolution: { width: 1920, height: 1080 }, frameRate: 60 },
          data: {},
        }),
      ).toMatchObject({ statusCode: 200 });
      expect(
        await graphic.setActionsSchedule({
          schedule: [
            { timestamp: 0, action: { type: 'playAction', params: { skipAnimation: true } } },
            { timestamp: 100, action: { type: 'stopAction', params: {} } },
          ],
        }),
      ).toMatchObject({ statusCode: 200 });
      await seek(graphic, 200);
      const root = graphic.shadowRoot as unknown as InstanceType<typeof mock.Host>;
      const hosts = root.children.filter((child) => child.style.position === 'absolute');
      // 100ms into an18-frame OUT is global frame34. Metadata has reached0;
      // the panel stays at1 until global frame38. These are canonical authored keys.
      const observed = {
        panel: Number(hosts[0]!.style.opacity),
        metadata: Number(hosts[1]!.style.opacity),
      };
      expect(observed).toEqual({ panel: 1, metadata: 0 });
    } finally {
      await graphic.dispose();
    }
  });
});

describe('authored OUT compatibility boundaries', () => {
  const loadFixture = async (
    authored: CompiledGraphicDescriptor,
    renderType: 'realtime' | 'non-realtime' = 'non-realtime',
  ) => {
    class Graphic extends GraphicElement {
      static descriptor = authored;
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    expect(
      await graphic.load({
        renderType,
        renderCharacteristics: { resolution: { width: 1920, height: 1080 }, frameRate: 60 },
        data: {},
      }),
    ).toMatchObject({ statusCode: 200 });
    return graphic;
  };
  const values = (graphic: GraphicElement) =>
    (graphic.shadowRoot as unknown as InstanceType<typeof mock.Host>).children
      .filter((h) => h.style.position === 'absolute')
      .map((h) => Number(h.style.opacity));
  it.each(['stopAction', 'playAction'] as const)(
    'preserves phased final-Step %s on backward/repeated seeks',
    async (method) => {
      const graphic = await loadFixture(phasedDescriptor());
      try {
        await graphic.setActionsSchedule({
          schedule: [
            { timestamp: 0, action: { type: 'playAction', params: { skipAnimation: true } } },
            { timestamp: 100, action: { type: method, params: {} } },
          ],
        });
        await seek(graphic, 200);
        expect(values(graphic)).toEqual([1, 0]);
        await seek(graphic, 400);
        expect(values(graphic)).toEqual([0, 0]);
        await seek(graphic, 200);
        expect(values(graphic)).toEqual([1, 0]);
        await seek(graphic, 200);
        expect(values(graphic)).toEqual([1, 0]);
      } finally {
        await graphic.dispose();
      }
    },
  );
  it.each(['stopAction', 'playAction'] as const)(
    'public realtime %s preserves the authored tail',
    async (method) => {
      const graphic = await loadFixture(phasedDescriptor(), 'realtime');
      try {
        expect(await graphic.playAction({ skipAnimation: true })).toMatchObject({
          statusCode: 200,
          currentStep: 0,
        });
        let observed: number[] | undefined;
        mock.observeFrame = () => {
          observed = values(graphic);
        };
        expect(await graphic[method]({})).toMatchObject({ statusCode: 200 });
        expect(observed).toEqual([1, 0]);
        expect(values(graphic)).toEqual([0, 0]);
      } finally {
        mock.observeFrame = undefined;
        await graphic.dispose();
      }
    },
  );
  it('still exits an earlier Step directly without exposing later Step states', async () => {
    const authored = phasedDescriptor();
    authored.keyframes.splice(1, 0, { id: 'early', frame: 10, role: 'step' });
    authored.stepKeyframeIds = ['early', 'hold'];
    authored.stepCount = 2;
    const graphic = await loadFixture(authored);
    try {
      await graphic.setActionsSchedule({
        schedule: [
          { timestamp: 0, action: { type: 'playAction', params: { skipAnimation: true } } },
          { timestamp: 100, action: { type: 'stopAction', params: {} } },
        ],
      });
      await seek(graphic, 200);
      for (const value of values(graphic)) expect(value).toBeCloseTo(2 / 3, 12);
    } finally {
      await graphic.dispose();
    }
  });
  it('skips final-Step OUT animation when skipAnimation is requested', async () => {
    const graphic = await loadFixture(phasedDescriptor());
    try {
      await graphic.setActionsSchedule({
        schedule: [
          { timestamp: 0, action: { type: 'playAction', params: { skipAnimation: true } } },
          { timestamp: 100, action: { type: 'stopAction', params: { skipAnimation: true } } },
        ],
      });
      await seek(graphic, 100);
      expect(values(graphic)).toEqual([0, 0]);
    } finally {
      await graphic.dispose();
    }
  });
  it('preserves active loop opacity at exit start and completes early metadata without negative opacity', async () => {
    const authored = phasedDescriptor();
    authored.layers[1]!.loop = createLayerLoopClip({
      activation: { type: 'lifecycle' },
      durationFrames: 20,
      tracks: {
        opacity: [
          { id: 'a', frame: 0, value: 0.4, easing: 'linear' },
          { id: 'b', frame: 20, value: 0.4, easing: 'linear' },
        ],
      },
    });
    const graphic = await loadFixture(authored);
    try {
      await graphic.setActionsSchedule({
        schedule: [
          { timestamp: 0, action: { type: 'playAction', params: { skipAnimation: true } } },
          { timestamp: 100, action: { type: 'stopAction', params: {} } },
        ],
      });
      await seek(graphic, 100);
      expect(values(graphic)).toEqual([1, 0.4]);
      await seek(graphic, 150);
      expect(values(graphic)[0]).toBe(1);
      expect(values(graphic)[1]).toBeCloseTo(0.2, 12);
      await seek(graphic, 200);
      expect(values(graphic)).toEqual([1, 0]);
      await seek(graphic, 400);
      expect(values(graphic)).toEqual([0, 0]);
      await seek(graphic, 150);
      expect(values(graphic)[1]).toBeCloseTo(0.2, 12);
    } finally {
      await graphic.dispose();
    }
  });
  it('preserves active custom-action loop opacity at exit start and completes early metadata without negative opacity', async () => {
    const authored = phasedDescriptor();
    authored.layers[1]!.loop = createLayerLoopClip({
      activation: { type: 'customAction', customActionId: 'pulse' },
      durationFrames: 20,
      tracks: {
        opacity: [
          { id: 'a', frame: 0, value: 0.4, easing: 'linear' },
          { id: 'b', frame: 20, value: 0.4, easing: 'linear' },
        ],
      },
    });
    authored.customActions = [{ id: 'pulse', name: 'Pulse', durationFrames: 20 }];
    const graphic = await loadFixture(authored);
    try {
      await graphic.setActionsSchedule({
        schedule: [
          { timestamp: 0, action: { type: 'playAction', params: { skipAnimation: true } } },
          { timestamp: 50, action: { type: 'customAction', params: { id: 'pulse' } } },
          { timestamp: 100, action: { type: 'stopAction', params: {} } },
        ],
      });
      await seek(graphic, 100);
      expect(values(graphic)).toEqual([1, 0.4]);
      await seek(graphic, 150);
      expect(values(graphic)[0]).toBe(1);
      expect(values(graphic)[1]).toBeCloseTo(0.2, 12);
      await seek(graphic, 200);
      expect(values(graphic)).toEqual([1, 0]);
      await seek(graphic, 400);
      expect(values(graphic)).toEqual([0, 0]);
      await seek(graphic, 150);
      expect(values(graphic)[1]).toBeCloseTo(0.2, 12);
    } finally {
      await graphic.dispose();
    }
  });
});
