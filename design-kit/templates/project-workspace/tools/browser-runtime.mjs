// Shared browser adapter for the OGraf personal-project tools.
//
// Owns two things and nothing else:
//   1. The pinned Playwright package + Chromium under <projectsRoot>/.runtime/ograf-browser
//      (provisioned with the local Node/npm only when missing).
//   2. The persistent, owned headless "editor browser worker" that keeps the live Studio
//      editor attached to the local MCP authoring session, so MCP tools can use the bridge.
//
// Invariants:
//   * A user editor session that is already connected is never overridden.
//   * A live owned worker is reused; rapid/parallel calls must not create duplicates.
//   * No process is ever killed here, and no absolute machine path is persisted as a pin.
//   * No readiness is fabricated: every readiness claim comes from MCP /health.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { setTimeout as delay } from 'node:timers/promises';

export const PLAYWRIGHT_VERSION = '1.63.0';
export const RUNTIME_CONTRACT = 'ograf-browser-runtime/v1';
export const WORKER_CONTRACT = 'ograf-editor-browser-worker/v1';
export const LOCK_CONTRACT = 'ograf-editor-bridge-lock/v1';
export const WORKER_FILENAME = 'browser-worker.mjs';
export const DEFAULT_ENDPOINT = 'http://127.0.0.1:4318/mcp';
export const DEFAULT_EDITOR_URL = 'http://127.0.0.1:5173/';
export const DEFAULT_READINESS_TIMEOUT_MS = 120_000;
const HEALTH_TIMEOUT_MS = 2_000;
const HEALTH_POLL_MS = 500;
const LOG_TAIL_BYTES = 4_000;

const toolsDirectory = path.dirname(fileURLToPath(import.meta.url));

/** The projects root is this tools directory's parent; cwd is never trusted. */
export function defaultProjectsRoot() {
  return path.dirname(toolsDirectory);
}

export async function resolveProjectsRoot(projectsRoot) {
  const requested =
    typeof projectsRoot === 'string' && projectsRoot.trim() ? projectsRoot.trim() : '.';
  // Relative values resolve against the projects root that owns this adapter, never against cwd.
  const candidate = path.isAbsolute(requested)
    ? requested
    : path.resolve(defaultProjectsRoot(), requested);
  let real;
  try {
    real = await fsp.realpath(candidate);
  } catch {
    throw new Error(`Projects root does not exist or cannot be resolved: ${candidate}`);
  }
  if (!(await fsp.stat(real)).isDirectory())
    throw new Error(`Projects root must be a directory: ${candidate}`);
  return real;
}

export function runtimePaths(projectsRoot) {
  const root = path.resolve(projectsRoot);
  const runtimeRoot = path.join(root, '.runtime', 'ograf-browser');
  const logDirectory = path.join(runtimeRoot, 'logs');
  return {
    projectsRoot: root,
    runtimeRoot,
    // Browser payloads live inside the runtime so the whole projects tree stays movable.
    browsersPath: path.join(runtimeRoot, 'browsers'),
    logDirectory,
    packageManifestPath: path.join(runtimeRoot, 'package.json'),
    runtimeManifestPath: path.join(runtimeRoot, 'runtime.json'),
    modulePath: path.join(runtimeRoot, 'node_modules', 'playwright', 'index.js'),
    playwrightCliPath: path.join(runtimeRoot, 'node_modules', 'playwright', 'cli.js'),
    workerScriptPath: path.join(toolsDirectory, WORKER_FILENAME),
    workerLogPath: path.join(logDirectory, 'worker.log'),
    workerMetadataPath: path.join(runtimeRoot, 'editor-worker.json'),
    lockPath: path.join(runtimeRoot, 'editor-bridge.lock'),
  };
}

export function healthUrl(endpoint) {
  const url = new URL(endpoint);
  return new URL('/health', url.origin).href;
}

