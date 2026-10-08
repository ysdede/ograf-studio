// Deterministic tests for the shared browser adapter (tools/browser-runtime.mjs) and the owned
// editor worker (tools/browser-worker.mjs).
//
// Run with: node --test tools/browser-runtime.test.mjs
//
// These tests never download Playwright, never launch a real browser, and never contact the
// network: the pinned runtime is replaced by a generated package under a temp projects root, and
// the MCP side is a local http server that answers /health.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { spawn, execFile } from 'node:child_process';
import fs, { existsSync, promises as fsp } from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';
import { promisify } from 'node:util';
import { describe, it } from 'node:test';
import {
  WORKER_CONTRACT,
  acquireEditorBridgeLock,
  defaultProjectsRoot,
  ensureBrowserRuntime,
  ensureEditorBrowser,
  readJsonRecord,
  releaseEditorBridgeLock,
  resolveProjectsRoot,
  runtimePaths,
  workspaceMatches,
} from './browser-runtime.mjs';

const run = promisify(execFile);
const workerScript = fileURLToPath(new URL('./browser-worker.mjs', import.meta.url));

async function createTemporaryProjectsRoot() {
  const root = await fsp.mkdtemp(
    path.join(fs.realpathSync.native(os.tmpdir()), 'ograf-browser-adapter-'),
  );
  const real = await fsp.realpath(root);
  return real;
}

const FAKE_BROWSER_SEGMENTS = ['chromium-1243', 'chrome-win64', 'chrome.exe'];

/**
 * Writes a pinned-runtime lookalike so the adapter resolves paths without npm or downloads. The
 * lookalike mirrors the pinned registry contract: `chromium.executablePath()` answers from
 * PLAYWRIGHT_BROWSERS_PATH when it is set, and `cli.js install chromium` writes the browser
 * payload under that same directory. `honorBrowsersPath: false` models a registry that resolves
 * from a host-global cache instead, which the runtime must refuse.
 */
async function writeFakePlaywright(
  root,
  {
    exposeLaunch = true,
    executableExists = true,
    installable = true,
    honorBrowsersPath = true,
    globalCache = null,
  } = {},
) {
  const paths = runtimePaths(root);
  const packageRoot = path.join(paths.runtimeRoot, 'node_modules', 'playwright');
  await fsp.mkdir(packageRoot, { recursive: true });
  await fsp.mkdir(paths.logDirectory, { recursive: true });
  await fsp.writeFile(
    paths.packageManifestPath,
    `${JSON.stringify({ name: 'ograf-browser-runtime', private: true, dependencies: { playwright: '1.63.0' } }, null, 2)}\n`,
  );
  const executable = path.join(paths.browsersPath, ...FAKE_BROWSER_SEGMENTS);
  if (executableExists) {
    await fsp.mkdir(path.dirname(executable), { recursive: true });
    await fsp.writeFile(executable, 'stub-browser');
  }
  const fallbackDirectory = globalCache ?? path.join(paths.runtimeRoot, 'host-browser-cache');
  await fsp.writeFile(
    path.join(packageRoot, 'package.json'),
    `${JSON.stringify({ name: 'playwright', version: '1.63.0', main: 'index.js' }, null, 2)}\n`,
  );
  const launchSource = exposeLaunch
    ? `launch: async () => ({
      on: () => {},
      isConnected: () => true,
      version: () => 'fake-chromium',
      close: async () => {},
      newContext: async () => ({
        newPage: async () => ({on: () => {}, goto: async () => {}, reload: async () => {}}),
      }),
    }),`
    : '';
  const browsersDirectorySource = honorBrowsersPath
    ? `process.env.PLAYWRIGHT_BROWSERS_PATH ?? ${JSON.stringify(fallbackDirectory)}`
    : JSON.stringify(fallbackDirectory);
  await fsp.writeFile(
    paths.modulePath,
    [
      "'use strict';",
      "const path = require('node:path');",
      `const browsersDirectory = ${browsersDirectorySource};`,
      `const executable = path.join(browsersDirectory, ${FAKE_BROWSER_SEGMENTS.map((segment) => JSON.stringify(segment)).join(', ')});`,
      'exports.chromium = {',
      '  executablePath: () => executable,',
      launchSource,
      '};',
      '',
    ].join('\n'),
  );
  if (installable) {
    await fsp.writeFile(
      paths.playwrightCliPath,
      [
        "'use strict';",
        "const fsp = require('node:fs');",
        "const path = require('node:path');",
        "if (process.argv[2] !== 'install' || !process.argv[3]) process.exit(2);",
        'const browsersDirectory = process.env.PLAYWRIGHT_BROWSERS_PATH;',
        'if (!browsersDirectory) process.exit(3);',
        `const target = path.join(browsersDirectory, ${FAKE_BROWSER_SEGMENTS.map((segment) => JSON.stringify(segment)).join(', ')});`,
        'fsp.mkdirSync(path.dirname(target), {recursive: true});',
        "fsp.writeFileSync(target, 'stub-browser');",
        'process.stdout.write(`fake chromium installed at ${target}\\n`);',
        '',
      ].join('\n'),
    );
  }
  return { ...paths, packageRoot, executable, fallbackDirectory, cliPath: paths.playwrightCliPath };
}

