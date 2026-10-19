import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompiledGraphicDescriptor, ScheduledAction } from '@ograf-editor/ograf-types';
import {
  createChartElement,
  createDefaultTransform,
  createLayerEffects,
  createShaderPaint,
  sampleChartMarkAnimations,
  type Element,
} from '@ograf-editor/scene-model';

const fixture = vi.hoisted(() => {
  class Host {
    style: Record<string, string> = {};
    dataset: Record<string, string> = {};
    children: Host[] = [];
    shadowRoot: Host | null = null;
    firstElementChild: Host | null = null;
    ownerDocument = {};
    querySelectorAll() {
      return [];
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
  type Animation = {
    from: number;
    to: number;
    update: (frame: number) => void;
    options: { onUpdate?: () => void; onComplete?: () => void };
  };
  const control: { pending: Animation | null } = { pending: null };
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal('HTMLElement', Host);
  vi.stubGlobal('document', { createElement: () => new Host() });
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.push(callback);
    return frames.length;
  });
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  return {
    Host,
    control,
    frames,
    chart: vi.fn(),
    content: vi.fn(),
    advance(progress: number) {
      const pending = control.pending!;
      pending.update(pending.from + (pending.to - pending.from) * progress);
      pending.options.onUpdate?.();
      if (progress === 1) {
        control.pending = null;
        pending.options.onComplete?.();
      }
    },
  };
});

vi.mock('./buildRuntimeTimeline', () => ({
  buildRuntimeTimeline: () => {
    let frame = 0;
    return {
      frame: () => frame,
      durationFrames: () => 120,
      seek: (value: number) => {
        frame = value;
      },
      animateTo: (value: number, options: { onUpdate?: () => void; onComplete?: () => void }) => {
        fixture.control.pending = {
          from: frame,
          to: value,
          update: (value) => {
            frame = value;
          },
          options,
        };
        return { cancel() {} };
      },
      dispose() {},
      pause() {},
      setClockOwner() {},
    };
  },
}));
vi.mock('./documentFonts', () => ({ registerDocumentFonts: async () => {} }));
vi.mock('./maskRendering', () => ({ applyCompiledMasks: () => {} }));
vi.mock('./chartRendering', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./chartRendering')>()),
  renderChartAnimationAtFrame: fixture.chart,
}));
vi.mock('./renderElement', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./renderElement')>()),
  renderElementContent: (host: HTMLElement, element: Element) => {
    host.dataset.ografRenderedElement = JSON.stringify(element);
  },
  renderAnimatedElementAtTime: fixture.content,
  applyAnimatedPaint: () => {},
  disposeElementContent: () => {},
  setLottieDeterministicRendering: () => {},
  waitForElementContentReady: async () => {},
}));
vi.mock('lottie-web/build/player/lottie_light_canvas.js', () => ({ default: {} }));
import { GraphicElement } from './GraphicElement';

function descriptor(): CompiledGraphicDescriptor {
  const key = (frame: number, value: number) => ({
    id: `key-${frame}`,
    frame,
    value,
    easing: 'linear' as const,
  });
  return {
    width: 640,
    height: 360,
    frameRate: 10,
    backgroundColor: 'transparent',
    layers: [
      {
        id: 'chart',
        isVisible: true,
        element: createChartElement({
          fill: createShaderPaint(),
          markAnimations: {
            out: {
              reference: { id: 'test.motion', version: '1.0.0', sha256: 'a'.repeat(64) },
              presetId: 'fade',
              durationFrames: 20,
              delayFrames: 0,
              staggerFrames: 0,
            },
          },
          animation: {
            type: 'grow',
            durationFrames: 10,
            delayFrames: 0,
            staggerFrames: 0,
            easing: 'linear',
            replayOnUpdate: true,
          },
        }),
        chartMarkAnimations: {
          out: {
            startFrame: 100,
            durationFrames: 20,
            staggerFrames: 0,
            staggerSlots: 4,
            tracks: { opacity: [key(0, 1), key(20, 0)] },
          },
        },
        effects: createLayerEffects(),
        keyframes: [
          {
            id: 'start',
            frame: 0,
            easing: 'linear',
            transform: createDefaultTransform({ width: 640, height: 360 }),
          },
        ],
        animationTracks: {},
        bindings: [{ dataKey: 'chartData', targetProperty: 'data' }],
        loop: null,
      },
    ],
    keyframes: [
      { id: 'start', frame: 0, role: 'start' },
      { id: 'step1', frame: 20, role: 'step' },
      { id: 'step2', frame: 100, role: 'step' },
      { id: 'end', frame: 120, role: 'end' },
    ],
    transitions: [
      { fromKeyframeId: 'step2', toKeyframeId: 'end', durationFrames: 20, easing: 'linear' },
    ],
    startKeyframeId: 'start',
    endKeyframeId: 'end',
    stepKeyframeIds: ['step1', 'step2'],
    stepCount: 2,
    customActions: [],
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  fixture.frames.length = 0;
  fixture.control.pending = null;
});

