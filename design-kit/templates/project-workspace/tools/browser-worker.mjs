#!/usr/bin/env node
// Owned, persistent headless editor browser.
//
// Started detached by tools/browser-runtime.mjs `ensureEditorBrowser`; it loads the live Studio
// editor URL in a headless Chromium so the editor document attaches itself to the local MCP
// authoring bridge (ws://<endpoint host>/editor). It stays resident so later MCP tools keep a
// connected editor, and it exits only on signal, page loss, or readiness failure.
//
// It never touches a user editor session: when an editor is already connected, the runtime
// returns early and this worker is not started.
import fsp from 'node:fs/promises';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { pathToFileURL } from 'node:url';
import {
  DEFAULT_EDITOR_URL,
  DEFAULT_ENDPOINT,
  DEFAULT_READINESS_TIMEOUT_MS,
  WORKER_CONTRACT,
  acquireEditorBridgeLock,
  ensureBrowserRuntime,
  readMcpHealth,
  releaseEditorBridgeLock,
  resolveProjectsRoot,
  rootRelativePath,
  runtimePaths,
} from './browser-runtime.mjs';

const HEALTH_POLL_MS = 500;
const SUPERVISION_INTERVAL_MS = 15_000;

function option(name, fallback) {
  const index = process.argv.indexOf(name);
  if (index < 0) return fallback;
  const value = process.argv[index + 1];
  if (!value) throw new Error(`Option ${name} requires a value.`);
  return value;
}

function assertLoopback(endpoint, editorUrl) {
  for (const [label, value, requireHttp] of [
    ['--endpoint', endpoint, false],
    ['--editor-url', editorUrl, true],
  ]) {
    const url = new URL(value);
    if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
      throw new Error(`${label} must be a loopback URL, received ${value}`);
    if (requireHttp && url.protocol !== 'http:' && url.protocol !== 'https:')
      throw new Error(`${label} must be an http(s) URL, received ${value}`);
  }
}