export async function readMcpHealth(endpoint, { timeoutMs = HEALTH_TIMEOUT_MS } = {}) {
  const url = healthUrl(endpoint);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    if (!response.ok) return { url, reachable: false, error: `HTTP ${response.status}` };
    const payload = await response.json();
    return {
      url,
      reachable: true,
      ok: payload?.ok === true,
      editorConnected: payload?.editorConnected === true,
      workspaceRoot: typeof payload?.workspaceRoot === 'string' ? payload.workspaceRoot : null,
      sourceRoot: typeof payload?.sourceRoot === 'string' ? payload.sourceRoot : null,
    };
  } catch (error) {
    return { url, reachable: false, error: error instanceof Error ? error.message : String(error) };
  }
}

export async function workspaceMatches(mcpWorkspaceRoot, projectsRoot) {
  if (!mcpWorkspaceRoot) return false;
  const normalize = (value) => {
    const resolved = path.resolve(value);
    return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
  };
  try {
    const [left, right] = await Promise.all([
      fsp.realpath(mcpWorkspaceRoot),
      fsp.realpath(projectsRoot),
    ]);
    return normalize(left) === normalize(right);
  } catch {
    return normalize(mcpWorkspaceRoot) === normalize(projectsRoot);
  }
}

/**
 * Resolve the pinned Playwright module and its Chromium executable, provisioning only what is
 * missing. Returns execution-time paths; the persisted manifest holds root-relative facts only.
 */
export async function ensureBrowserRuntime({ projectsRoot } = {}) {
  const root = await resolveProjectsRoot(projectsRoot);
  const paths = runtimePaths(root);
  let installed = false;
  let installLog = null;
  await fsp.mkdir(paths.logDirectory, { recursive: true });

  if (!isFile(paths.modulePath)) {
    installLog = await installPlaywrightPackage(paths);
    installed = true;
  }

  const resolved = resolvePinnedChromium({
    modulePath: paths.modulePath,
    browsersPath: paths.browsersPath,
  });
  if (!resolved.hasLaunch || !resolved.hasExecutablePath || !resolved.executablePath)
    throw new Error(
      `Pinned Playwright module ${paths.modulePath} does not expose chromium.launch()/chromium.executablePath(). ` +
        `Delete ${paths.runtimeRoot} and retry to reprovision it.`,
    );

  let executable = path.resolve(resolved.executablePath);
  if (!isFile(executable)) {
    installLog = await installChromiumBrowser(paths);
    installed = true;
    const reinstalled = resolvePinnedChromium({
      modulePath: paths.modulePath,
      browsersPath: paths.browsersPath,
    });
    if (!reinstalled.executablePath)
      throw new Error(
        `Playwright stopped reporting a Chromium executable after installing it. Inspect ${installLog}.`,
      );
    executable = path.resolve(reinstalled.executablePath);
    if (!isFile(executable))
      throw new Error(
        `Playwright reported ${executable} after installing Chromium, but no executable exists there. Inspect ${installLog}.`,
      );
  }

  // A browser that resolves anywhere else means the pinned registry ignored the runtime scope;
  // accepting it would silently reintroduce a machine-global cache dependency.
  if (!isWithinDirectory(paths.browsersPath, executable))
    throw new Error(
      `Pinned Playwright resolved ${executable}, outside the runtime-local browsers directory ` +
        `${paths.browsersPath}. Delete ${paths.runtimeRoot} and retry to reprovision it locally.`,
    );

  const chromiumRevision = path.basename(path.dirname(path.dirname(executable)));
  await pruneAbsoluteRegistrations(paths);
  await writeRuntimeManifest(paths, {
    playwrightVersion: PLAYWRIGHT_VERSION,
    chromiumRevision,
    relativeModule: rootRelativePath(paths.projectsRoot, paths.modulePath),
    browserExecutable: {
      name: path.basename(executable),
      relativeToRoot: rootRelativePath(paths.projectsRoot, executable),
    },
  });

  return {
    projectsRoot: root,
    runtimeRoot: paths.runtimeRoot,
    browsersPath: paths.browsersPath,
    playwrightModule: paths.modulePath,
    playwrightPackage: paths.runtimeRoot,
    executable,
    version: PLAYWRIGHT_VERSION,
    chromiumRevision,
    installed,
    installLog,
  };
}

