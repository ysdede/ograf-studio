import { describe, expect, it, vi } from 'vitest';
import type { CompiledGraphicDescriptor, ScheduledAction } from '@ograf-editor/ograf-types';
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
  return { Host };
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
  waitForElementContentReady: async () => {},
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
        content: 'DESIGN DEFAULT',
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
});

async function loaded() {
  class Graphic extends GraphicElement {
    static descriptor = descriptor();
  }
  const graphic = new Graphic();
  graphic.connectedCallback();
  const result = await graphic.load({
    renderType: 'non-realtime',
    renderCharacteristics: { resolution: { width: 1920, height: 1080 }, frameRate: 60 },
    data: { identity: 'INITIAL' },
  });
  expect(result).toMatchObject({ statusCode: 200 });
  return graphic;
}

const scheduled = (...entries: ScheduledAction[]): ScheduledAction[] => entries;
const update = (timestamp: number, data: Record<string, unknown>): ScheduledAction => ({
  timestamp,
  action: { type: 'updateAction', params: { data } },
});
const stop = (timestamp: number): ScheduledAction => ({
  timestamp,
  action: { type: 'stopAction', params: {} },
});
const visibleText = (graphic: GraphicElement) => {
  const root = graphic.shadowRoot as unknown as InstanceType<typeof mock.Host>;
  return root.children.filter((child) => child.style.position === 'absolute')[0]?.firstElementChild
    ?.textContent;
};
const seek = async (graphic: GraphicElement, timestamp: number) => {
  const result = await graphic.goToTime({ timestamp });
  if (result?.statusCode !== 200) throw new Error(JSON.stringify(result));
};

describe('scheduled bound text data replay', () => {
  it('shows initial, updated, and restored data across settled seeks and backward replay', async () => {
    const graphic = await loaded();
    await graphic.setActionsSchedule({
      schedule: scheduled(update(100, { identity: 'UPDATED' }), stop(251)),
    });

    await seek(graphic, 99);
    expect(visibleText(graphic)).toBe('INITIAL');
    await seek(graphic, 100);
    expect(visibleText(graphic)).toBe('INITIAL');
    await seek(graphic, 250);
    expect(visibleText(graphic)).toBe('UPDATED');
    await seek(graphic, 99);
    expect(visibleText(graphic)).toBe('INITIAL');
    await seek(graphic, 250);
    expect(visibleText(graphic)).toBe('UPDATED');

    await graphic.dispose();
  });
});
