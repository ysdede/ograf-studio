import type { LogicFunctionContext, LogicFunctionResult } from '@ograf-editor/scene-model';

const CHANNEL = 'ograf-logic-function-v1';
const STARTUP_MS = 2000;
const RESULT_BYTES = 512 * 1024;
const STATE_BYTES = 256 * 1024;
const DATA_BYTES = 64 * 1024;

interface SandboxOptions {
  source: string;
  name: string;
  timeoutMs?: number;
}
export interface LogicFunctionSandbox {
  ready: Promise<void>;
  invoke(context: LogicFunctionContext): Promise<LogicFunctionResult>;
  dispose(): void;
}

/** This self-contained function is serialized into the Worker, never invoked in the page. */
function workerKernel(config: {
  token: string;
  id: number;
  source: string;
  probe: boolean;
  budget: number;
}) {
  'use strict';
  const scope = globalThis as unknown as {
    postMessage(value: unknown): void;
    onmessage: ((event: { data: { context?: string } }) => void) | null;
  };
  const post = scope.postMessage.bind(scope);
  const NativeFunction = Function;
  const stringify = JSON.stringify;
  const parse = JSON.parse;
  const descriptors = Object.getOwnPropertyDescriptors;
  const prototypeOf = Object.getPrototypeOf;
  const objectPrototype = Object.prototype;
  const ownKeys = Reflect.ownKeys;
  const hasOwn = Object.hasOwn;
  const isArray = Array.isArray;
  const finite = Number.isFinite;
  const number = Number;
  const toString = String;
  const encoder = new TextEncoder();
  const encode = encoder.encode.bind(encoder);
  const now = performance.now.bind(performance);
  const NativeSet = Set;
  const setHas = Function.prototype.call.bind(Set.prototype.has) as (
    set: Set<unknown>,
    value: unknown,
  ) => boolean;
  const setAdd = Function.prototype.call.bind(Set.prototype.add) as (
    set: Set<unknown>,
    value: unknown,
  ) => void;
  const setDelete = Function.prototype.call.bind(Set.prototype.delete) as (
    set: Set<unknown>,
    value: unknown,
  ) => void;
  const join = Function.prototype.call.bind(Array.prototype.join) as (
    values: string[],
    separator: string,
  ) => string;
  const ErrorType = Error;

  // User code cannot bypass the private packet channel or launch persistent nested workers.
  // The captured native postMessage remains reachable only inside this strict kernel closure.
  for (const key of ['postMessage', 'Worker', 'SharedWorker', 'BroadcastChannel']) {
    let owner: object | null = globalThis;
    while (owner) {
      const descriptor = Object.getOwnPropertyDescriptor(owner, key);
      if (descriptor?.configurable)
        Object.defineProperty(owner, key, {
          value: undefined,
          writable: false,
          configurable: false,
        });
      owner = Object.getPrototypeOf(owner);
    }
  }

  const packet = (kind: string, extra: Record<string, unknown> = {}) =>
    post({
      channel: 'ograf-logic-function-v1',
      token: config.token,
      id: config.id,
      kind,
      ...extra,
    });
  const failureMessage = (error: unknown) => {
    if (typeof error === 'string') return error.slice(0, 1000);
    if (error && typeof error === 'object') {
      try {
        const description = descriptors(error).message;
        if (description && hasOwn(description, 'value') && typeof description.value === 'string')
          return description.value.slice(0, 1000);
      } catch {
        /* A thrown Proxy is not allowed to execute an error formatter. */
      }
    }
    return 'Function execution failed.';
  };
  const json = (value: unknown, byteLimit: number): string => {
    const visiting = new NativeSet<unknown>();
    let nodes = 0;
    const encodeValue = (entry: unknown, depth: number): string => {
      if (++nodes > 32768 || depth > 32)
        throw new ErrorType('Function result is too deeply nested or contains too many values.');
      if (entry === null) return 'null';
      if (typeof entry === 'string' || typeof entry === 'boolean') return stringify(entry);
      if (typeof entry === 'number' && finite(entry)) return stringify(entry);
      if (!entry || typeof entry !== 'object' || setHas(visiting, entry))
        throw new ErrorType('Function results must be finite JSON without cycles.');
      const array = isArray(entry);
      const prototype = prototypeOf(entry);
      if (!array && prototype !== null && prototype !== objectPrototype)
        throw new ErrorType(
          'Function results must be plain JSON; async/Promise results are not supported.',
        );
      setAdd(visiting, entry);
      const properties = descriptors(entry);
      const keys = ownKeys(properties);
      const pieces: string[] = [];
      if (array) {
        const length = properties.length?.value;
        if (!finite(length) || length > 32768)
          throw new ErrorType('Function result array is too large.');
        for (let index = 0; index < length; index++) {
          const property = properties[toString(index)];
          if (!property || !hasOwn(property, 'value'))
            throw new ErrorType('Function results cannot contain holes or accessors.');
          pieces[index] = encodeValue(property.value, depth + 1);
        }
        for (let index = 0; index < keys.length; index++) {
          const key = keys[index];
          if (
            key !== 'length' &&
            (typeof key !== 'string' || !/^(0|[1-9][0-9]*)$/.test(key) || number(key) >= length)
          )
            throw new ErrorType('Function result arrays cannot contain extra properties.');
        }
      } else {
        let count = 0;
        for (let index = 0; index < keys.length; index++) {
          const key = keys[index];
          if (
            typeof key !== 'string' ||
            key === '__proto__' ||
            key === 'constructor' ||
            key === 'prototype'
          )
            throw new ErrorType('Function result contains a reserved property.');
          const property = properties[key]!;
          if (!hasOwn(property, 'value'))
            throw new ErrorType('Function results cannot contain accessors.');
          if (!property.enumerable) continue;
          pieces[count++] = `${stringify(key)}:${encodeValue(property.value, depth + 1)}`;
        }
      }
      setDelete(visiting, entry);
      return array ? `[${join(pieces, ',')}]` : `{${join(pieces, ',')}}`;
    };
    const text = encodeValue(value, 0);
    if (encode(text).byteLength > byteLimit)
      throw new ErrorType('Function result exceeds the JSON size limit.');
    return text;
  };

  scope.onmessage = (event) => {
    // Read host-owned message bytes before compiling any user code.
    const contextText = event.data.context;
    const started = now();
    packet('started');
    try {
      const compiled = NativeFunction(`"use strict"; return (\n${config.source}\n);`)() as unknown;
      if (typeof compiled !== 'function')
        throw new ErrorType('Source must evaluate to a synchronous function.');
      if (config.probe) {
        if (now() - started > config.budget)
          throw new ErrorType('Function compilation exceeded its deadline.');
        packet('ready', { elapsedMs: now() - started });
        return;
      }
      if (typeof contextText !== 'string') throw new ErrorType('Missing function context.');
      const result: unknown = compiled(parse(contextText));
      const text = json(result, 512 * 1024);
      const clean = parse(text) as unknown;
      if (!clean || typeof clean !== 'object' || isArray(clean))
        throw new ErrorType('A function must return a result object.');
      const properties = descriptors(clean);
      if (hasOwn(properties, 'state')) json(properties.state!.value, 256 * 1024);
      if (hasOwn(properties, 'data')) json(properties.data!.value, 64 * 1024);
      const elapsedMs = now() - started;
      if (elapsedMs > config.budget)
        throw new ErrorType('Function execution exceeded its deadline.');
      packet('result', { json: text, elapsedMs });
    } catch (error) {
      packet('error', { message: failureMessage(error), elapsedMs: now() - started });
    }
  };
}