/**
 * Ensure the live MCP editor session has a connected browser. Never overrides a connected user
 * editor, never creates a duplicate owned worker, and reports only observed /health readiness.
 */
export async function ensureEditorBrowser({
  projectsRoot,
  sourceRoot,
  endpoint = DEFAULT_ENDPOINT,
  editorUrl = DEFAULT_EDITOR_URL,
  readinessTimeoutMs = DEFAULT_READINESS_TIMEOUT_MS,
} = {}) {
  const root = await resolveProjectsRoot(projectsRoot);
  const paths = runtimePaths(root);
  if (!isFile(paths.workerScriptPath))
    throw new Error(`Owned browser worker is missing: ${paths.workerScriptPath}`);
  const runtime = await ensureBrowserRuntime({ projectsRoot: root });
  const base = {
    projectsRoot: root,
    sourceRoot: sourceRoot ? path.resolve(sourceRoot) : null,
    endpoint,
    editorUrl,
    playwrightModule: runtime.playwrightModule,
    executable: runtime.executable,
    playwrightVersion: runtime.version,
    chromiumRevision: runtime.chromiumRevision,
    runtimeRoot: runtime.runtimeRoot,
    started: false,
    workerPid: null,
    logPath: null,
  };

  const health = await readMcpHealth(endpoint);
  if (!health.reachable)
    throw new Error(
      `MCP health for ${endpoint} is not reachable at ${health.url} (${health.error}). ` +
        'Start the verified Studio services with tools/start-studio.ps1 first.',
    );
  if (!health.ok)
    throw new Error(
      `MCP health at ${health.url} did not report ok:true. Refusing to attach a browser.`,
    );
  if (!(await workspaceMatches(health.workspaceRoot, root)))
    throw new Error(
      `MCP at ${endpoint} serves workspace ${health.workspaceRoot ?? '(unknown)'} instead of ${root}. ` +
        'Run tools/start-studio.ps1 -RestartMcp to switch the identified Studio server.',
    );
  const mcpHealth = {
    url: health.url,
    ok: health.ok,
    editorConnected: health.editorConnected,
    workspaceRoot: health.workspaceRoot,
  };
  if (sourceRoot && !(await workspaceMatches(health.sourceRoot, sourceRoot)))
    throw new Error(
      `MCP source identity mismatch: ${health.sourceRoot ?? '(unknown)'} instead of ${sourceRoot}.`,
    );

  const recorded = await readJsonRecord(paths.workerMetadataPath);
  const recordedOwner =
    belongsToService(recorded, endpoint, editorUrl) && (await ownedWorkerIsLive(recorded))
      ? recorded
      : null;

  if (health.editorConnected)
    // A connected editor is left untouched. When it is our own worker it is reported so callers
    // can identify the owner; a user editor is reported as an unowned connection.
    return {
      ...base,
      started: false,
      reason: 'editor-already-connected',
      ownedWorker: recordedOwner?.pid ?? null,
      workerPid: recordedOwner?.pid ?? null,
      logPath: recordedOwner ? resolveRecordedLog(paths, recordedOwner.logPath) : null,
      mcpHealth,
      readiness: { mcp: 'ready', editor: 'ready', editorConnected: true },
    };

  let ownerPid = recordedOwner?.pid ?? null;
  let ownerLog = recordedOwner ? resolveRecordedLog(paths, recordedOwner.logPath) : null;
  if (belongsToService(recorded, endpoint, editorUrl) && !recordedOwner) {
    // Stale record for this service pair (dead process or a recycled pid owned by something
    // else). No process is killed.
    await fsp.rm(paths.workerMetadataPath, { force: true });
  }

  let spawnedPid = null;
  let waited;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (ownerPid === null) {
      const child = spawnWorkerProcess({ root, paths, endpoint, editorUrl, readinessTimeoutMs });
      spawnedPid = child.pid ?? null;
      ownerLog = paths.workerLogPath;
    }
    waited = await waitForEditorConnection({
      endpoint,
      timeoutMs: readinessTimeoutMs,
      ownedPid: ownerPid ?? spawnedPid,
      paths,
      spawnedPid,
    });
    if (waited.connected) break;
    // A spawned worker that exits early usually lost the lock to a worker which then exited or
    // released it (cleanup window). Retry once with a fresh worker instead of failing.
    if (attempt > 0 || spawnedPid === null || pidAlive(spawnedPid)) break;
    const record = await readJsonRecord(paths.workerMetadataPath);
    if (belongsToService(record, endpoint, editorUrl) && (await ownedWorkerIsLive(record))) {
      ownerPid = record.pid;
      ownerLog = resolveRecordedLog(paths, record.logPath);
      spawnedPid = null;
    } else {
      ownerPid = null;
      spawnedPid = null;
    }
  }
  if (!waited?.connected) {
    const finalRecord = await readJsonRecord(paths.workerMetadataPath);
    throw new Error(
      `The owned headless editor browser did not connect to the MCP authoring session at ${endpoint} ` +
        `within ${Math.round(readinessTimeoutMs / 1000)}s. ` +
        `worker=${finalRecord?.pid ?? ownerPid ?? spawnedPid ?? 'unknown'}; log=${ownerLog ?? paths.workerLogPath}; ` +
        `lastHealth=${waited?.lastHealth ?? 'no observation'}; ${waited?.detail ?? ''}`,
    );
  }

  const finalRecord = await readJsonRecord(paths.workerMetadataPath);
  const ownedPid = finalRecord?.pid ?? ownerPid ?? null;
  return {
    ...base,
    started: spawnedPid !== null && ownedPid === spawnedPid,
    ownedWorker: ownedPid,
    workerPid: ownedPid,
    logPath: ownerLog ?? paths.workerLogPath,
    mcpHealth: { ...mcpHealth, editorConnected: true },
    readiness: { mcp: 'ready', editor: 'ready', editorConnected: true },
  };
}

