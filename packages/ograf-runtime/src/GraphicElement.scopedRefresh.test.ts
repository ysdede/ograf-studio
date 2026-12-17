import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompiledGraphicDescriptor } from '@ograf-editor/ograf-types';
import {
  createDefaultTransform,
  createLayerEffects,
  createLayerLoopClip,
  createRectangleLayer,
  createShaderPaint,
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
    querySelectorAll() {
      return [];
    }
    setAttribute() {}
    removeAttribute() {}
    hasAttribute() {
      return false;
    }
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
  }
  vi.stubGlobal('HTMLElement', Host);
  vi.stubGlobal('document', { createElement: () => new Host() });
  vi.stubGlobal('requestAnimationFrame', () => 1);
  vi.stubGlobal('cancelAnimationFrame', () => {});
  return { sampled: [] as string[] };
});
vi.mock('./buildRuntimeTimeline', () => ({
  buildRuntimeTimeline: () => {
    let frame = 0;
    return {
      frame: () => frame,
      durationFrames: () => 30,
      seek: (value: number) => {
        frame = value;
      },
      animateTo: (value: number, options: { onUpdate?: () => void; onComplete?: () => void }) => {
        frame = value;
        options.onUpdate?.();
        options.onComplete?.();
        return { cancel() {} };
      },
      dispose() {},
      pause() {},
      setClockOwner() {},
    };
  },
}));
vi.mock('./documentFonts', () => ({ registerDocumentFonts: async () => {} }));
vi.mock('lottie-web/build/player/lottie_light_canvas.js', () => ({ default: {} }));
vi.mock('./maskRendering', () => ({ applyCompiledMasks: () => {} }));
vi.mock('./effectCompositing', () => ({
  applyLayerEffectsFilter: () => {},
  disposeLayerEffects: () => {},
  resumeLayerEffects: () => async () => {},
  suspendLayerEffects: () => {},
  waitForLayerEffectsReady: async () => {},
}));
vi.mock('./renderElement', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./renderElement')>()),
  renderElementContent: () => {},
  renderAnimatedElementAtTime: () => {},
  applyAnimatedPaint: () => {},
  disposeElementContent: () => {},
  setLottieDeterministicRendering: () => {},
  waitForElementContentReady: async () => {},
}));
vi.mock('./loopRendering', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./loopRendering')>();
  return {
    ...actual,
    sampleCompiledLayerVisualState: (
      ...args: Parameters<typeof actual.sampleCompiledLayerVisualState>
    ) => {
      mock.sampled.push(args[0].id);
      return actual.sampleCompiledLayerVisualState(...args);
    },
  };
});
import { GraphicElement } from './GraphicElement';

type Layer = CompiledGraphicDescriptor['layers'][number];

function layer(id: string, extra: Partial<Layer> = {}): Layer {
  const authored = createRectangleLayer();
  if (authored.element.type !== 'rectangle') throw Error('Expected rectangle');
  return {
    id,
    isVisible: true,
    element: {
      ...authored.element,
      fill: createShaderPaint({
        fragmentSource: `#pragma ograf gain slider min(0.0) max(2.0)
const float gain = 0.4;
void mainImage(out vec4 color, in vec2 coord) { color = vec4(gain); }`,
      }),
    },
    effects: createLayerEffects(),
    keyframes: [
      {
        id: 'start',
        frame: 0,
        easing: 'linear',
        transform: createDefaultTransform({ width: 100, height: 100 }),
      },
    ],
    animationTracks: {},
    bindings: [],
    loop: null,
    ...extra,
  } as Layer;
}

const gainBinding = { dataKey: 'k', targetProperty: 'fill.parameters.gain' } as const;