function latestMarkFrame(): number {
  return fixture.chart.mock.calls.at(-1)![3] as number;
}

describe('individual chart marks during direct multi-Step Take Out', () => {
  it.each(['stopAction', 'playAction'] as const)(
    'plays the complete mark Out from an earlier Step through %s and shader ticks',
    async (action) => {
      class Graphic extends GraphicElement {
        static descriptor = descriptor();
      }
      const graphic = new Graphic();
      graphic.connectedCallback();
      expect(
        await graphic.load({
          renderType: 'realtime',
          renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
          data: {},
        }),
      ).toMatchObject({ statusCode: 200 });
      expect(await graphic.playAction({ skipAnimation: true })).toMatchObject({
        statusCode: 200,
        currentStep: 0,
      });
      const out =
        action === 'stopAction' ? graphic.stopAction({}) : graphic.playAction({ goto: 2 });
      await vi.waitFor(() => expect(fixture.control.pending).not.toBeNull());
      fixture.advance(0.5);
      expect(latestMarkFrame()).toBe(110);
      expect(
        sampleChartMarkAnimations(
          Graphic.descriptor.layers[0]!.chartMarkAnimations,
          latestMarkFrame(),
          0,
        ).opacity,
      ).toBe(0.5);
      for (const callback of fixture.frames.splice(0)) callback(1000);
      expect(fixture.content.mock.calls.at(-1)![3]).toMatchObject({ chartMarkFrame: 110 });
      fixture.advance(1);
      expect(await out).toMatchObject({ statusCode: 200 });
      expect(latestMarkFrame()).toBe(120);
      expect(await graphic.dispose()).toMatchObject({ statusCode: 200 });
    },
  );

  it.each(['stopAction', 'playAction'] as const)(
    'reconstructs scheduled %s with backward seeks and an interrupted data replay clock',
    async (action) => {
      class Graphic extends GraphicElement {
        static descriptor = descriptor();
      }
      const graphic = new Graphic();
      graphic.connectedCallback();
      expect(
        await graphic.load({
          renderType: 'non-realtime',
          renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
          data: {},
        }),
      ).toMatchObject({ statusCode: 200 });
      const changed = createChartElement().data;
      changed.datasets[0]!.data[0] = 60;
      const schedule: ScheduledAction[] = [
        { timestamp: 0, action: { type: 'playAction', params: { skipAnimation: true } } },
        {
          timestamp: 500,
          action: { type: action, params: action === 'playAction' ? { goto: 2 } : {} },
        },
        {
          timestamp: 1000,
          action: {
            type: 'updateAction',
            params: { data: { chartData: JSON.stringify(changed) }, skipAnimation: true },
          },
        },
      ];
      expect(await graphic.setActionsSchedule({ schedule })).toMatchObject({ statusCode: 200 });
      const sample = async (timestamp: number) => {
        expect(await graphic.goToTime({ timestamp })).toMatchObject({ statusCode: 200 });
        return {
          frame: latestMarkFrame(),
          pose: sampleChartMarkAnimations(
            Graphic.descriptor.layers[0]!.chartMarkAnimations,
            latestMarkFrame(),
            0,
          ),
        };
      };
      const half = await sample(1500);
      expect(half.frame).toBe(110);
      expect(half.pose.opacity).toBe(0.5);
      expect(fixture.chart.mock.calls.at(-1)![2]).toBe(10);
      expect(fixture.content.mock.calls.at(-1)![3]).toMatchObject({ chartMarkFrame: 110 });
      expect((await sample(750)).frame).toBe(102.5);
      expect(await sample(1500)).toEqual(half);
      expect((await sample(2500)).pose.opacity).toBe(0);
      expect(await graphic.dispose()).toMatchObject({ statusCode: 200 });
    },
  );
});