async function startFakeMcp(workspaceRoot, { editorConnected = false } = {}) {
  const state = { ok: true, editorConnected, workspaceRoot };
  const server = http.createServer((request, response) => {
    if (request.url?.startsWith('/health')) {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify(state));
      return;
    }
    response.statusCode = 404;
    response.end('not found');
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  return {
    port,
    endpoint: `http://127.0.0.1:${port}/mcp`,
    editorUrl: `http://127.0.0.1:${port}/`,
    update(patch) {
      Object.assign(state, patch);
    },
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeIdleConnections();
        server.closeAllConnections();
      }),
  };
}

/** Wait for a spawned child to actually exit so its cwd/file handles are released. */
async function stopChild(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  const closed = new Promise((resolve) => child.once('close', resolve));
  child.kill();
  await Promise.race([closed, delay(5_000)]);
}

async function removeRoot(root) {
  await fsp.rm(root, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
}

function startOwnerWorker(root, endpoint, editorUrl) {
  const child = spawn(
    process.execPath,
    [workerScript, '--projects-root', root, '--endpoint', endpoint, '--editor-url', editorUrl],
    { cwd: root, stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true },
  );
  const output = [];
  child.stdout.on('data', (chunk) => output.push(String(chunk)));
  child.stderr.on('data', (chunk) => output.push(String(chunk)));
  return { child, output };
}

async function waitForFile(file, { timeoutMs = 30_000, describeFailure = () => '' } = {}) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (existsSync(file)) return true;
    await delay(200);
  }
  assert.fail(`Timed out waiting for ${file}. ${describeFailure()}`);
}

describe('projects root resolution', () => {
  it('resolves relative roots against the adapter projects root, never the working directory', async () => {
    const toolsDirectory = path.dirname(fileURLToPath(import.meta.url));
    assert.equal(defaultProjectsRoot(), path.dirname(toolsDirectory));
    assert.equal(defaultProjectsRoot(), path.dirname(path.dirname(workerScript)));
    const resolved = await resolveProjectsRoot('.');
    assert.equal(resolved, await fsp.realpath(defaultProjectsRoot()));
  });

  it('rejects a root that does not exist', async () => {
    const missing = path.join(
      fs.realpathSync.native(os.tmpdir()),
      'ograf-browser-missing-root-0000',
    );
    await assert.rejects(() => resolveProjectsRoot(missing), /does not exist/);
    assert.equal(await workspaceMatches(missing, defaultProjectsRoot()), false);
    assert.equal(await workspaceMatches(undefined, defaultProjectsRoot()), false);
  });
});