function spawnWorkerProcess({ root, paths, endpoint, editorUrl, readinessTimeoutMs }) {
  const handle = fs.openSync(paths.workerLogPath, 'a');
  try {
    const child = spawn(
      process.execPath,
      [
        paths.workerScriptPath,
        '--projects-root',
        root,
        '--endpoint',
        endpoint,
        '--editor-url',
        editorUrl,
        '--readiness-timeout-ms',
        String(readinessTimeoutMs),
      ],
      {
        cwd: root,
        detached: true,
        windowsHide: true,
        stdio: ['ignore', handle, handle],
        env: {
          ...process.env,
          OGRAF_BROWSER_WORKER: '1',
          [BROWSERS_PATH_VARIABLE]: paths.browsersPath,
        },
      },
    );
    child.unref();
    return child;
  } finally {
    fs.closeSync(handle);
  }
}

async function waitForEditorConnection({ endpoint, timeoutMs, ownedPid, paths, spawnedPid }) {
  const deadline = Date.now() + timeoutMs;
  let lastHealth = 'no response';
  let detail = null;
  let spawnPidExited = false;
  while (Date.now() < deadline) {
    const health = await readMcpHealth(endpoint);
    if (health.reachable && health.editorConnected)
      return { connected: true, lastHealth: `${health.url} editorConnected:true` };
    lastHealth = health.reachable
      ? `${health.url} editorConnected:false`
      : `${health.url} ${health.error}`;
    if (spawnedPid && !spawnPidExited && !pidAlive(spawnedPid)) {
      spawnPidExited = true;
      const record = await readJsonRecord(paths.workerMetadataPath);
      const otherOwner =
        record && record.pid !== spawnedPid ? await ownedWorkerIsLive(record) : false;
      if (!otherOwner)
        return {
          connected: false,
          lastHealth,
          detail: `The spawned worker ${spawnedPid} exited before connecting. ${await tailLog(paths.workerLogPath)}`,
        };
      detail = `The spawned worker ${spawnedPid} exited because worker ${record.pid} already owns the bridge.`;
    }
    await delay(HEALTH_POLL_MS);
  }
  const owned = ownedPid ? (pidAlive(ownedPid) ? 'alive' : 'not running') : 'unknown';
  return {
    connected: false,
    lastHealth,
    detail: `owned worker ${ownedPid ?? 'unknown'} is ${owned}.${detail ? ` ${detail}` : ''} ${await tailLog(paths.workerLogPath)}`,
  };
}

