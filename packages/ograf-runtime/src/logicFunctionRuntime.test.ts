import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import type { CompiledLogicFunctionDefinition } from '@ograf-editor/ograf-types';
import type {
  LogicFunctionContext,
  LogicFunctionResult,
  LogicJsonValue,
} from '@ograf-editor/scene-model';
import {
  createLogicFunctionRuntime,
  type LogicFunctionRuntimeOptions,
  type LogicFunctionSandboxHandle,
} from './logicFunctionRuntime';

class FakeDocument extends EventTarget {
  hidden = false;
  defaultView = new EventTarget();
}
class Host extends EventTarget {
  nodeType = 1;
  tagName = 'DIV';
  isContentEditable = false;
  ownerDocument = new FakeDocument();
  keyboardScope: Host | null = null;
  children: Host[] = [];
  closest() {
    return this.keyboardScope;
  }
  contains(node: Host): boolean {
    return node === this || this.children.some((child) => child.contains(node));
  }
  getAttribute() {
    return null;
  }
}
const flush = async () => {
  for (let index = 0; index < 40; index++) await Promise.resolve();
};
function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (cause: Error) => void;
  const promise = new Promise<T>((yes, no) => {
    resolve = yes;
    reject = no;
  });
  return { promise, resolve, reject };
}
function definition(
  patch: Partial<CompiledLogicFunctionDefinition> = {},
): CompiledLogicFunctionDefinition {
  return {
    type: 'javascript',
    version: 1,
    id: 'main',
    name: 'Main',
    enabled: true,
    source: '(ctx) => ({})',
    inputs: { settings: 'config' },
    outputs: { result: 'output' },
    actions: ['go'],
    emits: { notify: 'ui.notice' },
    media: { music: 'music-cue', effect: 'effect-cue' },
    initialState: { count: 0 },
    ...patch,
  };
}
type Handler = (
  ctx: LogicFunctionContext,
  index: number,
) => LogicFunctionResult | Promise<LogicFunctionResult>;
const runtimes: ReturnType<typeof createLogicFunctionRuntime>[] = [];
function fixture(definitions = [definition()]) {
  let data: Record<string, unknown> = {
    config: { value: 1 },
    secret: 'not an input',
    output: 'initial',
  };
  const host = new Host(),
    scope = new Host();
  host.keyboardScope = scope;
  scope.children.push(host);
  let handler: Handler = () => ({});
  const sandboxes: Array<
    LogicFunctionSandboxHandle & {
      invoke: ReturnType<typeof vi.fn>;
      dispose: ReturnType<typeof vi.fn>;
    }
  > = [];
  const creation: Array<{ owner: Document; name: string }> = [];
  const media = {
    play: vi.fn(async () => true),
    restart: vi.fn(async () => true),
    pause: vi.fn(() => true),
    resume: vi.fn(() => true),
    stop: vi.fn(() => true),
    setAudio: vi.fn(() => true),
  };
  const invokeAction = vi.fn<
    (id: string, payload?: LogicJsonValue, depth?: number) => Promise<unknown>
  >(async () => undefined);
  const errors = vi.fn();
  let reflectOutputs = false;
  let registry!: ReturnType<typeof createLogicFunctionRuntime>;
  const commit = vi.fn<LogicFunctionRuntimeOptions['commitData']>((patch) => {
    const previous = data;
    data = { ...data, ...patch };
    if (reflectOutputs) registry.dataChanged(previous, data);
  });
  const create = () => {
    registry = createLogicFunctionRuntime({
      host: host as unknown as HTMLElement,
      definitions,
      readData: () => data,
      commitData: commit,
      invokeAction,
      media: () => media,
      onError: errors,
      clock: {
        now: () => Date.now(),
        setTimeout: (fn, ms) => setTimeout(fn, ms),
        clearTimeout: (timer) => clearTimeout(timer as ReturnType<typeof setTimeout>),
      },
      sandboxFactory: (owner, options) => {
        const index = sandboxes.length;
        let busy = false;
        const sandbox = {
          ready: Promise.resolve(),
          invoke: vi.fn(async (ctx: LogicFunctionContext) => {
            if (busy) throw new Error('Sandbox is already executing.');
            busy = true;
            try {
              return await handler(ctx, index);
            } finally {
              busy = false;
            }
          }),
          dispose: vi.fn(),
        };
        sandboxes.push(sandbox);
        creation.push({ owner, name: options.name });
        return sandbox;
      },
    });
    runtimes.push(registry);
    return registry;
  };
  return {
    host,
    scope,
    sandboxes,
    creation,
    media,
    invokeAction,
    errors,
    commit,
    create,
    setHandler: (next: Handler) => {
      handler = next;
    },
    data: () => data,
    setData: (patch: Record<string, unknown>) => {
      const previous = data;
      data = { ...data, ...patch };
      registry.dataChanged(previous, data);
    },
    reflectOutputs: () => {
      reflectOutputs = true;
    },
  };
}
function fire(target: EventTarget, type: string, properties: Record<string, unknown> = {}) {
  const event = new Event(type);
  for (const [key, value] of Object.entries(properties))
    Object.defineProperty(event, key, { value });
  target.dispatchEvent(event);
}
beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(1000);
});
afterEach(() => {
  for (const runtime of runtimes.splice(0)) runtime.dispose();
  vi.clearAllTimers();
  vi.useRealTimers();
});