describe('pinned browser runtime', () => {
  it('reuses an existing runtime and persists only root-relative facts', async () => {
    const root = await createTemporaryProjectsRoot();
    try {
      const fixture = await writeFakePlaywright(root);
      const runtime = await ensureBrowserRuntime({ projectsRoot: root });
      assert.equal(runtime.projectsRoot, root);
      assert.equal(runtime.playwrightModule, fixture.modulePath);
      assert.equal(runtime.browsersPath, fixture.browsersPath);
      assert.equal(runtime.executable, fixture.executable);
      assert.equal(runtime.installed, false);
      assert.ok(existsSync(runtime.executable), 'the reused browser must live in the runtime tree');

      // Both consumer styles used by the source probes must resolve the returned module.
      const required = createRequire(import.meta.url)(runtime.playwrightModule);
      assert.equal(typeof required.chromium.launch, 'function');
      const imported = await import(pathToFileURL(runtime.playwrightModule).href);
      assert.equal(typeof (imported.chromium ?? imported.default.chromium).launch, 'function');

      const second = await ensureBrowserRuntime({ projectsRoot: root });
      assert.equal(second.installed, false);
      assert.equal(second.executable, fixture.executable);

      const manifest = JSON.parse(await fsp.readFile(fixture.runtimeManifestPath, 'utf8'));
      assert.equal(manifest.playwrightVersion, '1.63.0');
      assert.equal(
        manifest.playwrightModule,
        '.runtime/ograf-browser/node_modules/playwright/index.js',
      );
      assert.equal(
        manifest.browserExecutable.relativeToRoot,
        '.runtime/ograf-browser/browsers/chromium-1243/chrome-win64/chrome.exe',
      );
      assert.equal(manifest.browserExecutable.name, 'chrome.exe');
      assert.equal(
        (await fsp.readFile(fixture.runtimeManifestPath, 'utf8')).includes(root),
        false,
        'the persisted manifest must not pin machine-absolute paths',
      );
    } finally {
      await removeRoot(root);
    }
  });

  it('refuses a module that does not expose chromium.launch()', async () => {
    const root = await createTemporaryProjectsRoot();
    try {
      const fixture = await writeFakePlaywright(root, { exposeLaunch: false });
      await assert.rejects(
        () => ensureBrowserRuntime({ projectsRoot: root }),
        /does not expose chromium\.launch\(\)/,
      );
      assert.ok(existsSync(fixture.modulePath));
    } finally {
      await removeRoot(root);
    }
  });

  it('reports the runtime log directory when the Chromium executable is absent', async () => {
    const root = await createTemporaryProjectsRoot();
    try {
      const fixture = await writeFakePlaywright(root, {
        executableExists: false,
        installable: false,
      });
      const failure = await ensureBrowserRuntime({ projectsRoot: root }).then(
        () => null,
        (error) => error,
      );
      assert.ok(failure, 'a missing Chromium executable must not be reported as ready');
      assert.ok(
        failure.message.includes(fixture.logDirectory),
        'the failure must point at the runtime log directory',
      );
      const logs = await fsp.readdir(fixture.logDirectory);
      assert.ok(
        logs.some((name) => name.startsWith('chromium-install-')),
        `the install attempt must leave a log, found: ${logs.join(', ') || '(none)'}`,
      );
      assert.equal(existsSync(fixture.executable), false);
      assert.equal(existsSync(fixture.runtimeManifestPath), false);
    } finally {
      await removeRoot(root);
    }
  });

  it('installs the browser inside the runtime and keeps it across a projects move', async () => {
    const original = await createTemporaryProjectsRoot();
    const moved = path.join(
      fs.realpathSync.native(os.tmpdir()),
      `ograf-browser-moved-${Date.now()}-${Math.random().toString(16).slice(2)}`,
    );
    const globalCache = await fsp.mkdtemp(
      path.join(fs.realpathSync.native(os.tmpdir()), 'ograf-browser-host-cache-'),
    );
    try {
      const fixture = await writeFakePlaywright(original, { executableExists: false, globalCache });
      const first = await ensureBrowserRuntime({ projectsRoot: original });
      assert.equal(first.installed, true, 'a missing local browser must be installed locally');
      assert.equal(first.browsersPath, fixture.browsersPath);
      assert.equal(first.executable, fixture.executable);
      assert.ok(
        existsSync(first.executable),
        'the install must land under the runtime browsers tree',
      );
      assert.deepEqual(
        await fsp.readdir(globalCache),
        [],
        'no host-global browser cache may be used',
      );
      const manifest = JSON.parse(await fsp.readFile(fixture.runtimeManifestPath, 'utf8'));
      assert.equal(
        manifest.browserExecutable.relativeToRoot,
        '.runtime/ograf-browser/browsers/chromium-1243/chrome-win64/chrome.exe',
      );

      // The whole projects tree moves: the local browser must travel with it and never be fetched again.
      await fsp.rename(original, moved);
      const movedPaths = runtimePaths(moved);
      const installLogs = async () =>
        (await fsp.readdir(movedPaths.logDirectory)).filter((name) =>
          name.startsWith('chromium-install-'),
        ).length;
      const logsBeforeMove = await installLogs();

      const second = await ensureBrowserRuntime({ projectsRoot: moved });
      assert.equal(second.installed, false, 'a moved root must reuse its own local browser');
      assert.equal(second.executable, path.join(movedPaths.browsersPath, ...FAKE_BROWSER_SEGMENTS));
      assert.ok(existsSync(second.executable));
      assert.equal(await installLogs(), logsBeforeMove, 'no reinstall may happen after the move');
      assert.deepEqual(
        await fsp.readdir(globalCache),
        [],
        'no host-global browser cache may be used',
      );

      const movedManifest = JSON.parse(await fsp.readFile(movedPaths.runtimeManifestPath, 'utf8'));
      assert.equal(
        movedManifest.browserExecutable.relativeToRoot,
        '.runtime/ograf-browser/browsers/chromium-1243/chrome-win64/chrome.exe',
      );
      assert.equal(
        (await fsp.readFile(movedPaths.runtimeManifestPath, 'utf8')).includes(moved),
        false,
        'the persisted manifest must not pin machine-absolute paths',
      );
    } finally {
      await removeRoot(original);
      await removeRoot(moved);
      await removeRoot(globalCache);
    }
  });

  it('refuses a browser that resolves outside the runtime-local browsers directory', async () => {
    const root = await createTemporaryProjectsRoot();
    const globalCache = await fsp.mkdtemp(
      path.join(fs.realpathSync.native(os.tmpdir()), 'ograf-browser-host-cache-'),
    );
    try {
      const fixture = await writeFakePlaywright(root, {
        executableExists: false,
        honorBrowsersPath: false,
        globalCache,
      });
      // A host-global browser that really exists must never be adopted or persisted.
      const hostExecutable = path.join(globalCache, ...FAKE_BROWSER_SEGMENTS);
      await fsp.mkdir(path.dirname(hostExecutable), { recursive: true });
      await fsp.writeFile(hostExecutable, 'host-global-browser');

      await assert.rejects(
        () => ensureBrowserRuntime({ projectsRoot: root }),
        /outside the runtime-local browsers directory/,
      );
      assert.equal(existsSync(fixture.runtimeManifestPath), false);
      assert.equal(existsSync(fixture.executable), false);
      assert.equal(await fsp.readFile(hostExecutable, 'utf8'), 'host-global-browser');
    } finally {
      await removeRoot(root);
      await removeRoot(globalCache);
    }
  });
});