export async function readJsonRecord(metadataPath) {
  try {
    const raw = await fsp.readFile(metadataPath, 'utf8');
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

function belongsToService(record, endpoint, editorUrl) {
  return Boolean(record && record.endpoint === endpoint && record.editorUrl === editorUrl);
}

export function resolveRecordedLog(paths, recorded) {
  if (typeof recorded !== 'string' || !recorded) return paths.workerLogPath;
  return path.resolve(paths.projectsRoot, recorded);
}

export async function ownedWorkerIsLive(record, { isOwnerProcess = isOwnedWorkerProcess } = {}) {
  if (!record || !Number.isInteger(record.pid) || record.pid <= 0) return false;
  if (!pidAlive(record.pid)) return false;
  const identity = await isOwnerProcess(record.pid);
  // 'other' means the pid was recycled by an unrelated process; unknown keeps the conservative
  // "do not spawn a duplicate" stance because nothing here ever terminates a process.
  return identity !== 'other';
}

export function pidAlive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

export async function isOwnedWorkerProcess(pid) {
  if (process.platform !== 'win32') {
    try {
      const cmdline = await fsp.readFile(`/proc/${pid}/cmdline`, 'utf8');
      return cmdline.includes(WORKER_FILENAME) ? 'worker' : 'other';
    } catch {
      return null;
    }
  }
  try {
    const result = spawnSync(
      'powershell.exe',
      [
        '-NoLogo',
        '-NoProfile',
        '-NonInteractive',
        '-Command',
        `(Get-CimInstance Win32_Process -Filter "ProcessId=${Number(pid)}").CommandLine`,
      ],
      { encoding: 'utf8', timeout: 10_000, windowsHide: true },
    );
    if (result.error || result.status !== 0) return null;
    const commandLine = String(result.stdout ?? '').trim();
    if (!commandLine) return null;
    return commandLine.includes(WORKER_FILENAME) ? 'worker' : 'other';
  } catch {
    return null;
  }
}

/** One owned worker per (endpoint, editorUrl) pair; losers exit with ALREADY_OWNED. */
export async function acquireEditorBridgeLock(
  paths,
  {
    endpoint = DEFAULT_ENDPOINT,
    editorUrl = DEFAULT_EDITOR_URL,
    pid = process.pid,
    isOwnerProcess,
  } = {},
) {
  const record = {
    contract: LOCK_CONTRACT,
    pid,
    endpoint,
    editorUrl,
    acquiredAt: new Date().toISOString(),
  };
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const handle = await fsp.open(paths.lockPath, 'wx');
      try {
        await handle.writeFile(`${JSON.stringify(record, null, 2)}\n`);
      } finally {
        await handle.close();
      }
      return { status: 'ACQUIRED', record };
    } catch (error) {
      if (error?.code !== 'EEXIST') throw error;
    }
    const existing = await readJsonRecord(paths.lockPath);
    if (belongsToService(existing, endpoint, editorUrl)) {
      const live = await ownedWorkerIsLive(existing, isOwnerProcess ? { isOwnerProcess } : {});
      if (live) return { status: 'ALREADY_OWNED', record: existing };
    }
    await fsp.rm(paths.lockPath, { force: true });
  }
  const contended = await readJsonRecord(paths.lockPath);
  return { status: 'ALREADY_OWNED', record: contended ?? record };
}

