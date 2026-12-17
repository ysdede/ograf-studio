import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { CompiledGraphicDescriptor, CompiledLayerVisualRule } from '@ograf-editor/ograf-types';
import {
  createDefaultTransform,
  createLayerEffects,
  createTextElement,
  VISUAL_RULE_MOUSE_X_FIELD_ID,
  type Element,
  type LogicFunctionContext,
  type LogicFunctionResult,
} from '@ograf-editor/scene-model';

const fixture = vi.hoisted(() => {
  class Host extends EventTarget {
    style: Record<string, string> = {};
    dataset: Record<string, string> = {};
    children: Host[] = [];
    shadowRoot: Host | null = null;
    firstElementChild: Host | null = null;
    nodeType = 1;
    tagName = 'DIV';
    isConnected = true;
    ownerDocument!: typeof owner;
    constructor() {
      super();
      this.ownerDocument = owner;
    }
    closest() {
      return null;
    }
    contains(target: Host) {
      return target === this;
    }
    getAttribute() {
      return null;
    }
    hasAttribute() {
      return false;
    }
    querySelector() {
      return null;
    }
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
  }
  const owner = Object.assign(new EventTarget(), {
    hidden: false,
    defaultView: Object.assign(new EventTarget(), {
      performance: globalThis.performance,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      CustomEvent: class extends Event {
        detail: unknown;
        constructor(name: string, init: CustomEventInit) {
          super(name, init);
          this.detail = init.detail;
        }
      },
    }),
    createElement: () => new Host(),
  });
  vi.stubGlobal('HTMLElement', Host);
  vi.stubGlobal('document', owner);
  vi.stubGlobal(
    'requestAnimationFrame',
    vi.fn(() => 1),
  );
  vi.stubGlobal('cancelAnimationFrame', vi.fn());
  return {
    Host,
    handler: (_ctx: LogicFunctionContext): LogicFunctionResult => ({}),
    invoke: vi.fn<(ctx: LogicFunctionContext) => Promise<LogicFunctionResult>>(),
    dispose: vi.fn(),
  };
});
vi.mock('./logicFunctionSandbox', () => ({
  isolationBlockedByPolicy: () => false,
  createLogicFunctionSandbox: () => ({
    ready: Promise.resolve(),
    invoke: fixture.invoke,
    dispose: fixture.dispose,
  }),
}));
vi.mock('./buildRuntimeTimeline', () => ({
  buildRuntimeTimeline: () => {
    let frame = 0;
    return {
      frame: () => frame,
      durationFrames: () => 20,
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
vi.mock('./maskRendering', () => ({ applyCompiledMasks: () => {} }));
vi.mock('./renderElement', async (importOriginal) => ({
  ...(await importOriginal<typeof import('./renderElement')>()),
  renderElementContent: (host: HTMLElement, element: Element) => {
    host.dataset.ografRenderedElement = JSON.stringify(element);
  },
  renderAnimatedElementAtTime: () => {},
  applyAnimatedPaint: () => {},
  disposeElementContent: () => {},
  setLottieDeterministicRendering: () => {},
  waitForElementContentReady: async () => {},
}));
vi.mock('lottie-web/build/player/lottie_light_canvas.js', () => ({ default: {} }));
import { GraphicElement } from './GraphicElement';
import { MediaCueRuntime } from './mediaCueRuntime';

function descriptor(): CompiledGraphicDescriptor {
  return {
    width: 640,
    height: 360,
    frameRate: 10,
    backgroundColor: 'transparent',
    layers: [
      {
        id: 'label',
        isVisible: true,
        element: createTextElement({ content: 'authored' }),
        effects: createLayerEffects(),
        keyframes: [
          { id: 'start', frame: 0, easing: 'linear', transform: createDefaultTransform() },
        ],
        animationTracks: {},
        bindings: [{ dataKey: 'label', targetProperty: 'content' }],
      },
    ],
    keyframes: [
      { id: 'start', frame: 0, role: 'start' },
      { id: 'on', frame: 10, role: 'step' },
      { id: 'end', frame: 20, role: 'end' },
    ],
    transitions: [],
    startKeyframeId: 'start',
    endKeyframeId: 'end',
    stepKeyframeIds: ['on'],
    stepCount: 1,
    dataDefaults: { label: 'default', settings: { amount: 1 } },
    customActions: ['go', 'notice'].map((id) => ({ id, name: id, durationFrames: 0 })),
    functions: [
      {
        type: 'javascript',
        version: 1,
        id: 'logic',
        name: 'Logic',
        enabled: true,
        source: '(ctx) => ({})',
        inputs: { value: 'label', settings: 'settings' },
        outputs: { value: 'label' },
        actions: ['go', 'notice'],
        emits: { next: 'notice' },
        initialState: null,
      },
    ],
  };
}
const flush = async () => {
  for (let n = 0; n < 80; n++) await Promise.resolve();
};
async function graphic(compiled = descriptor()) {
  class Graphic extends GraphicElement {
    static descriptor = compiled;
  }
  const graphic = new Graphic();
  graphic.connectedCallback();
  const result = await graphic.load({
    renderType: 'realtime',
    renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
    data: {},
  });
  expect(result).toMatchObject({ statusCode: 200 });
  return graphic;
}
function label(graphic: GraphicElement) {
  const root = graphic.shadowRoot as unknown as InstanceType<typeof fixture.Host>;
  const host = root.children.find((child) => child.style.position === 'absolute')!;
  return (JSON.parse(host.dataset.ografRenderedElement!) as { content: string }).content;
}
beforeEach(() => {
  vi.clearAllMocks();
  fixture.handler = () => ({});
  fixture.invoke.mockImplementation(async (ctx) => fixture.handler(ctx));
});

const PIN_HUB = Symbol.for('ograf.runtime.nodosPins');
/** Runs `body` on a page whose ElectroNode lets the test send pin values and count subscribers. */
async function onElectroNode(
  body: (page: {
    send: (values: unknown) => void;
    onData: ReturnType<typeof vi.fn>;
    subscribers: () => number;
  }) => Promise<void>,
) {
  let send: (values: unknown) => void = () => {};
  const view = document.defaultView as unknown as Record<PropertyKey, unknown>;
  const onData = vi.fn((listener: typeof send) => (send = listener));
  view.nodos = { onData };
  try {
    await body({
      send: (values) => send(values),
      onData,
      subscribers: () =>
        (view[PIN_HUB] as { subscribers: Set<unknown> } | undefined)?.subscribers.size ?? 0,
    });
  } finally {
    delete view.nodos;
    delete view[PIN_HUB];
  }
}
const loadParams = {
  renderType: 'realtime',
  renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
  data: {},
} as const;

describe('GraphicElement Nodos pins', () => {
  it('takes data pins from the hosting ElectroNode, and the last writer of a field wins', async () => {
    await onElectroNode(async ({ send }) => {
      const instance = await graphic();
      send({ label: 'from pin', URL: 'http://hub/renderer/' });
      await flush();
      expect(label(instance)).toBe('from pin');
      // An operator edit through the host lands, even after a pin set the field.
      expect(
        await instance.updateAction({ data: { label: 'from host' }, skipAnimation: true }),
      ).toMatchObject({ statusCode: 200 });
      expect(label(instance)).toBe('from host');
      send({ label: 'next' });
      send({ label: 'latest' });
      await flush();
      expect(label(instance)).toBe('latest');
      await instance.dispose();
      send({ label: 'after dispose' });
      await flush();
      expect(label(instance)).toBe('latest');
    });
  });

  it('leaves pin binding to a host that binds them itself', async () => {
    await onElectroNode(async ({ onData, subscribers }) => {
      class Exported extends GraphicElement {
        static descriptor = descriptor();
      }
      const instance = new Exported();
      Object.defineProperty(instance, 'localName', { value: 'ograf-offline-x1y2' });
      instance.connectedCallback();
      await instance.load(loadParams);
      expect(onData).not.toHaveBeenCalled();
      expect(subscribers()).toBe(0);
      await instance.dispose();
    });
  });

  it('holds one subscription across overlapping loads', async () => {
    await onElectroNode(async ({ subscribers }) => {
      const instance = await graphic();
      expect(subscribers()).toBe(1);
      await Promise.all([instance.load(loadParams), instance.load(loadParams)]);
      expect(subscribers()).toBe(1);
      await instance.dispose();
      expect(subscribers()).toBe(0);
    });
  });

  it('does not subscribe when dispose runs before the load resolves', async () => {
    await onElectroNode(async ({ subscribers }) => {
      class Late extends GraphicElement {
        static descriptor = descriptor();
      }
      const instance = new Late();
      instance.connectedCallback();
      const loading = instance.load(loadParams);
      const disposing = instance.dispose();
      await Promise.all([loading, disposing]);
      expect(subscribers()).toBe(0);
    });
  });

  it('drops its subscription when the element is removed from the page', async () => {
    await onElectroNode(async ({ subscribers }) => {
      const instance = await graphic();
      expect(subscribers()).toBe(1);
      (instance as unknown as { isConnected: boolean }).isConnected = false;
      instance.disconnectedCallback();
      await flush();
      expect(subscribers()).toBe(0);
    });
  });
});

describe('GraphicElement Nodos pin arrivals', () => {
  it('keeps arrival times out of what bindings read', async () => {
    const compiled = descriptor();
    compiled.dataDefaults = { ...compiled.dataDefaults, settings: { amount: 1 } };
    const bound = (id: string, path: string[]) => ({
      ...compiled.layers[0]!,
      id,
      bindings: [{ dataKey: 'settings', sourcePath: path, targetProperty: 'content' }],
    });
    compiled.layers.push(bound('amount', ['amount']), bound('stamp', ['__nodos', 'at']));
    await onElectroNode(async ({ send }) => {
      const instance = await graphic(compiled);
      send({ settings: { amount: 7 } });
      await flush();
      const root = instance.shadowRoot as unknown as InstanceType<typeof fixture.Host>;
      const content = root.children
        .filter((child) => child.style.position === 'absolute')
        .map(
          (host) => (JSON.parse(host.dataset.ografRenderedElement!) as { content: string }).content,
        );
      // The bound field shows the pin's value; a binding to the old stamp path finds nothing.
      expect(content[1]).toBe('7');
      expect(content.join('|')).not.toMatch(/\d{10,}/);
      await instance.dispose();
    });
  });

  it('gives Functions arrival times beside the data, not inside it', async () => {
    const compiled = descriptor();
    compiled.dataDefaults = { ...compiled.dataDefaults, settings: { amount: 1 } };
    await onElectroNode(async ({ send }) => {
      const instance = await graphic(compiled);
      fixture.invoke.mockClear();
      send({ settings: { amount: 2 } });
      send({ settings: { amount: 3 } });
      send({ settings: { amount: 4 } });
      await flush();
      const seen = fixture.invoke.mock.calls
        .map(([ctx]) => ctx)
        .filter((ctx) => ctx.event.type === 'data');
      for (const ctx of seen) expect(ctx.data.settings).not.toHaveProperty('__nodos');
      const last = seen.at(-1)!;
      expect(last.data.settings).toEqual({ amount: 4 });
      const arrivals = (
        last as unknown as {
          nodosArrivals: Record<
            string,
            { at: number; prior: { at: number; value: { amount: number } }[] }
          >;
        }
      ).nodosArrivals;
      expect(arrivals.settings!.at).toBeGreaterThan(1e12);
      const all = seen.flatMap((ctx) => {
        const a = (ctx as unknown as { nodosArrivals: typeof arrivals }).nodosArrivals.settings!;
        return [
          ...a.prior.map((p) => p.value.amount),
          (ctx.data.settings as { amount: number }).amount,
        ];
      });
      expect(all).toEqual([2, 3, 4]);
      await instance.dispose();
    });
  });
});

describe('GraphicElement Nodos arrivals from a host page', () => {
  type Seen = Record<string, { at: number; prior: { at: number; value: { amount: number } }[] }>;
  const dataEvents = () =>
    fixture.invoke.mock.calls
      .map(
        ([ctx]) =>
          ctx as unknown as {
            event: { type: string };
            data: Record<string, unknown>;
            nodosArrivals?: Seen;
          },
      )
      .filter((ctx) => ctx.event.type === 'data');

  it('gives Functions the arrival times a host page reports, beside clean data', async () => {
    const compiled = descriptor();
    compiled.dataDefaults = { ...compiled.dataDefaults, settings: { amount: 1 } };
    const instance = await graphic(compiled);
    fixture.invoke.mockClear();
    const result = await instance.updateActionWithArrivals(
      { data: { settings: { amount: 3 } } },
      {
        settings: {
          at: 1.7e12 + 30,
          prior: [
            { at: 1.7e12 + 10, value: { amount: 1.5 } },
            { at: 1.7e12 + 20, value: { amount: 2 } },
          ],
        },
      },
    );
    expect(result).toMatchObject({ statusCode: 200 });
    const last = dataEvents().at(-1)!;
    expect(last.data.settings).toEqual({ amount: 3 });
    expect(last.nodosArrivals!.settings!.at).toBe(1.7e12 + 30);
    expect(last.nodosArrivals!.settings!.prior.map((p) => p.value.amount)).toEqual([1.5, 2]);
    await instance.dispose();
  });

  it('drops the arrival of a value the next update brings without one, and ignores non-object values', async () => {
    const compiled = descriptor();
    compiled.dataDefaults = { ...compiled.dataDefaults, settings: { amount: 1 } };
    const instance = await graphic(compiled);
    await instance.updateActionWithArrivals(
      { data: { settings: { amount: 2 } } },
      { settings: { at: 1.7e12, prior: [] } },
    );
    fixture.invoke.mockClear();
    await instance.updateActionWithArrivals(
      { data: { settings: { amount: 4 }, label: 'text' } },
      { label: { at: 1.7e12 + 5, prior: [] } as never },
    );
    expect(dataEvents().at(-1)!.nodosArrivals?.settings).toBeUndefined();
    expect(dataEvents().at(-1)!.nodosArrivals?.label).toBeUndefined();
    await instance.dispose();
  });

  it('restores the arrivals when the update is refused', async () => {
    const compiled = descriptor();
    compiled.functions![0]!.validate = true;
    compiled.dataDefaults = { ...compiled.dataDefaults, settings: { amount: 1 } };
    const instance = await graphic(compiled);
    await instance.updateActionWithArrivals(
      { data: { settings: { amount: 2 } } },
      { settings: { at: 1.7e12, prior: [] } },
    );
    fixture.handler = (ctx) =>
      ctx.event.type === 'validate' && (ctx.data.settings as { amount: number }).amount === 9
        ? { reject: 'no' }
        : {};
    const refused = await instance.updateActionWithArrivals(
      { data: { settings: { amount: 9 } } },
      { settings: { at: 1.7e12 + 99, prior: [] } },
    );
    expect(refused?.statusCode).toBeGreaterThanOrEqual(400);
    fixture.handler = () => ({});
    fixture.invoke.mockClear();
    await instance.updateActionWithArrivals({ data: { label: 'next' } }, {});
    expect(dataEvents().at(-1)!.nodosArrivals?.settings?.at).toBe(1.7e12);
    await instance.dispose();
  });
});

describe('GraphicElement function integration', () => {
  it('replays normalized pointer edges and keyboard rules once without relaying them again', async () => {
    const compiled = descriptor();
    const rule = (
      trigger: CompiledLayerVisualRule['trigger'],
      value: string,
    ): CompiledLayerVisualRule => ({
      id: value,
      name: value,
      enabled: true,
      ...(trigger ? { trigger } : {}),
      dataKey: '',
      sourcePath: [],
      operator: 'equals',
      actions: [{ type: 'set-data', fieldId: 'label', dataKey: 'label', mode: 'set', value }],
    });
    compiled.layers[0]!.visualRules = [
      rule('pointer-down', 'pressed'),
      rule('pointer-up', 'released'),
      {
        ...rule('click', 'clicked on right'),
        conditions: [
          {
            dataKey: VISUAL_RULE_MOUSE_X_FIELD_ID,
            sourcePath: [],
            operator: 'greater-than',
            value: 320,
          },
        ],
      },
      rule('double-click', 'double clicked'),
      { ...rule('key-down', 'shortcut'), keyboard: { key: 'A', ctrl: true } },
    ];
    const graphicInstance = await graphic(compiled);
    await graphicInstance.playAction({ skipAnimation: true });
    const send = vi.fn();
    graphicInstance.setSharedInputHandler(send);
    const target = { layerId: 'label' };
    expect(graphicInstance.applySharedInput({ type: 'pointer-up', target })).toBe(false);
    expect(graphicInstance.applySharedInput({ type: 'pointer-down', target })).toBe(true);
    expect(label(graphicInstance)).toBe('pressed');
    graphicInstance.applySharedInput({ type: 'pointer-cancel', target });
    expect(graphicInstance.applySharedInput({ type: 'pointer-up', target })).toBe(false);
    graphicInstance.applySharedInput({ type: 'pointer-down', target });
    expect(graphicInstance.applySharedInput({ type: 'pointer-up', target })).toBe(true);
    expect(label(graphicInstance)).toBe('released');
    graphicInstance.applySharedInput({ type: 'click', target, position: { x: 0.25, y: 0.5 } });
    expect(label(graphicInstance)).toBe('released');
    graphicInstance.applySharedInput({ type: 'click', target, position: { x: 0.75, y: 0.5 } });
    expect(label(graphicInstance)).toBe('clicked on right');
    graphicInstance.applySharedInput({ type: 'double-click', target });
    expect(label(graphicInstance)).toBe('double clicked');
    expect(graphicInstance.applySharedInput({ type: 'key-down', key: 'A', ctrlKey: true })).toBe(
      true,
    );
    expect(label(graphicInstance)).toBe('shortcut');
    expect(send).not.toHaveBeenCalled();
    await graphicInstance.dispose();
  });

  it('keeps delayed Taken out Rules when a later asynchronous function Out result commits data', async () => {
    vi.useFakeTimers();
    const compiled = descriptor();
    compiled.layers[0]!.visualRules = [
      {
        id: 'delayed-out',
        name: 'Delayed Out',
        enabled: true,
        trigger: 'stop',
        dataKey: '',
        sourcePath: [],
        operator: 'equals',
        delayFrames: 2,
        actions: [{ type: 'custom-action', actionId: 'notice' }],
      },
    ];
    let finishOut!: (value: LogicFunctionResult) => void;
    const result = new Promise<LogicFunctionResult>((resolve) => {
      finishOut = resolve;
    });
    fixture.invoke.mockImplementation(async (ctx) => (ctx.event.type === 'out' ? result : {}));
    const trigger = vi.spyOn(MediaCueRuntime.prototype, 'triggerCustomAction');
    let instance: GraphicElement | undefined;
    try {
      instance = await graphic(compiled);
      await instance.playAction({ skipAnimation: true });
      await instance.stopAction({ skipAnimation: true });
      await flush();
      expect(fixture.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'out')).toBe(true);
      await vi.advanceTimersByTimeAsync(50);
      finishOut({ state: { paused: true }, data: { value: 'paused' }, wakeAt: null });
      await flush();
      expect(label(instance)).toBe('paused');
      await vi.advanceTimersByTimeAsync(149);
      expect(trigger).not.toHaveBeenCalled();
      await vi.advanceTimersByTimeAsync(1);
      await flush();
      expect(trigger).toHaveBeenCalledExactlyOnceWith('notice', {});
    } finally {
      if (instance) await instance.dispose();
      trigger.mockRestore();
      vi.useRealTimers();
    }
  });

  it('initializes bound output without running data-triggered action or media effects', async () => {
    const compiled = descriptor();
    compiled.layers[0]!.visualRules = [
      {
        id: 'ready-effect',
        name: 'Ready effect',
        enabled: true,
        trigger: 'data',
        dataKey: 'label',
        sourcePath: [],
        operator: 'equals',
        value: 'ready',
        actions: [{ type: 'custom-action', actionId: 'notice' }],
      },
    ];
    fixture.handler = (ctx) => (ctx.event.type === 'load' ? { data: { value: 'ready' } } : {});
    const trigger = vi.spyOn(MediaCueRuntime.prototype, 'triggerCustomAction');
    try {
      const instance = await graphic(compiled);
      await flush();
      expect(label(instance)).toBe('ready');
      expect(trigger).not.toHaveBeenCalled();
      expect(fixture.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'custom-action')).toBe(
        false,
      );
      await instance.dispose();
    } finally {
      trigger.mockRestore();
    }
  });

  it('renders load and action outputs, listens only on air, and does not merge emitted payload into fields', async () => {
    fixture.handler = (ctx) => {
      if (ctx.event.type === 'load') return { state: { ready: true }, data: { value: 'ready' } };
      if (ctx.event.type === 'custom-action' && ctx.event.actionId === 'go')
        return {
          data: { value: 'started' },
          actions: [{ name: 'next', payload: { label: 'must not merge' } }],
        };
      return {};
    };
    const instance = await graphic();
    expect(label(instance)).toBe('ready');
    await instance.customAction({ id: 'go', payload: {}, skipAnimation: true });
    expect(label(instance)).toBe('ready');
    await instance.playAction({ skipAnimation: true });
    await instance.customAction({ id: 'go', payload: {}, skipAnimation: true });
    expect(label(instance)).toBe('started');
    const notice = fixture.invoke.mock.calls
      .map(([ctx]) => ctx)
      .find((ctx) => ctx.event.actionId === 'notice');
    expect(notice).toMatchObject({
      data: { value: 'started' },
      event: { payload: { label: 'must not merge' } },
    });
    await instance.stopAction({ skipAnimation: true });
    await flush();
    expect(fixture.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'out')).toBe(true);
    const count = fixture.invoke.mock.calls.filter(
      ([ctx]) => ctx.event.type === 'custom-action',
    ).length;
    await instance.customAction({ id: 'go', payload: {}, skipAnimation: true });
    expect(
      fixture.invoke.mock.calls.filter(([ctx]) => ctx.event.type === 'custom-action'),
    ).toHaveLength(count);
    await instance.dispose();
    expect(fixture.dispose).toHaveBeenCalledTimes(1);
  });

  it('preserves function state for ordinary data updates and resets it only on load', async () => {
    fixture.handler = (ctx) => (ctx.event.type === 'load' ? { state: { count: 1 } } : {});
    const instance = await graphic();
    await instance.updateAction({ data: { settings: { amount: 7 } }, skipAnimation: true });
    await flush();
    expect(fixture.invoke.mock.calls.find(([ctx]) => ctx.event.type === 'data')?.[0]).toMatchObject(
      {
        state: { count: 1 },
        data: { settings: { amount: 7 } },
        event: { changed: { settings: { amount: 7 } } },
      },
    );
    expect(
      await instance.load({
        renderType: 'realtime',
        renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
        data: {},
      }),
    ).toMatchObject({ statusCode: 200 });
    const loads = fixture.invoke.mock.calls.filter(([ctx]) => ctx.event.type === 'load');
    expect(loads).toHaveLength(2);
    expect(loads[1]![0].state).toBeNull();
    expect(fixture.dispose).toHaveBeenCalledTimes(1);
    await instance.dispose();
    expect(fixture.dispose).toHaveBeenCalledTimes(2);
  });
});

describe('GraphicElement data rejection', () => {
  const refuseBad = async (ctx: LogicFunctionContext): Promise<LogicFunctionResult> =>
    ctx.event.type === 'validate' && ctx.data.value === 'bad'
      ? { reject: 'label does not fit' }
      : {};
  const validating = (interruption: 'queue' | 'replace' = 'queue') => {
    const compiled = descriptor();
    compiled.functions![0]!.validate = true;
    compiled.updateInterruption = interruption;
    return compiled;
  };
  const make = (compiled: CompiledGraphicDescriptor) => {
    class Graphic extends GraphicElement {
      static descriptor = compiled;
    }
    const instance = new Graphic();
    instance.connectedCallback();
    return instance;
  };
  const load = (instance: GraphicElement, data: Record<string, unknown>) =>
    instance.load({
      renderType: 'realtime',
      renderCharacteristics: { resolution: { width: 640, height: 360 }, frameRate: 10 },
      data,
    });

  for (const mode of ['queue', 'replace'] as const)
    it(`answers 422 and keeps the previous frame when an update is rejected (${mode})`, async () => {
      fixture.invoke.mockImplementation(refuseBad);
      const instance = make(validating(mode));
      expect(await load(instance, { label: 'first' })).toEqual({ statusCode: 200 });
      expect(await instance.updateAction({ data: { label: 'bad' }, skipAnimation: true })).toEqual({
        statusCode: 422,
        statusMessage: 'label does not fit',
      });
      expect(label(instance)).toBe('first');
      // The refused data never became current: a partial update validates against the old values.
      expect(await instance.updateAction({ data: { settings: { amount: 2 } } })).toEqual({
        statusCode: 200,
      });
      expect(label(instance)).toBe('first');
      expect(await instance.updateAction({ data: { label: 'second' } })).toEqual({
        statusCode: 200,
      });
      expect(label(instance)).toBe('second');
      await instance.dispose();
    });

  it('answers 422 to a rejected load, stays blank and off air, and recovers on a valid update', async () => {
    fixture.invoke.mockImplementation(refuseBad);
    const instance = make(validating());
    const result = await load(instance, { label: 'bad' });
    expect(result).toEqual({ statusCode: 422, statusMessage: 'label does not fit' });
    expect(await instance.playAction({ skipAnimation: true })).toEqual({
      statusCode: 422,
      statusMessage: 'label does not fit',
    });
    // Still rejected while the bad value remains part of the data.
    expect(await instance.updateAction({ data: { settings: { amount: 3 } } })).toMatchObject({
      statusCode: 422,
    });
    expect(await instance.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 422 });
    expect(await instance.stopAction({ skipAnimation: true })).toEqual({ statusCode: 200 });
    expect(await instance.updateAction({ data: { label: 'fits' }, skipAnimation: true })).toEqual({
      statusCode: 200,
    });
    expect(label(instance)).toBe('fits');
    expect(await instance.playAction({ skipAnimation: true })).toEqual({
      statusCode: 200,
      currentStep: 0,
    });
    await instance.dispose();
  });

  it('marks the host while the load is rejected and clears it when an update validates', async () => {
    fixture.invoke.mockImplementation(refuseBad);
    const instance = make(validating());
    const attributes = new Set<string>();
    Object.assign(instance, {
      toggleAttribute: (name: string, force?: boolean) =>
        force ? attributes.add(name) : attributes.delete(name),
    });
    await load(instance, { label: 'bad' });
    expect(attributes.has('data-ograf-data-rejected')).toBe(true);
    await instance.updateAction({ data: { label: 'fits' }, skipAnimation: true });
    expect(attributes.has('data-ograf-data-rejected')).toBe(false);
    await instance.dispose();
  });

  it('recovers a rejected load when the validating Function later fails', async () => {
    // The Function refuses the loaded data, then breaks when its page is re-adopted, and no longer validates.
    fixture.invoke.mockImplementation(async (ctx) => {
      if (ctx.event.type === 'blur') throw new Error('the Function broke');
      return refuseBad(ctx);
    });
    const instance = make(validating());
    const attributes = new Set<string>();
    Object.assign(instance, {
      toggleAttribute: (name: string, force?: boolean) =>
        force ? attributes.add(name) : attributes.delete(name),
    });
    const onError = vi.fn();
    instance.addEventListener('ograf-function-error', onError);
    expect(await load(instance, { label: 'bad' })).toMatchObject({ statusCode: 422 });
    document.defaultView!.dispatchEvent(new Event('pagehide'));
    instance.connectedCallback();
    await flush();
    expect(onError).toHaveBeenCalled();
    // Nothing validates now, so an update is accepted: the graphic must show it and be able to go to air.
    expect(await instance.updateAction({ data: { label: 'fits' }, skipAnimation: true })).toEqual({
      statusCode: 200,
    });
    expect(attributes.has('data-ograf-data-rejected')).toBe(false);
    expect(label(instance)).toBe('fits');
    expect(await instance.playAction({ skipAnimation: true })).toEqual({
      statusCode: 200,
      currentStep: 0,
    });
    await instance.dispose();
  });

  it('keeps the previous frame when a Nodos pin delivers rejected data', async () => {
    fixture.invoke.mockImplementation(refuseBad);
    let send: (values: unknown) => void = () => {};
    const view = document.defaultView as unknown as Record<PropertyKey, unknown>;
    view.nodos = { onData: (listener: typeof send) => (send = listener) };
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    try {
      const instance = make(validating());
      await load(instance, { label: 'first' });
      send({ label: 'bad' });
      await flush();
      expect(label(instance)).toBe('first');
      expect(error).toHaveBeenCalledWith('Nodos pin update failed:', 'label does not fit');
      send({ label: 'next' });
      await flush();
      expect(label(instance)).toBe('next');
      await instance.dispose();
    } finally {
      error.mockRestore();
      delete view.nodos;
      delete view[Symbol.for('ograf.runtime.nodosPins')];
    }
  });

  it('connects Nodos pins after a rejected load so the next pin value can recover it', async () => {
    fixture.invoke.mockImplementation(refuseBad);
    let send: (values: unknown) => void = () => {};
    const view = document.defaultView as unknown as Record<PropertyKey, unknown>;
    view.nodos = { onData: (listener: typeof send) => (send = listener) };
    try {
      const instance = make(validating());
      expect(await load(instance, { label: 'bad' })).toMatchObject({ statusCode: 422 });
      send({ label: 'fits' });
      await flush();
      expect(label(instance)).toBe('fits');
      expect(await instance.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
      await instance.dispose();
    } finally {
      delete view.nodos;
      delete view[Symbol.for('ograf.runtime.nodosPins')];
    }
  });

  it('leaves Functions that did not declare validate untouched', async () => {
    fixture.invoke.mockImplementation(async (ctx) => ({
      reject: 'always',
      ...(await refuseBad(ctx)),
    }));
    const instance = make(descriptor());
    expect(await load(instance, { label: 'bad' })).toEqual({ statusCode: 200 });
    expect(label(instance)).toBe('bad');
    expect(await instance.updateAction({ data: { label: 'other' }, skipAnimation: true })).toEqual({
      statusCode: 200,
    });
    expect(fixture.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'validate')).toBe(false);
    expect(await instance.playAction({ skipAnimation: true })).toMatchObject({ statusCode: 200 });
    await instance.dispose();
  });
});