/** Fixed iframe code: user source is only passed as text to a newly created isolated Worker. */
function frameBootstrap(config: {
  token: string;
  source: string;
  timeoutMs: number;
  kernel: string;
}) {
  'use strict';
  const channel = 'ograf-logic-function-v1';
  const host = parent;
  let current: {
    id: number;
    worker: Worker;
    url: string;
    timer: ReturnType<typeof setTimeout>;
    started: boolean;
  } | null = null;
  const send = (kind: string, id: number, extra: Record<string, unknown> = {}) =>
    host.postMessage({ channel, token: config.token, id, kind, ...extra }, '*');
  const clear = () => {
    if (!current) return;
    clearTimeout(current.timer);
    current.worker.onmessage = null;
    current.worker.onerror = null;
    current.worker.onmessageerror = null;
    current.worker.terminate();
    URL.revokeObjectURL(current.url);
    current = null;
  };
  const fail = (id: number, message: string) => {
    clear();
    send('error', id, { message });
  };
  addEventListener('pagehide', clear);
  addEventListener('message', (event: MessageEvent) => {
    if (event.source !== host) return;
    const request = event.data;
    if (!request || request.channel !== channel) return;
    if (request.kind === 'dispose') {
      clear();
      return;
    }
    if (
      !Number.isInteger(request.id) ||
      request.id < 1 ||
      !['probe', 'invoke'].includes(request.kind)
    )
      return;
    const id = request.id;
    if (current) {
      fail(current.id, 'A function invocation is already running.');
      return;
    }
    const probe = request.kind === 'probe';
    const budget = probe ? 2000 : config.timeoutMs;
    try {
      // A module minifier may remove a function's redundant strict directive. This string
      // becomes a classic Worker script, so strictness must be explicit outside toString().
      const source = `"use strict";(${config.kernel})(${JSON.stringify({ token: config.token, id, source: config.source, probe, budget })});`;
      const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      let worker: Worker;
      try {
        worker = new Worker(url);
      } catch (error) {
        URL.revokeObjectURL(url);
        throw error;
      }
      const state = {
        id,
        worker,
        url,
        timer: setTimeout(() => fail(id, 'Function worker did not start.'), 2000),
        started: false,
      };
      current = state;
      worker.onmessage = (workerEvent) => {
        if (current !== state) return;
        const packet = workerEvent.data;
        if (
          !packet ||
          packet.channel !== channel ||
          packet.token !== config.token ||
          packet.id !== id ||
          !['started', 'ready', 'result', 'error'].includes(packet.kind)
        ) {
          fail(id, 'Invalid function worker message.');
          return;
        }
        if (packet.kind === 'started') {
          if (state.started) {
            fail(id, 'Invalid repeated function start.');
            return;
          }
          state.started = true;
          clearTimeout(state.timer);
          state.timer = setTimeout(() => fail(id, 'Function execution timed out.'), budget);
          send('started', id);
          return;
        }
        if (!state.started || !Number.isFinite(packet.elapsedMs) || packet.elapsedMs < 0) {
          fail(id, 'Invalid function worker response.');
          return;
        }
        if (packet.elapsedMs > budget) {
          fail(id, 'Function execution exceeded its deadline.');
          return;
        }
        if (packet.kind === 'error') {
          fail(
            id,
            typeof packet.message === 'string' ? packet.message.slice(0, 1000) : 'Function failed.',
          );
          return;
        }
        if (
          (probe && packet.kind !== 'ready') ||
          (!probe &&
            (packet.kind !== 'result' ||
              typeof packet.json !== 'string' ||
              packet.json.length > 512 * 1024))
        ) {
          fail(id, 'Invalid function worker result.');
          return;
        }
        clear();
        send(
          packet.kind,
          id,
          packet.kind === 'result'
            ? { json: packet.json, elapsedMs: packet.elapsedMs }
            : { elapsedMs: packet.elapsedMs },
        );
      };
      worker.onerror = (error) => {
        error.preventDefault();
        if (current === state) fail(id, error.message || 'Function worker failed.');
      };
      worker.onmessageerror = () => {
        if (current === state) fail(id, 'Function worker returned an unreadable message.');
      };
      worker.postMessage({ context: probe ? undefined : request.context });
    } catch (error) {
      fail(
        id,
        error instanceof Error ? error.message : 'Could not create the isolated function worker.',
      );
    }
  });
  send('frame-ready', 0);
}