export async function releaseEditorBridgeLock(paths, pid) {
  const existing = await readJsonRecord(paths.lockPath);
  if (!existing || (pid !== undefined && existing.pid !== pid)) return false;
  await fsp.rm(paths.lockPath, { force: true });
  return true;
}

export async function tailLog(logPath, { maxBytes = LOG_TAIL_BYTES } = {}) {
  try {
    const handle = await fsp.open(logPath, 'r');
    try {
      const { size } = await handle.stat();
      const length = Math.min(size, maxBytes);
      if (length <= 0) return 'log is empty.';
      const buffer = Buffer.alloc(length);
      await handle.read(buffer, 0, length, size - length);
      return `log tail: ${buffer.toString('utf8').trim().split('\n').slice(-12).join(' | ')}`;
    } finally {
      await handle.close();
    }
  } catch (error) {
    return `log unavailable (${error?.code ?? error}).`;
  }
}

function isFile(candidate) {
  try {
    return fs.statSync(candidate).isFile();
  } catch {
    return false;
  }
}

const BROWSERS_PATH_VARIABLE = 'PLAYWRIGHT_BROWSERS_PATH';
const RESOLVER_TIMEOUT_MS = 120_000;

/** Every Playwright invocation shares one scope: the runtime-local browsers directory. */
function browserEnvironment(browsersPath) {
  return { ...process.env, [BROWSERS_PATH_VARIABLE]: browsersPath };
}

/**
 * Resolve `chromium.executablePath()` in a short-lived Node process whose browsers directory is
 * scoped to this runtime. Playwright fixes its registry directory while a module is first
 * imported, so resolving out-of-process both keeps another root's cache from being pinned here
 * and avoids mutating this process's environment.
 */
function resolvePinnedChromium({ modulePath, browsersPath }) {
  const source = [
    'const imported = await import(process.argv[1]);',
    'const chromium = imported.chromium ?? imported.default?.chromium;',
    'const hasLaunch = Boolean(chromium) && typeof chromium.launch === "function";',
    'const hasExecutablePath = Boolean(chromium) && typeof chromium.executablePath === "function";',
    'process.stdout.write(JSON.stringify({',
    '  hasLaunch,',
    '  hasExecutablePath,',
    '  executablePath: hasExecutablePath ? String(chromium.executablePath()) : null,',
    '}));',
  ].join('\n');
  const result = spawnSync(
    process.execPath,
    ['--input-type=module', '--eval', source, pathToFileURL(modulePath).href],
    {
      env: browserEnvironment(browsersPath),
      encoding: 'utf8',
      timeout: RESOLVER_TIMEOUT_MS,
      windowsHide: true,
    },
  );
  const stdout = String(result.stdout ?? '').trim();
  if (result.error || result.status !== 0 || !stdout)
    throw new Error(
      `Resolving the pinned Playwright browser from ${modulePath} under ${browsersPath} failed ` +
        `(exit ${result.status ?? result.error?.code ?? 'spawn-error'}). ` +
        `${String(result.stderr ?? '')
          .trim()
          .split('\n')
          .slice(-4)
          .join(' | ')}`,
    );
  let payload;
  try {
    payload = JSON.parse(stdout);
  } catch {
    throw new Error(
      `Resolving the pinned Playwright browser from ${modulePath} produced unreadable output: ${stdout.slice(0, 200)}`,
    );
  }
  return payload;
}