describe('editor browser ownership', () => {
  it('refuses a different Studio source even when the projects root matches', async () => {
    const root = await createTemporaryProjectsRoot();
    const mcp = await startFakeMcp(root, { editorConnected: true });
    try {
      const fixture = await writeFakePlaywright(root);
      mcp.update({ sourceRoot: path.join(root, 'old-studio') });
      await assert.rejects(
        () =>
          ensureEditorBrowser({
            projectsRoot: root,
            sourceRoot: path.join(root, 'new-studio'),
            endpoint: mcp.endpoint,
            editorUrl: mcp.editorUrl,
          }),
        /source identity mismatch/,
      );
      assert.equal(existsSync(fixture.workerMetadataPath), false);
    } finally {
      await mcp.close();
      await removeRoot(root);
    }
  });
  it('leaves a connected user editor alone and starts nothing', async () => {
    const root = await createTemporaryProjectsRoot();
    const mcp = await startFakeMcp(root, { editorConnected: true });
    try {
      const fixture = await writeFakePlaywright(root);
      const result = await ensureEditorBrowser({
        projectsRoot: root,
        endpoint: mcp.endpoint,
        editorUrl: mcp.editorUrl,
      });
      assert.equal(result.started, false);
      assert.equal(result.reason, 'editor-already-connected');
      assert.equal(result.workerPid, null);
      assert.equal(result.readiness.editorConnected, true);
      assert.equal(result.playwrightModule, fixture.modulePath);
      assert.equal(existsSync(fixture.workerMetadataPath), false);
      assert.equal(existsSync(fixture.lockPath), false);
    } finally {
      await mcp.close();
      await removeRoot(root);
    }
  });

  it('refuses a mismatched MCP workspace root and an unreachable MCP without starting a browser', async () => {
    const root = await createTemporaryProjectsRoot();
    const otherRoot = await createTemporaryProjectsRoot();
    const mcp = await startFakeMcp(otherRoot);
    try {
      const fixture = await writeFakePlaywright(root);
      await assert.rejects(
        () =>
          ensureEditorBrowser({
            projectsRoot: root,
            endpoint: mcp.endpoint,
            editorUrl: mcp.editorUrl,
          }),
        (error) => {
          assert.ok(error.message.includes(otherRoot), 'the refusal must name the served root');
          assert.ok(error.message.includes(root), 'the refusal must name the expected root');
          return true;
        },
      );
      await mcp.close();
      await assert.rejects(
        () =>
          ensureEditorBrowser({
            projectsRoot: root,
            endpoint: mcp.endpoint,
            editorUrl: mcp.editorUrl,
            readinessTimeoutMs: 1_000,
          }),
        (error) => {
          assert.ok(error.message.includes(mcp.endpoint), 'the failure must name the MCP endpoint');
          assert.ok(
            error.message.includes('/health'),
            'the failure must name the probed health URL',
          );
          return true;
        },
      );
      assert.equal(existsSync(fixture.workerMetadataPath), false);
      assert.equal(existsSync(fixture.lockPath), false);
    } finally {
      await mcp.close().catch(() => {});
      await removeRoot(root);
      await fsp.rm(otherRoot, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
    }
  });

  async function startOwnedWorker({ editorConnected = false } = {}) {
    const root = await createTemporaryProjectsRoot();
    const fixture = await writeFakePlaywright(root);
    const mcp = await startFakeMcp(root, { editorConnected });
    const owner = startOwnerWorker(root, mcp.endpoint, mcp.editorUrl);
    return {
      root,
      fixture,
      mcp,
      owner,
      observer: () => `owner output: ${owner.output.join('').trim()}`,
      cleanup: async () => {
        await stopChild(owner.child);
        await mcp.close();
        await removeRoot(root);
      },
    };
  }

  /** The worker must pass its own pre-connect check before it takes the lock. */
  async function waitForOwnedWorker(ctx) {
    await waitForFile(ctx.fixture.lockPath, {
      timeoutMs: 15_000,
      describeFailure: ctx.observer,
    });
    ctx.mcp.update({ editorConnected: true });
    await waitForFile(ctx.fixture.workerMetadataPath, {
      timeoutMs: 30_000,
      describeFailure: ctx.observer,
    });
  }

  it('never starts a competing worker while an editor is already connected', async () => {
    const root = await createTemporaryProjectsRoot();
    const fixture = await writeFakePlaywright(root);
    const mcp = await startFakeMcp(root, { editorConnected: true });
    try {
      const competing = await run(
        process.execPath,
        [
          workerScript,
          '--projects-root',
          root,
          '--endpoint',
          mcp.endpoint,
          '--editor-url',
          mcp.editorUrl,
        ],
        { cwd: root },
      );
      assert.match(competing.stdout, /"status":"EDITOR_ALREADY_CONNECTED"/);
      assert.equal(existsSync(fixture.lockPath), false);
      assert.equal(existsSync(fixture.workerMetadataPath), false);
    } finally {
      await mcp.close();
      await removeRoot(root);
    }
  });

  it('keeps one owned worker per service pair and refuses a duplicate owner', async () => {
    const ctx = await startOwnedWorker();
    try {
      await waitForOwnedWorker(ctx);
      const metadata = JSON.parse(await fsp.readFile(ctx.fixture.workerMetadataPath, 'utf8'));
      assert.equal(metadata.contract, WORKER_CONTRACT);
      assert.equal(metadata.pid, ctx.owner.child.pid);
      assert.equal(
        metadata.playwrightModule,
        '.runtime/ograf-browser/node_modules/playwright/index.js',
      );
      assert.equal(metadata.logPath, '.runtime/ograf-browser/logs/worker.log');
      assert.equal(
        metadata.browserExecutable.relativeToRoot,
        '.runtime/ograf-browser/browsers/chromium-1243/chrome-win64/chrome.exe',
      );
      assert.equal(
        (await fsp.readFile(ctx.fixture.workerMetadataPath, 'utf8')).includes(ctx.root),
        false,
        'worker metadata must not pin machine-absolute paths',
      );

      // A second worker for the same pair must refuse to become a second owner.
      ctx.mcp.update({ editorConnected: false });
      const duplicate = await run(
        process.execPath,
        [
          workerScript,
          '--projects-root',
          ctx.root,
          '--endpoint',
          ctx.mcp.endpoint,
          '--editor-url',
          ctx.mcp.editorUrl,
        ],
        { cwd: ctx.root },
      );
      assert.match(duplicate.stdout, /"status":"ALREADY_OWNED"/);
      assert.match(duplicate.stdout, new RegExp(`"ownerPid":${ctx.owner.child.pid}`));
      const stillOwner = await readJsonRecord(ctx.fixture.workerMetadataPath);
      assert.equal(stillOwner.pid, ctx.owner.child.pid);
    } finally {
      await ctx.cleanup();
    }
  });

  it('reuses a live owned worker and reports its identity instead of starting a duplicate', async () => {
    const ctx = await startOwnedWorker();
    try {
      await waitForOwnedWorker(ctx);

      // A connected bridge is reported as the owned worker, not as an anonymous editor.
      const connected = await ensureEditorBrowser({
        projectsRoot: ctx.root,
        endpoint: ctx.mcp.endpoint,
        editorUrl: ctx.mcp.editorUrl,
      });
      assert.equal(connected.started, false);
      assert.equal(connected.workerPid, ctx.owner.child.pid);
      assert.equal(connected.logPath, ctx.fixture.workerLogPath);
      assert.equal(connected.readiness.editorConnected, true);

      // With the bridge down but the owner alive, the runtime must wait for that same worker
      // rather than spawning a second one.
      ctx.mcp.update({ editorConnected: false });
      const pending = ensureEditorBrowser({
        projectsRoot: ctx.root,
        endpoint: ctx.mcp.endpoint,
        editorUrl: ctx.mcp.editorUrl,
        readinessTimeoutMs: 20_000,
      });
      await delay(1_000);
      ctx.mcp.update({ editorConnected: true });
      const reused = await pending;
      assert.equal(reused.started, false);
      assert.equal(reused.workerPid, ctx.owner.child.pid);
      assert.equal(reused.logPath, ctx.fixture.workerLogPath);
      assert.equal((await readJsonRecord(ctx.fixture.workerMetadataPath)).pid, ctx.owner.child.pid);

      // A dropped bridge that never returns fails with the owned worker's identity and log
      // instead of silently starting a duplicate.
      ctx.mcp.update({ editorConnected: false });
      await assert.rejects(
        () =>
          ensureEditorBrowser({
            projectsRoot: ctx.root,
            endpoint: ctx.mcp.endpoint,
            editorUrl: ctx.mcp.editorUrl,
            readinessTimeoutMs: 1_500,
          }),
        (error) => {
          assert.match(error.message, new RegExp(`worker=${ctx.owner.child.pid}`));
          assert.ok(error.message.includes(ctx.fixture.workerLogPath));
          return true;
        },
      );
      const finalRecord = await readJsonRecord(ctx.fixture.workerMetadataPath);
      assert.equal(finalRecord.pid, ctx.owner.child.pid);
    } finally {
      await ctx.cleanup();
    }
  });
});

describe('editor bridge lock', () => {
  it('transfers ownership only when the recorded owner is gone or unrelated', async () => {
    const root = await createTemporaryProjectsRoot();
    try {
      const paths = runtimePaths(root);
      await fsp.mkdir(paths.runtimeRoot, { recursive: true });
      const asWorker = { isOwnerProcess: async () => 'worker' };
      const first = await acquireEditorBridgeLock(paths, {
        endpoint: 'http://127.0.0.1:4318/mcp',
        ...asWorker,
      });
      assert.equal(first.status, 'ACQUIRED');

      const held = await acquireEditorBridgeLock(paths, {
        endpoint: 'http://127.0.0.1:4318/mcp',
        ...asWorker,
      });
      assert.equal(held.status, 'ALREADY_OWNED');
      assert.equal(held.record.pid, process.pid);

      const otherService = await acquireEditorBridgeLock(paths, {
        endpoint: 'http://127.0.0.1:4319/mcp',
        ...asWorker,
      });
      assert.equal(otherService.status, 'ACQUIRED');
      assert.equal(otherService.record.pid, process.pid);

      const recycledPid = await acquireEditorBridgeLock(paths, {
        endpoint: 'http://127.0.0.1:4319/mcp',
        isOwnerProcess: async () => 'other',
      });
      assert.equal(recycledPid.status, 'ACQUIRED', 'a recycled pid must not block a new worker');

      assert.equal(await releaseEditorBridgeLock(paths, process.pid + 1), false);
      assert.equal(await releaseEditorBridgeLock(paths), true);
      assert.equal(existsSync(paths.lockPath), false);
      assert.equal(await readJsonRecord(paths.lockPath), null);
    } finally {
      await removeRoot(root);
    }
  });
});