function jsonBytes(value: unknown, limit: number): string {
  const visiting = new Set<object>();
  let count = 0;
  const check = (entry: unknown, depth: number) => {
    if (++count > 32768 || depth > 32) throw new Error('JSON value is too complex.');
    if (entry === null || typeof entry === 'boolean' || typeof entry === 'string') return;
    if (typeof entry === 'number' && Number.isFinite(entry)) return;
    if (!entry || typeof entry !== 'object' || visiting.has(entry))
      throw new Error('Expected finite JSON without cycles.');
    const array = Array.isArray(entry),
      prototype = Object.getPrototypeOf(entry);
    if (!array && prototype !== null && prototype !== Object.prototype)
      throw new Error('Expected plain JSON.');
    const length = array ? (entry as unknown[]).length : 0;
    if (array) {
      if (length > 32768) throw new Error('JSON array is too large.');
      for (let index = 0; index < length; index++)
        if (!Object.hasOwn(entry, index)) throw new Error('JSON arrays cannot contain holes.');
    }
    visiting.add(entry);
    for (const key of Reflect.ownKeys(entry)) {
      if (typeof key !== 'string' || ['__proto__', 'constructor', 'prototype'].includes(key))
        throw new Error('Reserved JSON property.');
      const property = Object.getOwnPropertyDescriptor(entry, key)!;
      if (!Object.hasOwn(property, 'value')) throw new Error('JSON accessors are not allowed.');
      if (array && key === 'length') continue;
      if (array && (!/^(0|[1-9][0-9]*)$/.test(key) || Number(key) >= length))
        throw new Error('JSON arrays cannot contain extra properties.');
      if (property.enumerable) check(property.value, depth + 1);
    }
    visiting.delete(entry);
  };
  check(value, 0);
  const text = JSON.stringify(value);
  if (new TextEncoder().encode(text).byteLength > limit)
    throw new Error('JSON value exceeds its size limit.');
  return text;
}