describe('generic function runtime state and capability boundaries', () => {
  it('initializes only declared inputs/outputs, with private cloned state and no load effects or off-air ticks', async () => {
    const f = fixture();
    f.setHandler((ctx) => ({
      state: { count: 1 },
      data: { result: ctx.event.type },
      actions: [{ name: 'notify', payload: { secret: 'only a payload' } }],
      media: [{ name: 'music', command: 'play' }],
      wakeAt: 0,
    }));
    const runtime = f.create();
    await runtime.ready;
    expect(f.sandboxes[0]!.invoke.mock.calls[0]![0]).toEqual({
      state: { count: 0 },
      data: { settings: { value: 1 } },
      event: { type: 'load' },
      nowMs: 0,
    });
    expect(f.commit).toHaveBeenCalledExactlyOnceWith({ output: 'load' }, 0, {
      event: { type: 'load' },
      onAir: false,
    });
    expect(f.data().secret).toBe('not an input');
    expect(f.media.play).not.toHaveBeenCalled();
    expect(f.invokeAction).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(500);
    expect(f.sandboxes[0]!.invoke).toHaveBeenCalledTimes(1);
    expect(await runtime.customAction('go')).toBe(false);
    await runtime.setOnAir(true);
    expect(f.sandboxes[0]!.invoke.mock.calls[1]![0].state).toEqual({ count: 1 });
    expect(f.media.play).toHaveBeenCalledWith('music-cue');
    expect(f.invokeAction).toHaveBeenCalledWith('ui.notice', { secret: 'only a payload' }, 1);
  });

  it('keeps state when omitted, skips unchanged output patches, and coalesces input changes to latest aliases', async () => {
    const f = fixture();
    f.setHandler((ctx) =>
      ctx.event.type === 'load'
        ? { state: { count: 7 }, data: { result: 'same' } }
        : { data: { result: 'same' } },
    );
    const runtime = f.create();
    await runtime.ready;
    await runtime.setOnAir(true);
    await runtime.customAction('go');
    expect(f.commit).toHaveBeenCalledTimes(1);
    f.setData({ config: { value: 2 } });
    f.setData({ config: { value: 3 }, secret: 'unchanged capability' });
    await flush();
    const dataCalls = f.sandboxes[0]!.invoke.mock.calls.map(
      ([ctx]) => ctx as LogicFunctionContext,
    ).filter((ctx) => ctx.event.type === 'data');
    expect(dataCalls).toHaveLength(1);
    expect(dataCalls[0]).toMatchObject({
      state: { count: 7 },
      data: { settings: { value: 3 } },
      event: { changed: { settings: { value: 3 } } },
    });
    const count = f.sandboxes[0]!.invoke.mock.calls.length;
    f.setData({ secret: 'private again' });
    await flush();
    expect(f.sandboxes[0]!.invoke).toHaveBeenCalledTimes(count);
  });

  it.each(['output', 'action', 'media', 'state', 'wake'] as const)(
    'validates the whole %s result before any data or effect commits',
    async (kind) => {
      const f = fixture();
      const runtime = f.create();
      await runtime.ready;
      await runtime.setOnAir(true);
      f.commit.mockClear();
      f.media.play.mockClear();
      const invalid: LogicFunctionResult = {
        state: { count: 99 },
        data: { result: 'must not commit' },
        media: [{ name: 'music', command: 'play' }],
      };
      if (kind === 'output') invalid.data = { unapproved: 'no' };
      if (kind === 'action') invalid.actions = [{ name: 'unapproved' }];
      if (kind === 'media') invalid.media = [{ name: 'unapproved', command: 'play' }];
      if (kind === 'state') invalid.state = 'x'.repeat(257 * 1024);
      if (kind === 'wake') invalid.wakeAt = Infinity;
      f.setHandler(() => invalid);
      await expect(runtime.customAction('go')).rejects.toThrow();
      expect(f.commit).not.toHaveBeenCalled();
      expect(f.media.play).not.toHaveBeenCalled();
      expect(f.data().output).toBe('initial');
      expect(f.errors).toHaveBeenCalledTimes(1);
      expect(f.media.stop).toHaveBeenCalledWith('music-cue');
      expect(await runtime.customAction('go')).toBe(false);
    },
  );

  it('dispatches recursive approved actions outside the invoke gate and bounds action cycles', async () => {
    const f = fixture([definition({ emits: { again: 'go' } })]);
    f.setHandler((ctx) =>
      ctx.event.type === 'custom-action' ? { actions: [{ name: 'again' }] } : {},
    );
    const runtime = f.create();
    f.invokeAction.mockImplementation((id, payload, depth) =>
      runtime.customAction(id, payload, depth),
    );
    await runtime.ready;
    await runtime.setOnAir(true);
    await expect(runtime.customAction('go')).rejects.toThrow('cycle limit');
    expect(f.sandboxes[0]!.invoke.mock.calls.length).toBeLessThanOrEqual(20);
    expect(f.errors).toHaveBeenCalledTimes(1);
  });

  it('bounds an output-to-input feedback loop without exposing unrelated data', async () => {
    const f = fixture([definition({ inputs: { value: 'output' } })]);
    f.reflectOutputs();
    f.setHandler((ctx) => ({
      data: { result: typeof ctx.data.value === 'number' ? ctx.data.value + 1 : 1 },
    }));
    const runtime = f.create();
    await runtime.ready;
    for (let attempt = 0; attempt < 10 && !f.errors.mock.calls.length; attempt++) await flush();
    expect(f.errors).toHaveBeenCalledTimes(1);
    expect(String(f.errors.mock.calls[0]![0])).toContain('cycle limit');
    expect(f.sandboxes[0]!.invoke.mock.calls.length).toBeLessThanOrEqual(18);
  });

  it('passes causal depth and lifecycle context to atomic output commits and propagates rejection', async () => {
    const f = fixture();
    f.setHandler((ctx) =>
      ctx.event.type === 'custom-action'
        ? { data: { result: 'new' }, media: [{ name: 'music', command: 'play' }] }
        : {},
    );
    const runtime = f.create();
    await runtime.ready;
    await runtime.setOnAir(true);
    f.commit.mockRejectedValueOnce(new Error('Invalid bound output.'));
    await expect(runtime.customAction('go', undefined, 7)).rejects.toThrow('Invalid bound output');
    expect(f.commit).toHaveBeenCalledWith({ output: 'new' }, 7, {
      event: { type: 'custom-action', actionId: 'go' },
      onAir: true,
    });
    expect(f.data().output).toBe('initial');
    expect(f.media.play).not.toHaveBeenCalled();
    expect(f.errors).toHaveBeenCalledTimes(1);
  });
});

