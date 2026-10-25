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

async function loaded(data: Record<string, unknown> = { identity: 'INITIAL' }) {
  class Graphic extends GraphicElement {
    static descriptor = descriptor();
  }
  const graphic = new Graphic();
  graphic.connectedCallback();
  const result = await graphic.load({
    renderType: 'non-realtime',
    renderCharacteristics: { resolution: { width: 1920, height: 1080 }, frameRate: 60 },
    data,
  });
  expect(result).toMatchObject({ statusCode: 200 });
  return graphic;
}

const update = (timestamp: number, data: Record<string, unknown>): ScheduledAction => ({
  timestamp,
  action: { type: 'updateAction', params: { data } },
});
const stop = (timestamp: number): ScheduledAction => ({
  timestamp,
  action: { type: 'stopAction', params: {} },
});
const opacity = (graphic: GraphicElement, layerIndex = 0) => {
  const root = graphic.shadowRoot as unknown as InstanceType<typeof mock.Host>;
  const layer = root.children.filter((child) => child.style.position === 'absolute')[layerIndex];
  return layer?.firstElementChild?.style.opacity ?? '';
};
const seek = async (graphic: GraphicElement, timestamp: number) => {
  const result = await graphic.goToTime({ timestamp });
  if (result?.statusCode !== 200) throw new Error(JSON.stringify(result));
};

describe('scheduled update content opacity', () => {
  it('produces the same state when seeking backward from a later update', async () => {
    const graphic = await loaded();
    await graphic.setActionsSchedule({ schedule: [update(280, { identity: 'NEXT' })] });
    await seek(graphic, 355);
    const fromLater = opacity(graphic);
    await seek(graphic, 270);
    const backward = opacity(graphic);
    await seek(graphic, 280);
    const atUpdate = opacity(graphic);
    await seek(graphic, 270);
    expect({ fromLater, backward, atUpdate, backwardAgain: opacity(graphic) }).toEqual({
      fromLater: '0',
      backward: '',
      atUpdate: '1',
      backwardAgain: '',
    });
    await graphic.dispose();
  });

  it('is idempotent for repeated samples at the same timestamp', async () => {
    const graphic = await loaded();
    await graphic.setActionsSchedule({ schedule: [update(280, { identity: 'NEXT' })] });
    await seek(graphic, 355);
    const first = opacity(graphic);
    await seek(graphic, 355);
    expect(opacity(graphic)).toBe(first);
    await graphic.dispose();
  });

  it('clears a prior update opacity when a later update changes another key', async () => {
    const graphic = await loaded({ identity: 'INITIAL', accent: 'OLD' });
    await graphic.setActionsSchedule({
      schedule: [update(280, { identity: 'NEXT' }), update(400, { accent: 'NEW' })],
    });
    await seek(graphic, 355);
    expect(opacity(graphic)).toBe('0');
    await seek(graphic, 400);
    expect(opacity(graphic)).toBe('');
    expect(opacity(graphic, 1)).toBe('1');
    await graphic.dispose();
  });

  it('clears a prior update opacity when the next update has no bound keys', async () => {
    const graphic = await loaded();
    await graphic.setActionsSchedule({
      schedule: [update(280, { identity: 'NEXT' }), update(400, { diagnosticOnly: true })],
    });
    await seek(graphic, 355);
    expect(opacity(graphic)).toBe('0');
    await seek(graphic, 400);
    expect(opacity(graphic)).toBe('');
    expect(opacity(graphic, 1)).toBe('');
    await graphic.dispose();
  });

  it('multiplies scheduled opacity by the active visual-rule fade', async () => {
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
    expect(
      await graphic.load({
        renderType: 'non-realtime',
        renderCharacteristics: { resolution: { width: 1920, height: 1080 }, frameRate: 60 },
        data: { identity: 'INITIAL', accent: 'OLD', phase: 'go' },
      }),
    ).toMatchObject({ statusCode: 200 });
    await graphic.setActionsSchedule({ schedule: [stop(0), update(112.5, { identity: 'NEXT' })] });
    await seek(graphic, 150);
    // Update is 25% through its 9-frame transition (0.5 opacity); the 18-frame
    // rule fade is halfway complete (0.5). Their shared content opacity is 0.25.
    expect(opacity(graphic)).toBe('0.25');
    await graphic.dispose();
  });
});
