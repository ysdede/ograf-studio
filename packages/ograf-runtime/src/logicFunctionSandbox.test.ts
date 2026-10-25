/// <reference types="node" />
import { runInNewContext } from 'node:vm';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogicFunctionContext } from '@ograf-editor/scene-model';
import { createLogicFunctionSandbox } from './logicFunctionSandbox';

const channel = 'ograf-logic-function-v1';
const context: LogicFunctionContext = {
  state: { count: 1 },
  data: { amount: 2 },
  event: { type: 'tick' },
  nowMs: 10,
};
function environment(source = '(ctx) => ({ state: ctx.state })', timeoutMs = 50) {
  const listeners = new Map<string, Set<(event: unknown) => void>>();
  const frameWindow = { postMessage: vi.fn() };
  const attributes = new Map<string, string>();
  const frame = {
    srcdoc: '',
    contentWindow: frameWindow,
    hidden: false,
    tabIndex: 0,
    referrerPolicy: '',
    title: '',
    setAttribute: (key: string, value: string) => attributes.set(key, value),
    remove: vi.fn(),
  };
  const owner = {
    addEventListener: (type: string, listener: (event: unknown) => void) => {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(listener);
    },
    removeEventListener: (type: string, listener: (event: unknown) => void) =>
      listeners.get(type)?.delete(listener),
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  };
  const document = {
    defaultView: owner,
    createElement: () => frame,
    body: { appendChild: vi.fn() },
  } as unknown as Document;
  const sandbox = createLogicFunctionSandbox(document, { source, name: 'Test logic', timeoutMs });
  const marker = '/*ograf-config*/';
  const config = JSON.parse(
    frame.srcdoc.slice(
      frame.srcdoc.indexOf(marker) + marker.length,
      frame.srcdoc.lastIndexOf(');</script>'),
    ),
  ) as {
    token: string;
    source: string;
    kernel: string;
    timeoutMs: number;
  };
  const message = (packet: Record<string, unknown>, source: unknown = frameWindow) => {
    for (const listener of listeners.get('message') ?? []) listener({ source, data: packet });
  };
  const send = (kind: string, id: number, rest: Record<string, unknown> = {}) =>
    message({ channel, token: config.token, kind, id, ...rest });
  const prepare = async () => {
    send('frame-ready', 0);
    send('started', 1);
    send('ready', 1, { elapsedMs: 1 });
    await sandbox.ready;
  };
  return { sandbox, frame, frameWindow, attributes, listeners, config, message, send, prepare };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('isolated function host protocol', () => {
  it('uses an opaque fixed-scaffold frame, denies capabilities and escapes embedded source', async () => {
    const source = '() => ({ state: "</script><script>bad()</script>" })';
    const env = environment(source);
    expect(env.attributes.get('sandbox')).toBe('allow-scripts');
    expect(env.frame.srcdoc.match(/<script>/g)).toHaveLength(1);
    expect(env.frame.srcdoc.match(/<\/script>/g)).toHaveLength(1);
    expect(env.frame.srcdoc).toContain('<script>"use strict";');
    expect(env.config.source).toBe(source);
    expect(env.frame.srcdoc).toContain(
      "script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'",
    );
    expect(env.frame.srcdoc).not.toContain("script-src 'unsafe-inline' blob:");
    expect(env.attributes.get('allow')).toContain("camera 'none'");
    await env.prepare();
    const probe = env.frameWindow.postMessage.mock.calls[0]![0];
    expect(probe.kind).toBe('probe');
    expect(JSON.stringify(probe)).not.toContain(env.config.token);
    expect(probe.context).toBeUndefined();
    env.sandbox.dispose();
  });

  it('ignores other windows and accepts only matching frame, token, request and lifecycle', async () => {
    const env = environment();
    env.message({ channel, token: env.config.token, kind: 'frame-ready', id: 0 }, {});
    expect(env.frameWindow.postMessage).not.toHaveBeenCalled();
    await env.prepare();
    const result = env.sandbox.invoke(context);
    await Promise.resolve();
    const request = env.frameWindow.postMessage.mock.calls.at(-1)![0];
    expect(JSON.parse(request.context)).toEqual(context);
    expect(request).not.toHaveProperty('token');
    env.send('started', 2);
    env.send('result', 2, { elapsedMs: 2, json: '{"state":{"count":2},"data":{"amount":3}}' });
    await expect(result).resolves.toEqual({ state: { count: 2 }, data: { amount: 3 } });
    env.sandbox.dispose();
  });

  it('rejects concurrent invocations without cancelling the first one', async () => {
    const env = environment();
    await env.prepare();
    const first = env.sandbox.invoke(context);
    await expect(env.sandbox.invoke(context)).rejects.toThrow('already running');
    await Promise.resolve();
    env.send('started', 2);
    env.send('result', 2, { elapsedMs: 1, json: '{}' });
    await expect(first).resolves.toEqual({});
    env.sandbox.dispose();
  });

  it('fails closed on forged or stale messages from the frame itself', async () => {
    const env = environment();
    const rejected = expect(env.sandbox.ready).rejects.toThrow(
      'Test logic: Invalid sandbox message',
    );
    env.message({ channel, token: 'wrong', kind: 'frame-ready', id: 0 });
    await rejected;
    expect(env.frame.remove).toHaveBeenCalledOnce();
    expect(env.listeners.get('message')!.size).toBe(0);
    const stale = environment();
    await stale.prepare();
    const result = stale.sandbox.invoke(context);
    const failed = expect(result).rejects.toThrow('Unexpected sandbox response');
    await Promise.resolve();
    stale.send('result', 100, { json: '{}', elapsedMs: 1 });
    await failed;
  });

  it('bounds startup, execution and measured CPU even when the parent timer has not fired', async () => {
    const boot = environment();
    const failedBoot = expect(boot.sandbox.ready).rejects.toThrow('frame did not start');
    await vi.advanceTimersByTimeAsync(2000);
    await failedBoot;
    const timed = environment();
    await timed.prepare();
    const invocation = timed.sandbox.invoke(context);
    const failed = expect(invocation).rejects.toThrow('Execution timed out');
    await Promise.resolve();
    timed.send('started', 2);
    await vi.advanceTimersByTimeAsync(50);
    await failed;
    const slow = environment();
    await slow.prepare();
    const late = slow.sandbox.invoke(context);
    const failedLate = expect(late).rejects.toThrow('execution deadline');
    await Promise.resolve();
    slow.send('started', 2);
    slow.send('result', 2, { elapsedMs: 90, json: '{}' });
    await failedLate;
  });

  it('independently rejects oversized or malformed result data from the frame', async () => {
    for (const json of [
      '{"state":NaN}',
      JSON.stringify({ data: { value: 'a'.repeat(65536) } }),
      '{"state":{"__proto__":{}}}',
    ]) {
      const env = environment();
      await env.prepare();
      const invocation = env.sandbox.invoke(context);
      const rejected = expect(invocation).rejects.toThrow('Test logic');
      await Promise.resolve();
      env.send('started', 2);
      env.send('result', 2, { elapsedMs: 2, json });
      await rejected;
      expect(env.frame.remove).toHaveBeenCalledOnce();
    }
  });

  it('rejects accessor input without running getters and disposes pending work idempotently', async () => {
    const env = environment();
    await env.prepare();
    const getter = vi.fn(() => 1);
    const state = Object.defineProperty({}, 'count', { get: getter, enumerable: true });
    await expect(env.sandbox.invoke({ ...context, state })).rejects.toThrow(
      'Test logic: JSON accessors',
    );
    expect(getter).not.toHaveBeenCalled();
    const pending = environment();
    await pending.prepare();
    const invocation = pending.sandbox.invoke(context);
    const rejected = expect(invocation).rejects.toThrow('Runtime disposed');
    await Promise.resolve();
    pending.sandbox.dispose();
    pending.sandbox.dispose();
    await rejected;
    expect(pending.frame.remove).toHaveBeenCalledOnce();
    expect(pending.listeners.get('message')!.size).toBe(0);
    expect(pending.listeners.get('pagehide')!.size).toBe(0);
    await expect(pending.sandbox.invoke(context)).rejects.toThrow('Runtime disposed');
  });

  it('rejects sparse input arrays and extra array properties instead of silently normalizing them', async () => {
    const sparse: number[] = [];
    sparse.length = 2;
    for (const state of [sparse, Object.assign([1], { extra: 'lost during JSON.stringify' })]) {
      const env = environment();
      await env.prepare();
      await expect(env.sandbox.invoke({ ...context, state })).rejects.toThrow(
        'JSON arrays cannot contain',
      );
      expect(
        env.frameWindow.postMessage.mock.calls.some(([packet]) => packet.kind === 'invoke'),
      ).toBe(false);
      expect(env.frame.remove).toHaveBeenCalledOnce();
    }
  });
});

function kernelResult(source: string, probe = false) {
  const env = environment(source, 1000);
  const packets: Array<Record<string, unknown>> = [];
  const scope: Record<string, unknown> = {
    TextEncoder,
    performance: { now: () => 1 },
    postMessage: (value: Record<string, unknown>) => packets.push(value),
  };
  scope.self = scope;
  runInNewContext(
    `(${env.config.kernel})(${JSON.stringify({ token: 'private-token', id: 7, source, probe, budget: 1000 })});`,
    scope,
  );
  const onmessage = scope.onmessage as (event: { data: { context: string } }) => void;
  onmessage({ data: { context: JSON.stringify(context) } });
  env.sandbox.dispose();
  return packets;
}

describe('actual one-shot Worker kernel', () => {
  it('compiles a probe without invoking the returned function', () => {
    const packets = kernelResult('() => { throw new Error("invoked"); }', true);
    expect(packets.map((packet) => packet.kind)).toEqual(['started', 'ready']);
  });

  it('returns bounded JSON and keeps its private token out of user context/global state', () => {
    const packets = kernelResult(
      '(ctx) => ({state:ctx.state, data:{value:ctx.data.amount+1, token:typeof token, post:typeof postMessage}})',
    );
    expect(packets.at(-1)!.kind).toBe('result');
    expect(JSON.parse(packets.at(-1)!.json as string)).toEqual({
      state: { count: 1 },
      data: { value: 3, token: 'undefined', post: 'undefined' },
    });
  });

  it.each([
    ['() => Promise.resolve({})', 'Promise'],
    ['() => ({ get state() { throw new Error("getter executed"); } })', 'accessors'],
    ['() => { const state={}; state.self=state; return {state}; }', 'cycles'],
    ['() => ({state:Infinity})', 'finite JSON'],
    ['() => ({data:{text:"x".repeat(65536)}})', 'size limit'],
  ])('rejects invalid results inside the Worker: %s', (source, expected) => {
    const result = kernelResult(source).at(-1)!;
    expect(result.kind).toBe('error');
    expect(result.message).toContain(expected);
    expect(result.message).not.toContain('getter executed');
  });

  it('does not trust user replacements of serialization helpers or inherited toJSON methods', () => {
    const result = kernelResult(
      '() => { Object.prototype.toJSON = () => ({leak:true}); JSON.stringify = () => "forged"; Object.getOwnPropertyDescriptors = () => ({}); return {state:{safe:1}}; }',
    ).at(-1)!;
    expect(result.kind).toBe('result');
    expect(JSON.parse(result.json as string)).toEqual({ state: { safe: 1 } });
  });
});

describe('fixed frame worker ownership', () => {
  function frameEnvironment() {
    const env = environment();
    const handlers = new Map<string, (event: unknown) => void>();
    const workers: FakeWorker[] = [];
    const workerSources: string[] = [];
    class FakeWorker {
      onmessage: ((event: { data: unknown }) => void) | null = null;
      onerror: unknown = null;
      onmessageerror: unknown = null;
      terminate = vi.fn();
      postMessage = vi.fn();
      constructor() {
        workers.push(this);
      }
    }
    const parent = { postMessage: vi.fn() };
    class FakeBlob {
      source: string;
      constructor(parts: string[]) {
        this.source = parts.join('');
      }
    }
    const urls = {
      createObjectURL: vi.fn((blob: FakeBlob) => {
        workerSources.push(blob.source);
        return `blob:worker-${workers.length}`;
      }),
      revokeObjectURL: vi.fn(),
    };
    const scope = {
      parent,
      Worker: FakeWorker,
      Blob: FakeBlob,
      URL: urls,
      setTimeout: globalThis.setTimeout,
      clearTimeout: globalThis.clearTimeout,
      addEventListener: (name: string, callback: (event: unknown) => void) =>
        handlers.set(name, callback),
    };
    const script = env.frame.srcdoc.slice(env.frame.srcdoc.indexOf('<script>') + 8, -9);
    runInNewContext(script, scope);
    const invoke = (id: number, source: unknown = parent) =>
      handlers.get('message')!({ source, data: { channel, kind: 'invoke', id, context: '{}' } });
    const send = (
      worker: FakeWorker,
      kind: string,
      id: number,
      extra: Record<string, unknown> = {},
    ) => worker.onmessage!({ data: { channel, token: env.config.token, kind, id, ...extra } });
    return { ...env, workers, workerSources, parent, urls, handlers, invoke, sendWorker: send };
  }

  it('rejects other senders and terminates/revokes immediately on invalid Worker traffic', () => {
    const env = frameEnvironment();
    env.invoke(8, {});
    expect(env.workers).toHaveLength(0);
    env.invoke(8);
    const worker = env.workers[0]!;
    worker.onmessage!({ data: { channel, token: 'forged', kind: 'result', id: 8 } });
    expect(worker.terminate).toHaveBeenCalledOnce();
    expect(env.urls.revokeObjectURL).toHaveBeenCalledOnce();
    expect(env.parent.postMessage.mock.calls.at(-1)![0]).toMatchObject({
      kind: 'error',
      id: 8,
      message: 'Invalid function worker message.',
    });
    expect(worker.onmessage).toBeNull();
    env.sandbox.dispose();
  });

  it('uses a fresh Worker for every result and cleans up timeout/page disposal', async () => {
    const env = frameEnvironment();
    env.invoke(8);
    const first = env.workers[0]!;
    // Remains strict even if an ESM minifier removes directives from function.toString().
    expect(env.workerSources[0]).toMatch(/^"use strict";/);
    env.sendWorker(first, 'started', 8);
    env.sendWorker(first, 'result', 8, { json: '{}', elapsedMs: 1 });
    expect(first.terminate).toHaveBeenCalledOnce();
    env.invoke(9);
    const second = env.workers[1]!;
    expect(second).not.toBe(first);
    env.sendWorker(second, 'started', 9);
    await vi.advanceTimersByTimeAsync(50);
    expect(second.terminate).toHaveBeenCalledOnce();
    expect(env.parent.postMessage.mock.calls.at(-1)![0]).toMatchObject({
      kind: 'error',
      id: 9,
      message: 'Function execution timed out.',
    });
    env.invoke(10);
    const third = env.workers[2]!;
    env.handlers.get('pagehide')!({});
    expect(third.terminate).toHaveBeenCalledOnce();
    expect(env.urls.revokeObjectURL).toHaveBeenCalledTimes(3);
    env.sandbox.dispose();
  });
});