/** True when target resolves inside directory (case-insensitively on Windows). */
function isWithinDirectory(directory, target) {
  const relative = path.relative(directory, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return false;
  const normalized = process.platform === 'win32' ? relative.toLowerCase() : relative;
  return !normalized.split(path.sep).includes('..');
}

/** Root-relative, forward-slash path, or null when the target lives outside the projects root. */
export function rootRelativePath(root, target) {
  const relative = path.relative(root, target);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join('/');
}

/**
 * Playwright records absolute `browsers/.links/<hash>` entries pointing at the installing package
 * directory. That bookkeeping is not needed to launch the pinned executable, and keeping it would
 * leave machine-absolute paths inside the supposedly portable runtime, so drop it after provisioning.
 */
async function pruneAbsoluteRegistrations(paths) {
  const links = path.join(paths.browsersPath, '.links');
  try {
    const entries = await fsp.readdir(links);
    for (const entry of entries) {
      const recorded = (await fsp.readFile(path.join(links, entry), 'utf8')).trim();
      if (recorded && path.isAbsolute(recorded))
        await fsp.rm(path.join(links, entry), { force: true });
    }
    if (!(await fsp.readdir(links)).length) await fsp.rm(links, { recursive: true, force: true });
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error;
  }
}

async function writeRuntimeManifest(paths, fields) {
  const manifest = {
    contract: RUNTIME_CONTRACT,
    playwrightVersion: fields.playwrightVersion,
    chromiumRevision: fields.chromiumRevision,
    playwrightModule: fields.relativeModule,
    browserExecutable: fields.browserExecutable,
    updatedAt: new Date().toISOString(),
  };
  await fsp.writeFile(paths.runtimeManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
}

function timestamp() {
  return new Date().toISOString().replace(/[:.]/g, '-');
}

async function installPlaywrightPackage(paths) {
  await fsp.mkdir(paths.runtimeRoot, { recursive: true });
  const manifest = {
    name: 'ograf-browser-runtime',
    private: true,
    version: '0.0.0',
    description: 'Pinned Playwright runtime provisioned by tools/browser-runtime.mjs.',
    dependencies: { playwright: PLAYWRIGHT_VERSION },
  };
  await fsp.writeFile(paths.packageManifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  const logPath = path.join(paths.logDirectory, `npm-install-${timestamp()}.log`);
  const result = runNodeTool(
    npmInvocation(['install', '--no-audit', '--no-fund', '--loglevel=error']),
    {
      cwd: paths.runtimeRoot,
      logPath,
      env: browserEnvironment(paths.browsersPath),
    },
  );
  if (result.status !== 0 || !isFile(paths.modulePath))
    throw new Error(
      `Installing pinned Playwright ${PLAYWRIGHT_VERSION} failed (exit ${result.status ?? 'spawn-error'}). ` +
        `Log: ${logPath}. ${await tailLog(logPath)}`,
    );
  return logPath;
}

async function installChromiumBrowser(paths) {
  const logPath = path.join(paths.logDirectory, `chromium-install-${timestamp()}.log`);
  const result = runNodeTool(
    { command: process.execPath, args: [paths.playwrightCliPath, 'install', 'chromium'] },
    { cwd: paths.runtimeRoot, logPath, env: browserEnvironment(paths.browsersPath) },
  );
  if (result.status !== 0)
    throw new Error(
      `Installing the Chromium browser for Playwright ${PLAYWRIGHT_VERSION} failed (exit ${result.status ?? 'spawn-error'}). ` +
        `Log: ${logPath}. ${await tailLog(logPath)}`,
    );
  return logPath;
}

function npmInvocation(args) {
  const cli = [
    path.join(path.dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    process.env.APPDATA
      ? path.join(process.env.APPDATA, 'npm', 'node_modules', 'npm', 'bin', 'npm-cli.js')
      : null,
  ].find((candidate) => candidate && isFile(candidate));
  if (cli) return { command: process.execPath, args: [cli, ...args] };
  if (process.platform === 'win32')
    return {
      command: process.env.ComSpec ?? 'cmd.exe',
      args: ['/d', '/s', '/c', ['npm.cmd', ...args].map((value) => `"${value}"`).join(' ')],
    };
  return { command: 'npm', args };
}

function runNodeTool({ command, args }, { cwd, logPath, env = process.env }) {
  const handle = fs.openSync(logPath, 'a');
  try {
    return spawnSync(command, args, {
      cwd,
      stdio: ['ignore', handle, handle],
      windowsHide: true,
      shell: false,
      env,
    });
  } finally {
    fs.closeSync(handle);
  }
}