async function main() {
  const endpoint = option('--endpoint', DEFAULT_ENDPOINT);
  const editorUrl = option('--editor-url', DEFAULT_EDITOR_URL);
  const readinessTimeoutMs = Number(
    option('--readiness-timeout-ms', String(DEFAULT_READINESS_TIMEOUT_MS)),
  );
  assertLoopback(endpoint, editorUrl);
  const root = await resolveProjectsRoot(option('--projects-root'));
  const paths = runtimePaths(root);
  await fsp.mkdir(paths.logDirectory, { recursive: true });
  // This dedicated process imports the pinned Playwright module itself; keep its registry scoped
  // to the runtime-local browsers directory even when the worker is started by hand.
  process.env.PLAYWRIGHT_BROWSERS_PATH = paths.browsersPath;
  const log = (message) => console.log(`[${new Date().toISOString()}] ${message}`);

  // The MCP bridge holds a single editor socket, so a worker must never displace a user editor
  // session that is already connected.
  const existing = await readMcpHealth(endpoint);
  if (existing.reachable && existing.editorConnected) {
    log(`an editor is already connected to ${endpoint}; not starting a competing browser.`);
    console.log(
      JSON.stringify({
        status: 'EDITOR_ALREADY_CONNECTED',
        worker: WORKER_CONTRACT,
        endpoint,
        editorUrl,
      }),
    );
    return 0;
  }

  const lock = await acquireEditorBridgeLock(paths, { endpoint, editorUrl });
  if (lock.status !== 'ACQUIRED') {
    log(`another owned worker (pid ${lock.record?.pid ?? 'unknown'}) already owns ${endpoint}.`);
    console.log(
      JSON.stringify({
        status: 'ALREADY_OWNED',
        worker: WORKER_CONTRACT,
        ownerPid: lock.record?.pid ?? null,
        endpoint,
        editorUrl,
      }),
    );
    return 0;
  }
  log(`lock acquired (pid ${process.pid}) for ${endpoint} / ${editorUrl}`);

  let browser;
  let timer;
  let released = false;
  const cleanup = async (code) => {
    if (released) return;
    released = true;
    clearInterval(timer);
    timer = undefined;
    try {
      if (browser?.isConnected()) await browser.close();
    } catch {}
    await releaseEditorBridgeLock(paths, process.pid).catch(() => {});
    await fsp.rm(paths.workerMetadataPath, { force: true }).catch(() => {});
    log(`worker exiting (${code}).`);
  };
  const shutdown = (code) => {
    if (released) return;
    void cleanup(code).finally(() => process.exit(code));
  };
  process.once('SIGINT', () => shutdown(0));
  process.once('SIGTERM', () => shutdown(0));

  const runtime = await ensureBrowserRuntime({ projectsRoot: root });
  const playwrightPackage = await import(pathToFileURL(runtime.playwrightModule).href);
  const chromium = playwrightPackage?.chromium ?? playwrightPackage?.default?.chromium;
  browser = await chromium.launch({
    headless: true,
    executablePath: runtime.executable,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  browser.on('disconnected', () => {
    log('browser disconnected; exiting so the runtime can start a fresh owned worker.');
    shutdown(4);
  });
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const page = await context.newPage();
  page.on('pageerror', (error) => log(`editor page error: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') log(`editor console error: ${message.text()}`);
  });
  page.on('close', () => {
    log('editor page closed; exiting.');
    shutdown(4);
  });
  await page.goto(editorUrl, { waitUntil: 'domcontentloaded', timeout: 60_000 });

  const startedAt = new Date().toISOString();
  const deadline = Date.now() + readinessTimeoutMs;
  let lastObservation = 'no observation';
  let ready = false;
  while (Date.now() < deadline) {
    const health = await readMcpHealth(endpoint);
    if (health.reachable && health.editorConnected) {
      ready = true;
      break;
    }
    lastObservation = health.reachable
      ? `${health.url} editorConnected:false`
      : `${health.url} ${health.error}`;
    await delay(HEALTH_POLL_MS);
  }
  if (!ready) {
    log(`editor bridge did not connect within ${readinessTimeoutMs}ms; last ${lastObservation}`);
    await cleanup('readiness-timeout');
    return 3;
  }

  const metadata = {
    contract: WORKER_CONTRACT,
    pid: process.pid,
    endpoint,
    editorUrl,
    playwrightVersion: runtime.version,
    chromiumRevision: runtime.chromiumRevision,
    playwrightModule: rootRelativePath(root, runtime.playwrightModule),
    browserExecutable: {
      name: path.basename(runtime.executable),
      relativeToRoot: rootRelativePath(root, runtime.executable),
    },
    logPath: rootRelativePath(root, paths.workerLogPath),
    startedAt,
    readyAt: new Date().toISOString(),
    browserVersion: browser.version(),
  };
  await fsp.writeFile(paths.workerMetadataPath, `${JSON.stringify(metadata, null, 2)}\n`);
  log(`editor bridge connected; browser ${metadata.browserVersion}`);

  let disconnectedSamples = 0;
  let reloading = false;
  timer = setInterval(async () => {
    if (released || reloading) return;
    const health = await readMcpHealth(endpoint);
    if (health.reachable && health.editorConnected) {
      if (disconnectedSamples) log('editor bridge reconnected.');
      disconnectedSamples = 0;
      return;
    }
    disconnectedSamples += 1;
    log(
      `editor bridge not connected (sample ${disconnectedSamples}): ` +
        (health.reachable ? `${health.url} editorConnected:false` : health.error),
    );
    if (disconnectedSamples >= 3) {
      disconnectedSamples = 0;
      reloading = true;
      try {
        log('reloading the owned editor page to restore the bridge.');
        await page.reload({ waitUntil: 'domcontentloaded', timeout: 60_000 });
      } catch (error) {
        log(`editor page reload failed: ${error instanceof Error ? error.message : String(error)}`);
      } finally {
        reloading = false;
      }
    }
  }, SUPERVISION_INTERVAL_MS);
  return 0;
}

main()
  .then((code) => {
    if (code !== 0) process.exitCode = code;
  })
  .catch((error) => {
    console.error(error instanceof Error ? (error.stack ?? error.message) : String(error));
    process.exitCode = 1;
  });