function descriptor(layers: Layer[]): CompiledGraphicDescriptor {
  return {
    width: 640,
    height: 360,
    frameRate: 10,
    backgroundColor: 'transparent',
    layers,
    keyframes: [
      { id: 'start', frame: 0, role: 'start' },
      { id: 'end', frame: 30, role: 'end' },
    ],
    transitions: [],
    startKeyframeId: 'start',
    endKeyframeId: 'end',
    stepKeyframeIds: [],
    stepCount: 0,
    customActions: [],
  };
}

/** Which layers a data update on `data` re-samples (beyond the load itself). */
async function sampledByUpdate(
  layers: Layer[],
  data: Record<string, unknown>,
  initial: Record<string, unknown> = { k: 0.5, h: 1 },
): Promise<string[]> {
  class Graphic extends GraphicElement {
    static descriptor = descriptor(layers);
  }
  const graphic = new Graphic();
  graphic.connectedCallback();
  await graphic.load({
    renderType: 'realtime',
    renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
    data: initial,
  });
  await graphic.playAction({ skipAnimation: true });
  mock.sampled.length = 0;
  await graphic.updateAction({ data, skipAnimation: true });
  const sampled = [...new Set(mock.sampled)];
  await graphic.dispose();
  return sampled;
}

beforeEach(() => {
  mock.sampled.length = 0;
});

describe('scoped data refresh', () => {
  it('re-samples only the layers that read the changed key when layers are independent', async () => {
    const sampled = await sampledByUpdate(
      [layer('other'), layer('child', { bindings: [gainBinding] })],
      { k: 1.5 },
    );
    expect(sampled).toEqual(['child']);
  });

  it('re-samples every layer when a bound child has a transform parent', async () => {
    const sampled = await sampledByUpdate(
      [layer('parent'), layer('child', { bindings: [gainBinding], transformParentId: 'parent' })],
      { k: 1.5 },
    );
    expect(sampled).toContain('parent');
  });

  it('re-samples every layer when a child keeps a transform reference', async () => {
    const reference = { ...createDefaultTransform({ width: 100, height: 100 }), scale: 1 };
    const sampled = await sampledByUpdate(
      [
        layer('parent'),
        layer('child', {
          bindings: [gainBinding],
          transformParentId: 'parent',
          childTransformReference: reference,
        }),
      ],
      { k: 1.5 },
    );
    expect(sampled).toContain('parent');
  });

  it('re-samples every layer when a bound text path follows another layer', async () => {
    const sampled = await sampledByUpdate(
      [
        layer('route'),
        layer('label', {
          bindings: [gainBinding],
          textPath: { sourceLayerId: 'route', startOffset: 0, alignment: 'start' },
        }),
      ],
      { k: 1.5 },
    );
    expect(sampled).toContain('route');
  });

  it('re-samples a layer whose loop hold reads the changed key', async () => {
    const loop = {
      ...createLayerLoopClip({
        durationFrames: 20,
        activation: { type: 'step', stepKeyframeId: 'start' },
        tracks: {},
      }),
      holdDataKey: 'h',
    };
    const sampled = await sampledByUpdate(
      [layer('other', { bindings: [gainBinding] }), layer('held', { loop })],
      { h: 2 },
    );
    expect(sampled).toContain('held');
  });

  it('refreshes a layer when the host mutates an object and sends the same object again', async () => {
    class Graphic extends GraphicElement {
      static descriptor = descriptor([
        layer('other'),
        layer('label', {
          element: createTextElement({ content: 'x' }),
          bindings: [{ dataKey: 'k', targetProperty: 'content' }],
        }),
      ]);
    }
    const graphic = new Graphic();
    graphic.connectedCallback();
    const shared = { name: 'first' };
    await graphic.load({
      renderType: 'realtime',
      renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
      data: { k: shared },
    });
    await graphic.playAction({ skipAnimation: true });
    shared.name = 'second';
    mock.sampled.length = 0;
    await graphic.updateAction({ data: { k: shared }, skipAnimation: true });
    expect(mock.sampled).toContain('label');
    await graphic.dispose();
  });
});