describe('function wake, lifecycle and document ownership', () => {
  it('honors minimum wake delay, retained omitted deadlines and consumed tick omission', async () => {
    const f = fixture();
    f.setHandler((ctx) =>
      ctx.event.type === 'load'
        ? { wakeAt: 0 }
        : ctx.event.type === 'tick'
          ? { data: { result: ctx.nowMs }, ...(ctx.nowMs < 32 ? { wakeAt: ctx.nowMs } : {}) }
          : {},
    );
    const runtime = f.create();
    await runtime.ready;
    await runtime.setOnAir(true);
    await vi.advanceTimersByTimeAsync(8);
    await runtime.customAction('go');
    await vi.advanceTimersByTimeAsync(7);
    expect(f.commit).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(f.data().output).toBe(16);
    await vi.advanceTimersByTimeAsync(16);
    expect(f.data().output).toBe(32);
    const calls = f.sandboxes[0]!.invoke.mock.calls.length;
    await vi.advanceTimersByTimeAsync(1000);
    expect(f.sandboxes[0]!.invoke).toHaveBeenCalledTimes(calls);
  });

  it('stops media and discards an in-flight result on Out, applying Out state without play effects', async () => {
    const f = fixture(),
      delayed = deferred<LogicFunctionResult>();
    f.setHandler((ctx) =>
      ctx.event.type === 'load'
        ? { state: { count: 1 } }
        : ctx.event.type === 'custom-action'
          ? delayed.promise
          : ctx.event.type === 'out'
            ? {
                state: { paused: true },
                data: { result: 'paused' },
                media: [
                  { name: 'music', command: 'restart' },
                  { name: 'music', command: 'pause' },
                ],
                wakeAt: null,
              }
            : {},
    );
    const runtime = f.create();
    await runtime.ready;
    await runtime.setOnAir(true);
    const old = runtime.customAction('go');
    await flush();
    const stopping = runtime.setOnAir(false);
    await flush();
    expect(f.media.stop).toHaveBeenCalledWith('music-cue');
    expect(f.media.restart).not.toHaveBeenCalled();
    expect(f.sandboxes[0]!.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'out')).toBe(false);
    delayed.resolve({
      state: { count: 99 },
      data: { result: 'late' },
      media: [{ name: 'music', command: 'play' }],
      wakeAt: 0,
    });
    await old;
    await stopping;
    expect(f.data().output).toBe('paused');
    expect(f.errors).not.toHaveBeenCalled();
    expect(f.media.play).not.toHaveBeenCalled();
    await runtime.setOnAir(true);
    expect(f.sandboxes[0]!.invoke.mock.calls.at(-1)![0].state).toEqual({ paused: true });
  });

  it('does not accidentally turn On after a later Out while initialization is still pending', async () => {
    const f = fixture(),
      load = deferred<LogicFunctionResult>();
    f.setHandler((ctx) => (ctx.event.type === 'load' ? load.promise : {}));
    const runtime = f.create();
    const playing = runtime.setOnAir(true);
    const stopped = runtime.setOnAir(false);
    load.resolve({ state: { ready: true } });
    await playing;
    await stopped;
    expect(f.sandboxes[0]!.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'play')).toBe(
      false,
    );
    expect(await runtime.customAction('go')).toBe(false);
  });

  it("queues blur behind an active worker while discarding that worker's obsolete output", async () => {
    const f = fixture(),
      pendingResult = deferred<LogicFunctionResult>();
    f.setHandler((ctx) =>
      ctx.event.type === 'custom-action'
        ? pendingResult.promise
        : ctx.event.type === 'blur'
          ? { data: { result: 'paused' }, wakeAt: null }
          : {},
    );
    const runtime = f.create();
    await runtime.ready;
    await runtime.setOnAir(true);
    const active = runtime.customAction('go');
    await flush();
    fire(f.host.ownerDocument.defaultView, 'blur');
    await flush();
    expect(f.media.pause).toHaveBeenCalledWith('music-cue');
    expect(f.sandboxes[0]!.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'blur')).toBe(
      false,
    );
    pendingResult.resolve({ data: { result: 'obsolete' } });
    await active;
    await flush();
    expect(f.data().output).toBe('paused');
    expect(f.errors).not.toHaveBeenCalled();
    expect(f.commit.mock.calls.some(([patch]) => patch.output === 'obsolete')).toBe(false);
  });

  it('pauses on external/input focus and window visibility, without double-pausing internal buttons', async () => {
    const f = fixture();
    f.setHandler((ctx) =>
      ctx.event.type === 'blur'
        ? {
            state: { paused: true },
            wakeAt: null,
            media: [
              { name: 'music', command: 'pause' },
              { name: 'music', command: 'play' },
            ],
            actions: [{ name: 'notify' }],
          }
        : {},
    );
    const runtime = f.create();
    await runtime.ready;
    await runtime.setOnAir(true);
    const button = new Host();
    button.tagName = 'BUTTON';
    f.scope.children.push(button);
    fire(f.scope, 'focusout', { relatedTarget: button });
    fire(f.scope, 'focusin', { target: button });
    await flush();
    expect(f.sandboxes[0]!.invoke.mock.calls.some(([ctx]) => ctx.event.type === 'blur')).toBe(
      false,
    );
    const input = new Host();
    input.tagName = 'INPUT';
    f.scope.children.push(input);
    fire(f.scope, 'focusout', { relatedTarget: input });
    fire(f.scope, 'focusin', { target: input });
    await flush();
    expect(
      f.sandboxes[0]!.invoke.mock.calls.filter(([ctx]) => ctx.event.type === 'blur'),
    ).toHaveLength(1);
    expect(f.media.pause).toHaveBeenCalledWith('music-cue');
    expect(f.media.play).not.toHaveBeenCalled();
    expect(f.invokeAction).not.toHaveBeenCalled();
    f.host.ownerDocument.hidden = true;
    fire(f.host.ownerDocument, 'visibilitychange');
    fire(f.host.ownerDocument.defaultView, 'blur');
    await flush();
    expect(
      f.sandboxes[0]!.invoke.mock.calls.filter(([ctx]) => ctx.event.type === 'blur'),
    ).toHaveLength(2);
    runtime.dispose();
    const calls = f.sandboxes[0]!.invoke.mock.calls.length;
    fire(f.scope, 'focusout');
    fire(f.host.ownerDocument.defaultView, 'blur');
    await flush();
    expect(f.sandboxes[0]!.invoke).toHaveBeenCalledTimes(calls);
  });

  it('recreates an adopted sandbox with committed state and monotonic time, ignoring old-owner replies', async () => {
    const f = fixture(),
      delayed = deferred<LogicFunctionResult>();
    f.setHandler((ctx, index) =>
      ctx.event.type === 'load'
        ? { state: { count: 7 } }
        : ctx.event.type === 'custom-action' && index === 0
          ? delayed.promise
          : ctx.event.type === 'blur'
            ? {
                state: { ...(ctx.state as object), paused: true },
                data: { result: 'adopted' },
                wakeAt: null,
              }
            : {},
    );
    const runtime = f.create();
    await runtime.ready;
    await runtime.setOnAir(true);
    const old = runtime.customAction('go');
    await flush();
    const oldDocument = f.host.ownerDocument;
    await vi.advanceTimersByTimeAsync(50);
    f.host.ownerDocument = new FakeDocument();
    runtime.rebindOwnerDocument();
    await runtime.ready;
    expect(f.creation).toHaveLength(2);
    expect(f.sandboxes[0]!.dispose).toHaveBeenCalledTimes(1);
    expect(f.sandboxes[1]!.invoke.mock.calls[0]![0]).toMatchObject({
      state: { count: 7 },
      event: { type: 'blur' },
      nowMs: 50,
    });
    delayed.resolve({ state: { count: 99 }, data: { result: 'old document' } });
    await old;
    expect(f.data().output).toBe('adopted');
    const count = f.sandboxes[1]!.invoke.mock.calls.length;
    fire(oldDocument.defaultView, 'blur');
    await flush();
    expect(f.sandboxes[1]!.invoke).toHaveBeenCalledTimes(count);
    runtime.dispose();
    expect(f.sandboxes[1]!.dispose).toHaveBeenCalledTimes(1);
  });
});
