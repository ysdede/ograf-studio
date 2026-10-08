// Behavior tests for the owned headless editor supervisor: recovery only on a disconnected
// bridge, no overlap while a recovery is pending, and no crash when the health probe fails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startEditorSupervisor } from './editor-supervisor.mjs';

const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

test('supervisor refuses recovery of a different workspace or source', async (t) => {
  let starts = 0;
  const logs = [];
  const timer = startEditorSupervisor({
    endpoint: 'http://127.0.0.1:1/mcp',
    projectsRoot: 'D:/new-projects',
    sourceRoot: 'D:/new-source',
    start: async () => {
      starts++;
    },
    intervalMs: 5,
    fetchImpl: healthFetch({
      ok: true,
      editorConnected: false,
      workspaceRoot: 'D:/old-projects',
      sourceRoot: 'D:/old-source',
    }),
    log: (message) => logs.push(message),
  });
  t.after(() => clearInterval(timer));
  await delay(40);
  assert.equal(starts, 0);
  assert.ok(logs.some((line) => /identity/.test(line)));
});

function healthFetch(payload) {
  return async () => ({ json: async () => payload });
}

test('supervisor leaves a connected editor alone', async (t) => {
  let starts = 0;
  const timer = startEditorSupervisor({
    endpoint: 'http://127.0.0.1:1/mcp',
    start: async () => {
      starts++;
    },
    intervalMs: 5,
    fetchImpl: healthFetch({ ok: true, editorConnected: true }),
    log: () => {},
  });
  t.after(() => clearInterval(timer));
  await delay(40);
  assert.equal(starts, 0);
});

test('supervisor restarts once per disconnected observation and keeps retrying', async (t) => {
  let starts = 0;
  const timer = startEditorSupervisor({
    endpoint: 'http://127.0.0.1:1/mcp',
    start: async () => {
      starts++;
    },
    intervalMs: 5,
    fetchImpl: healthFetch({ ok: true, editorConnected: false }),
    log: () => {},
  });
  t.after(() => clearInterval(timer));
  await delay(40);
  assert.ok(starts >= 1, 'disconnected bridge must trigger recovery');
});

test('supervisor suppresses overlapping recoveries while one is pending', async (t) => {
  let starts = 0;
  let release;
  const pending = new Promise((resolve) => {
    release = resolve;
  });
  const timer = startEditorSupervisor({
    endpoint: 'http://127.0.0.1:1/mcp',
    start: () => {
      starts++;
      return pending;
    },
    intervalMs: 5,
    fetchImpl: healthFetch({ editorConnected: false }),
    log: () => {},
  });
  t.after(() => clearInterval(timer));
  await delay(40);
  assert.equal(starts, 1);
  release();
});

test('supervisor survives health probe failures without restarting', async (t) => {
  let starts = 0;
  const logs = [];
  const timer = startEditorSupervisor({
    endpoint: 'http://127.0.0.1:1/mcp',
    start: async () => {
      starts++;
    },
    intervalMs: 5,
    fetchImpl: async () => {
      throw new Error('ECONNREFUSED');
    },
    log: (message) => logs.push(message),
  });
  t.after(() => clearInterval(timer));
  await delay(40);
  assert.equal(starts, 0);
  assert.ok(logs.some((line) => line.includes('ECONNREFUSED')));
});

test('supervisor validates its inputs', () => {
  assert.throws(() => startEditorSupervisor({ start: async () => {} }), /MCP endpoint/);
  assert.throws(
    () => startEditorSupervisor({ endpoint: 'http://127.0.0.1:1/mcp' }),
    /start function/,
  );
});
