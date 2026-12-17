import { describe, expect, it, vi } from 'vitest';
import type { LogicFunctionContext } from '@ograf-editor/scene-model';
import {
  createInlineLogicFunctionSandbox,
  isLogicFunctionExecutionTimeout,
  isolationBlockedByPolicy,
} from './logicFunctionSandbox';

// The runtime's tests run in Node: a document is anything that lists its CSP <meta> elements.
const documentWithPolicy = (policy: string | null) =>
  ({
    querySelectorAll: () => (policy === null ? [] : [{ content: policy }]),
  }) as unknown as Document;
const page = documentWithPolicy(null);
const context = (state: unknown = {}): LogicFunctionContext =>
  ({ state, data: { x: 1 }, event: { type: 'data' }, nowMs: 5 }) as unknown as LogicFunctionContext;

describe('isolationBlockedByPolicy', () => {
  it("detects Reality Hub's renderer policy", () => {
    expect(
      isolationBlockedByPolicy(
        documentWithPolicy(
          "default-src 'self'; script-src 'self' 'unsafe-eval'; frame-src 'self'; worker-src 'none'",
        ),
      ),
    ).toBe(true);
  });
  it('allows pages without a policy, or with inline scripts and blob: workers', () => {
    expect(isolationBlockedByPolicy(documentWithPolicy(null))).toBe(false);
    expect(
      isolationBlockedByPolicy(
        documentWithPolicy("script-src 'self' 'unsafe-inline' 'unsafe-eval'; worker-src blob:"),
      ),
    ).toBe(false);
  });
  it('treats a nonce as disabling unsafe-inline', () => {
    expect(
      isolationBlockedByPolicy(
        documentWithPolicy("script-src 'unsafe-inline' 'nonce-abc'; worker-src blob:"),
      ),
    ).toBe(true);
  });
});

describe('createInlineLogicFunctionSandbox', () => {
  it('runs the Function in the page with a fresh evaluation per call', async () => {
    const sandbox = createInlineLogicFunctionSandbox(page, {
      name: 'Counter',
      source:
        '(() => { let calls = 0; return (ctx) => ({ state: { calls: ++calls, seen: ctx.data.x }, data: { y: ctx.nowMs } }); })()',
    });
    await sandbox.ready;
    expect(await sandbox.invoke(context())).toEqual({
      state: { calls: 1, seen: 1 },
      data: { y: 5 },
    });
    expect(await sandbox.invoke(context())).toEqual({
      state: { calls: 1, seen: 1 },
      data: { y: 5 },
    });
  });
  it('keeps the JSON contract and fails closed', async () => {
    const sandbox = createInlineLogicFunctionSandbox(page, {
      name: 'Bad',
      source: '() => ({ data: { n: NaN } })',
    });
    await expect(sandbox.invoke(context())).rejects.toThrow('Bad: ');
    await expect(sandbox.invoke(context())).rejects.toThrow('Bad: ');
  });
  it('rejects a source that does not compile', async () => {
    const sandbox = createInlineLogicFunctionSandbox(page, { name: 'Broken', source: '(' });
    await expect(sandbox.ready).rejects.toThrow('Broken: ');
  });
  it('marks a missed deadline as an execution timeout, as the Worker path does', async () => {
    const sandbox = createInlineLogicFunctionSandbox(page, {
      name: 'Slow',
      timeoutMs: 16,
      source:
        '(ctx) => { const start = performance.now(); while (performance.now() - start < 40); return {}; }',
    });
    const cause = await sandbox.invoke(context()).catch((error: unknown) => error);
    expect(isLogicFunctionExecutionTimeout(cause)).toBe(true);
    expect(cause).toMatchObject({ message: expect.stringContaining('Slow: ') });
    // A Function that throws on its own is not a timeout.
    const user = createInlineLogicFunctionSandbox(page, {
      name: 'User',
      source: '() => { const e = new Error("x"); e.code = "execution-timeout"; throw e; }',
    });
    expect(isLogicFunctionExecutionTimeout(await user.invoke(context()).catch((e) => e))).toBe(
      false,
    );
  });
  it('enforces the 128 KiB source limit and the 16-1000 ms timeout range like the Worker path', () => {
    const big = `(ctx) => ({ /* ${'x'.repeat(128 * 1024)} */ })`;
    expect(() => createInlineLogicFunctionSandbox(page, { name: 'Big', source: big })).toThrow(
      '128 KiB',
    );
    expect(() => createInlineLogicFunctionSandbox(page, { name: 'Empty', source: ' ' })).toThrow(
      '128 KiB',
    );
    for (const timeoutMs of [15, 1001, 20.5])
      expect(() =>
        createInlineLogicFunctionSandbox(page, { name: 'T', source: '() => ({})', timeoutMs }),
      ).toThrow('16–1000 ms');
    expect(() =>
      createInlineLogicFunctionSandbox(page, { name: 'T', source: '() => ({})', timeoutMs: 1000 }),
    ).not.toThrow();
  });
  it('warns once, in the console, that Functions run with page privileges and cannot be stopped', async () => {
    vi.resetModules();
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const fresh = await import('./logicFunctionSandbox');
    fresh.createInlineLogicFunctionSandbox(page, { name: 'A', source: '() => ({})' });
    fresh.createInlineLogicFunctionSandbox(page, { name: 'B', source: '() => ({})' });
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0]![0])).toMatch(/page privileges/);
    expect(String(warn.mock.calls[0]![0])).toMatch(/busy loop/);
    warn.mockRestore();
  });
});