export function createLogicFunctionSandbox(
  ownerDocument: Document,
  options: SandboxOptions,
): LogicFunctionSandbox {
  const candidateOwner = ownerDocument.defaultView;
  const name =
    typeof options.name === 'string' && options.name.trim()
      ? options.name.slice(0, 256)
      : 'Function';
  const timeoutMs = options.timeoutMs ?? 250;
  const error = (message: string) =>
    new Error(message.startsWith(`${name}: `) ? message : `${name}: ${message}`);
  if (!candidateOwner) throw error('A browser document is required.');
  const owner = candidateOwner;
  if (
    typeof options.source !== 'string' ||
    !options.source.trim() ||
    new TextEncoder().encode(options.source).byteLength > 128 * 1024
  )
    throw error('Source must contain a function expression of at most 128 KiB.');
  if (!Number.isInteger(timeoutMs) || timeoutMs < 16 || timeoutMs > 1000)
    throw error('Execution timeout must be 16–1000 ms.');
  const token = crypto.randomUUID();
  const iframe = ownerDocument.createElement('iframe');
  iframe.setAttribute('sandbox', 'allow-scripts');
  iframe.setAttribute('aria-hidden', 'true');
  iframe.setAttribute(
    'allow',
    "camera 'none'; microphone 'none'; geolocation 'none'; clipboard-read 'none'; clipboard-write 'none'",
  );
  iframe.hidden = true;
  iframe.tabIndex = -1;
  iframe.referrerPolicy = 'no-referrer';
  iframe.title = 'Isolated function runtime';
  const config = JSON.stringify({
    token,
    source: options.source,
    timeoutMs,
    kernel: workerKernel.toString(),
  })
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
  iframe.srcdoc = `<!doctype html><meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval'; worker-src blob:; connect-src 'none'; img-src 'none'; media-src 'none'; object-src 'none'; frame-src 'none'; form-action 'none'; base-uri 'none';"><script>"use strict";(${frameBootstrap.toString()})(/*ograf-config*/${config});</script>`;

  let settled = false,
    frameReady = false,
    busy = false,
    nextId = 0;
  let failure: Error | null = null;
  let pending: {
    id: number;
    probe: boolean;
    started: boolean;
    resolve(value?: LogicFunctionResult): void;
    reject(error: Error): void;
  } | null = null;
  let resolveReady!: () => void, rejectReady!: (error: Error) => void;
  const ready = new Promise<void>((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  void ready.catch(() => undefined);
  let timer: number | undefined;
  const cleanup = () => {
    owner.clearTimeout(timer);
    owner.removeEventListener('message', receive);
    owner.removeEventListener('pagehide', dispose);
    try {
      iframe.contentWindow?.postMessage({ channel: CHANNEL, kind: 'dispose' }, '*');
    } catch {
      /* Already closed. */
    }
    iframe.remove();
  };
  const fail = (cause: Error) => {
    if (failure) return;
    failure = cause;
    cleanup();
    pending?.reject(cause);
    pending = null;
    if (!settled) {
      settled = true;
      rejectReady(cause);
    }
  };
  const arm = (duration: number, message: string) => {
    owner.clearTimeout(timer);
    timer = owner.setTimeout(() => fail(error(message)), duration);
  };
  const request = (probe: boolean, context?: string): Promise<LogicFunctionResult | undefined> =>
    new Promise((resolve, reject) => {
      const id = ++nextId;
      pending = { id, probe, started: false, resolve, reject };
      arm(STARTUP_MS, 'Isolated worker did not start.');
      try {
        iframe.contentWindow!.postMessage(
          { channel: CHANNEL, kind: probe ? 'probe' : 'invoke', id, context },
          '*',
        );
      } catch {
        fail(error('Could not contact the isolated function runtime.'));
      }
    });
  function receive(event: MessageEvent) {
    if (event.source !== iframe.contentWindow) return;
    const packet = event.data;
    if (!packet || packet.channel !== CHANNEL || packet.token !== token) {
      fail(error('Invalid sandbox message.'));
      return;
    }
    if (packet.kind === 'frame-ready' && packet.id === 0 && !frameReady) {
      frameReady = true;
      void request(true).then(() => {
        if (!failure) {
          settled = true;
          resolveReady();
        }
      }, fail);
      return;
    }
    const task = pending;
    if (!task || packet.id !== task.id) {
      fail(error('Unexpected sandbox response.'));
      return;
    }
    if (packet.kind === 'started') {
      if (task.started) {
        fail(error('Repeated worker start.'));
        return;
      }
      task.started = true;
      arm(task.probe ? STARTUP_MS : timeoutMs, 'Execution timed out.');
      return;
    }
    if (packet.kind === 'error') {
      fail(
        error(
          typeof packet.message === 'string' ? packet.message.slice(0, 1000) : 'Execution failed.',
        ),
      );
      return;
    }
    if (
      !task.started ||
      !Number.isFinite(packet.elapsedMs) ||
      packet.elapsedMs < 0 ||
      packet.elapsedMs > (task.probe ? STARTUP_MS : timeoutMs)
    ) {
      fail(error('Worker exceeded its execution deadline or returned an invalid duration.'));
      return;
    }
    if ((task.probe && packet.kind !== 'ready') || (!task.probe && packet.kind !== 'result')) {
      fail(error('Invalid sandbox result.'));
      return;
    }
    try {
      let result: LogicFunctionResult | undefined;
      if (!task.probe) {
        if (
          typeof packet.json !== 'string' ||
          new TextEncoder().encode(packet.json).byteLength > RESULT_BYTES
        )
          throw error('Result exceeds 512 KiB.');
        const value: unknown = JSON.parse(packet.json);
        if (!value || typeof value !== 'object' || Array.isArray(value))
          throw error('Expected a result object.');
        jsonBytes(value, RESULT_BYTES);
        result = value as LogicFunctionResult;
        if (Object.hasOwn(result, 'state')) jsonBytes(result.state, STATE_BYTES);
        if (Object.hasOwn(result, 'data')) jsonBytes(result.data, DATA_BYTES);
      }
      owner.clearTimeout(timer);
      pending = null;
      task.resolve(result);
    } catch (cause) {
      fail(error(cause instanceof Error ? cause.message : 'Invalid JSON result.'));
    }
  }
  function dispose() {
    fail(error('Runtime disposed.'));
  }
  owner.addEventListener('message', receive);
  owner.addEventListener('pagehide', dispose);
  arm(STARTUP_MS, 'Isolated frame did not start.');
  try {
    (ownerDocument.body ?? ownerDocument.documentElement).appendChild(iframe);
  } catch {
    fail(error('Could not mount the isolated function frame.'));
  }
  return {
    ready,
    async invoke(context) {
      if (failure) throw failure;
      if (busy) throw error('An invocation is already running.');
      busy = true;
      try {
        await ready;
        if (failure) throw failure;
        jsonBytes(context.state, STATE_BYTES);
        jsonBytes(context.data, DATA_BYTES);
        const payload = jsonBytes(context, RESULT_BYTES);
        return (await request(false, payload))!;
      } catch (cause) {
        const message =
          failure ?? error(cause instanceof Error ? cause.message : 'Invocation failed.');
        fail(message);
        throw message;
      } finally {
        busy = false;
      }
    },
    dispose,
  };
}
