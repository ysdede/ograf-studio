import { spawn, type ChildProcess } from 'node:child_process';
import { createWriteStream, promises as fs } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { parseNativeProbeArgs } from './native-probe-args';
import { assertProbeScriptArguments } from './probe-script-arguments';
import { parseDesignPackage } from './schema';
import { assertCanonicalChildDirectory, getProjectsRoot } from './project-root';
import { getTotalFrames } from '../../packages/scene-model/src/keyframeTiming';

const STARTUP_TIMEOUT_MS = 60_000;
// The checkout is the source authority; project assets may live in a sibling repository.
const repo = path.resolve(import.meta.dirname, '../..');
const args = process.argv.slice(2);
const mcpPath = process.env.OGRAF_MCP_PATH ?? '/mcp';
if (!['/mcp', '/authoring'].includes(mcpPath))
  throw new Error('OGRAF_MCP_PATH must be /mcp or /authoring.');
let interrupted: NodeJS.Signals | undefined;
const stops = new WeakMap<ChildProcess, Promise<void>>();

function option(name: string): string | undefined {
  const matches = args
    .map((value, index) => (value === name ? index : -1))
    .filter((index) => index >= 0);
  if (matches.length > 1) throw new Error(`Option ${name} may appear only once.`);
  const index = matches[0];
  if (index === undefined) return undefined;
  if (!args[index + 1]) throw new Error(`Option ${name} requires a value.`);
  return args[index + 1]!;
}

function assertLauncherArguments() {
  const valued = new Set([
    '--playwright-module',
    '--executable',
    '--mcp-port',
    '--editor-port',
    '--probe-script',
    '--design',
    '--frames',
    '--expect-transparent',
    '--saved-package',
    '--saved-package-sha256',
    '--retained-report',
    '--retained-report-sha256',
    '--output',
  ]);
  const known = new Set([...valued, '--certify']);
  for (let i = 0; i < args.length; i++) {
    const name = args[i]!;
    if (!known.has(name)) throw new Error(`Unknown option ${name}.`);
    if (name === '--certify') {
      if (args.indexOf(name) !== i) throw new Error('Option --certify may appear only once.');
      continue;
    }
    if (!args[i + 1] || args[i + 1]!.startsWith('--'))
      throw new Error(`Option ${name} requires a value.`);
    i++;
  }
}
function requiredOption(name: string): string {
  const value = option(name);
  if (!value) throw new Error(`Required option ${name}`);
  return value;
}

function portOption(name: string, fallback: number): number {
  const raw = option(name);
  if (raw === undefined) return fallback;
  if (!/^\d+$/.test(raw)) throw new Error(`${name} must be an integer from 1 to 65535.`);
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error(`${name} must be an integer from 1 to 65535.`);
  return port;
}

function nodeChild(args: string[], env: NodeJS.ProcessEnv, label: string, log: string, cwd = repo) {
  const child = spawn(process.execPath, args, {
    cwd,
    env,
    stdio: ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    shell: false,
  });
  const sink = requireWriteStream(log);
  for (const [stream, name] of [
    [child.stdout, 'stdout'],
    [child.stderr, 'stderr'],
  ] as const) {
    stream?.on('data', (chunk: Buffer) => {
      sink.write(`[${new Date().toISOString()}] ${name} ${chunk.toString()}`);
    });
  }
  child.on('error', (error) => sink.write(`\nspawn error: ${error.stack ?? error}\n`));
  child.once('close', (code, signal) => {
    sink.write(`\n[launcher] ${label} closed code=${code} signal=${signal}\n`);
    sink.end();
  });
  return child;
}

function requireWriteStream(file: string) {
  return createWriteStream(file, { flags: 'a' });
}

async function reserve(port: number): Promise<() => Promise<void>> {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(port, '127.0.0.1', () => {
      server.removeAllListeners('error');
      resolve();
    });
  }).catch((error) => {
    const code =
      error && typeof error === 'object' && 'code' in error ? String(error.code) : 'UNKNOWN';
    const reason =
      code === 'EADDRINUSE'
        ? 'already occupied'
        : code === 'EACCES'
          ? 'denied or OS-reserved'
          : 'unavailable';
    throw new Error(`Dedicated port ${port} is ${reason} (error.code=${code}).`, { cause: error });
  });
  return () =>
    new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
}

function closed(child: ChildProcess): Promise<void> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => child.once('close', () => resolve()));
}

async function waitReady(
  child: ChildProcess,
  url: string,
  label: string,
  verify: (response: Response) => Promise<void>,
) {
  const deadline = Date.now() + STARTUP_TIMEOUT_MS;
  let lastError = 'no response';
  while (Date.now() < deadline) {
    if (interrupted) throw new Error(`${label} startup interrupted by ${interrupted}.`);
    if (child.exitCode !== null || child.signalCode !== null)
      throw new Error(
        `${label} exited before readiness (code=${child.exitCode}, signal=${child.signalCode}).`,
      );
    try {
      const response = await fetch(url, { signal: AbortSignal.timeout(1500) });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      await verify(response);
      return;
    } catch (error) {
      lastError = error instanceof Error ? error.message : String(error);
    }
    await delay(250);
  }
  throw new Error(`${label} readiness timed out at ${url}: ${lastError}`);
}

function stopTree(child: ChildProcess, label: string, log: string): Promise<void> {
  const existing = stops.get(child);
  if (existing) return existing;
  const stopping = stopTreeOnce(child, label, log);
  stops.set(child, stopping);
  return stopping;
}

async function stopTreeOnce(child: ChildProcess, label: string, log: string) {
  if (child.exitCode !== null || child.signalCode !== null || child.pid === undefined) return;
  if (process.platform === 'win32') {
    // Each PID here came directly from our shell-free spawn. /T is limited to that owned root.
    await new Promise<void>((resolve) => {
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        resolve();
      };
      const killer = spawn('taskkill.exe', ['/PID', String(child.pid), '/T', '/F'], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
        shell: false,
      });
      const sink = requireWriteStream(log);
      killer.stdout?.on('data', (chunk: Buffer) => sink.write(chunk));
      killer.stderr?.on('data', (chunk: Buffer) => sink.write(chunk));
      killer.once('error', (error) => {
        sink.write(`taskkill error for ${label}: ${error.message}\n`);
        sink.end();
        finish();
      });
      killer.once('close', (code) => {
        sink.write(`[launcher] taskkill ${label} exit=${code}\n`);
        sink.end();
        finish();
      });
    });
  } else {
    child.kill('SIGTERM');
    await Promise.race([closed(child), delay(3000)]);
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
  }
  await Promise.race([closed(child), delay(5000)]);
}

async function assertPortFree(port: number) {
  const release = await reserve(port);
  await release();
}

async function main() {
  assertLauncherArguments();
  const projectRoot = await getProjectsRoot(repo);
  const playwrightModule = path.resolve(requiredOption('--playwright-module'));
  const executable = path.resolve(requiredOption('--executable'));
  const mcpPort = portOption('--mcp-port', 4319);
  const editorPort = portOption('--editor-port', 5174);
  const designArgument = option('--design');
  const requestedFrames = option('--frames');
  const certifyRequested = args.includes('--certify');
  const expectedTransparent = option('--expect-transparent');
  if (expectedTransparent !== undefined && (!designArgument || !certifyRequested))
    throw new Error('--expect-transparent requires --design and --certify.');
  if ((requestedFrames !== undefined || certifyRequested) && designArgument === undefined)
    throw new Error('--frames and --certify require --design.');
  const excludedPorts = new Set<number>([4318, 5173]);
  if ([mcpPort, editorPort].some((port: number) => excludedPorts.has(port)))
    throw new Error('The user service ports 4318 and 5173 are excluded.');
  if (mcpPort === editorPort) throw new Error('MCP and editor ports must be different.');
  await fs.access(path.join(repo, 'apps/mcp-server/src/mcpMain.ts'));
  await fs.access(path.join(repo, 'apps/editor/vite.config.ts'));
  let designPath: string | undefined;
  if (designArgument !== undefined) {
    if (!path.isAbsolute(designArgument) || !designArgument.toLowerCase().endsWith('.json'))
      throw new Error('--design must be an absolute JSON path.');
    const designRoot = await assertCanonicalChildDirectory(
      projectRoot,
      path.join(projectRoot, 'design-workspaces'),
      'Project design-workspaces',
    );
    designPath = await fs.realpath(designArgument);
    const relativeDesign = path.relative(designRoot, designPath);
    if (relativeDesign.startsWith('..') || path.isAbsolute(relativeDesign))
      throw new Error('--design must resolve inside OGRAF_PROJECTS_ROOT/design-workspaces.');
    const stat = await fs.stat(designPath);
    if (!stat.isFile()) throw new Error('--design must name a file.');
    const rawDesign = parseDesignPackage(JSON.parse(await fs.readFile(designPath, 'utf8')));
    const totalFrames = rawDesign.lifecycle?.transitions?.reduce(
      (sum: number, item: any) => sum + item.durationFrames,
      0,
    );
    if (!Number.isSafeInteger(totalFrames) || totalFrames < 0)
      throw new Error('--design does not declare a valid lifecycle duration.');
    const probeArgs = [
      '--design',
      designPath,
      '--mcp',
      'http://127.0.0.1:' + mcpPort + mcpPath,
      '--editor',
      'http://127.0.0.1:' + editorPort,
      '--playwright-module',
      playwrightModule,
      '--executable',
      executable,
      ...(requestedFrames ? ['--frames', requestedFrames] : []),
      ...(certifyRequested ? ['--certify'] : []),
      ...(expectedTransparent !== undefined ? ['--expect-transparent', expectedTransparent] : []),
    ];
    parseNativeProbeArgs(probeArgs, totalFrames);
    if (expectedTransparent !== undefined) {
      const { connection, buildPackage } = await import('./kit');
      const isolated = await connection();
      try {
        const built = await buildPackage(isolated.client, rawDesign);
        const composition = built.project.compositions.find(
          (item: any) => item.id === built.project.mainCompositionId,
        );
        if (!composition) throw new Error('Transparency preflight has no native main composition.');
        const nativeTotal = getTotalFrames(composition);
        if (nativeTotal !== totalFrames)
          throw new Error('Final native lifecycle differs from the declared duration.');
        parseNativeProbeArgs(probeArgs, nativeTotal);
      } finally {
        await isolated.close();
      }
    }
  }
  await fs.access(playwrightModule);
  await fs.access(executable);
  const scriptRoot = await fs.realpath(path.join(repo, 'scripts/design-kit'));
  const probeScript = await fs.realpath(
    path.resolve(
      repo,
      option('--probe-script') ??
        (designPath
          ? 'scripts/design-kit/native-design-probe.ts'
          : 'scripts/design-kit/headless-probe.ts'),
    ),
  );
  const relativeProbe = path.relative(scriptRoot, probeScript);
  if (
    relativeProbe.startsWith('..') ||
    path.isAbsolute(relativeProbe) ||
    !probeScript.endsWith('.ts')
  )
    throw new Error(
      'Probe script must be a TypeScript file inside the repository design-kit scripts.',
    );
  const repoRelativeProbe = path.relative(repo, probeScript).split(path.sep).join('/');
  assertProbeScriptArguments(repoRelativeProbe, args);
  const vite = path.join(repo, 'node_modules/vite/bin/vite.js');
  await fs.access(vite);

  // Hold both sockets during preflight so an occupied port is rejected before any child starts.
  const releaseMcp = await reserve(mcpPort);
  let releaseEditor: (() => Promise<void>) | undefined;
  try {
    releaseEditor = await reserve(editorPort);
  } catch (error) {
    await releaseMcp();
    throw error;
  }

  let logDirectory: string;
  try {
    logDirectory = await fs.mkdtemp(
      path.join(
        os.tmpdir(),
        `ograf-headless-probe-${new Date().toISOString().replace(/[:.]/g, '-')}-`,
      ),
    );
  } catch (error) {
    await releaseMcp();
    await releaseEditor?.();
    throw error;
  }
  const mcpUrl = `http://127.0.0.1:${mcpPort}`;
  const editorUrl = `http://127.0.0.1:${editorPort}`;
  const bridgeUrl = `ws://127.0.0.1:${mcpPort}/editor`;
  const children: Array<{ label: string; child: ChildProcess; log: string }> = [];
  const onSignal = (signal: NodeJS.Signals) => {
    interrupted = signal;
    process.exitCode = signal === 'SIGINT' ? 130 : 143;
    for (const entry of [...children].reverse()) void stopTree(entry.child, entry.label, entry.log);
  };
  const onInterrupt = () => onSignal('SIGINT');
  const onTerminate = () => onSignal('SIGTERM');
  process.once('SIGINT', onInterrupt);
  process.once('SIGTERM', onTerminate);
  const metadata: Record<string, unknown> = {
    startedAt: new Date().toISOString(),
    repo,
    projectRoot,
    ports: { mcp: mcpPort, editor: editorPort },
    endpoints: { mcp: `${mcpUrl}${mcpPath}`, editor: editorUrl, bridge: bridgeUrl },
    scope:
      'A zero exit code means only that the probe process completed; it does not establish visual, runtime, font, or acceptance approval.',
    logs: {},
    processIds: {},
    status: 'RUNNING',
  };
  const metadataPath = path.join(logDirectory, 'launcher.json');
  const writeMetadata = () => fs.writeFile(metadataPath, `${JSON.stringify(metadata, null, 2)}\n`);

  try {
    if (interrupted) throw new Error(`Launcher interrupted by ${interrupted}.`);
    if (!designPath || certifyRequested) {
      // MCP caches this built bundle for export. Build before starting that fresh process.
      const runtimeDirectory = await fs.realpath(path.join(repo, 'packages/ograf-runtime'));
      const buildLog = path.join(logDirectory, 'runtime-build.log');
      const build = nodeChild(
        [vite, 'build'],
        { ...process.env, OGRAF_PROJECTS_ROOT: projectRoot },
        'runtime-build',
        buildLog,
        runtimeDirectory,
      );
      children.push({ label: 'runtime-build', child: build, log: buildLog });
      metadata.logs = { ...(metadata.logs as object), runtimeBuild: buildLog };
      metadata.processIds = { ...(metadata.processIds as object), runtimeBuild: build.pid };
      await writeMetadata();
      await closed(build);
      if (build.exitCode !== 0)
        throw new Error(`Runtime build failed (code=${build.exitCode}, logs: ${buildLog}).`);
      const bundle = await fs.readFile(path.join(runtimeDirectory, 'dist/graphic-runtime.js'));
      metadata.runtimeBuild = {
        path: 'packages/ograf-runtime/dist/graphic-runtime.js',
        sha256: createHash('sha256').update(bundle).digest('hex'),
        bytes: bundle.length,
        completedAt: new Date().toISOString(),
      };
      await writeMetadata();
    }
    const mcpLog = path.join(logDirectory, 'mcp.log');
    await releaseMcp();
    const mcp = nodeChild(
      ['--import', 'tsx', 'apps/mcp-server/src/mcpMain.ts'],
      {
        ...process.env,
        OGRAF_MCP_PORT: String(mcpPort),
        OGRAF_PROJECTS_ROOT: projectRoot,
        OGRAF_WORKSPACE_ROOT: projectRoot,
      },
      'mcp',
      mcpLog,
    );
    children.push({ label: 'mcp', child: mcp, log: mcpLog });
    metadata.logs = { ...(metadata.logs as object), mcp: mcpLog };
    metadata.processIds = { ...(metadata.processIds as object), mcp: mcp.pid };
    await writeMetadata();
    await waitReady(mcp, `${mcpUrl}/health`, 'MCP', async (response) => {
      const health = (await response.json()) as { workspaceRoot?: string };
      if (!health.workspaceRoot || (await fs.realpath(health.workspaceRoot)) !== projectRoot)
        throw new Error(`MCP workspace root mismatch: ${health.workspaceRoot}`);
    });

    const editorLog = path.join(logDirectory, 'vite.log');
    await releaseEditor!();
    const editor = nodeChild(
      [vite, 'apps/editor', '--host', '127.0.0.1', '--port', String(editorPort), '--strictPort'],
      {
        ...process.env,
        OGRAF_PROJECTS_ROOT: projectRoot,
        OGRAF_WORKSPACE_ROOT: projectRoot,
        VITE_OGRAF_AGENT_BRIDGE_URL: bridgeUrl,
      },
      'vite',
      editorLog,
    );
    children.push({ label: 'vite', child: editor, log: editorLog });
    metadata.logs = { ...(metadata.logs as object), vite: editorLog };
    metadata.processIds = { ...(metadata.processIds as object), vite: editor.pid };
    await writeMetadata();
    await waitReady(editor, `${editorUrl}/`, 'Vite editor', async () => {});

    const probeLog = path.join(logDirectory, 'probe.log');
    const probe = nodeChild(
      [
        '--import',
        'tsx',
        probeScript,
        '--mcp',
        `${mcpUrl}${mcpPath}`,
        '--editor',
        editorUrl,
        '--playwright-module',
        playwrightModule,
        '--executable',
        executable,
        ...(designPath ? ['--design', designPath] : []),
        ...(requestedFrames ? ['--frames', requestedFrames] : []),
        ...(certifyRequested ? ['--certify'] : []),
        ...(expectedTransparent !== undefined ? ['--expect-transparent', expectedTransparent] : []),
        ...args.flatMap((value, index) =>
          [
            '--saved-package',
            '--saved-package-sha256',
            '--retained-report',
            '--retained-report-sha256',
            '--output',
          ].includes(value)
            ? [value, args[index + 1]!]
            : [],
        ),
      ],
      {
        ...process.env,
        OGRAF_PROJECTS_ROOT: projectRoot,
        OGRAF_WORKSPACE_ROOT: projectRoot,
        OGRAF_PROBE_LAUNCHER_OWNED: 'true',
        OGRAF_PROBE_LAUNCHER_PID: String(process.pid),
        ...(metadata.runtimeBuild
          ? {
              OGRAF_PROBE_RUNTIME_BUILD_SHA256: String(
                (metadata.runtimeBuild as { sha256: string }).sha256,
              ),
            }
          : {}),
      },
      'probe',
      probeLog,
    );
    children.push({ label: 'probe', child: probe, log: probeLog });
    metadata.logs = { ...(metadata.logs as object), probe: probeLog };
    metadata.processIds = { ...(metadata.processIds as object), probe: probe.pid };
    await writeMetadata();
    await closed(probe);
    if (probe.exitCode !== 0)
      throw new Error(`Headless probe exited with code ${probe.exitCode} (logs: ${probeLog}).`);
    metadata.status = 'PROBE_PROCESS_COMPLETED';
  } catch (error) {
    metadata.status = 'PROBE_FAIL';
    metadata.error = error instanceof Error ? error.message : String(error);
    throw error;
  } finally {
    await releaseMcp().catch(() => {});
    await releaseEditor?.().catch(() => {});
    const cleanupErrors: string[] = [];
    for (const entry of [...children].reverse()) {
      try {
        await stopTree(entry.child, entry.label, entry.log);
        if (entry.child.exitCode === null && entry.child.signalCode === null)
          throw new Error(`${entry.label} process ${entry.child.pid} remains alive.`);
      } catch (error) {
        cleanupErrors.push(error instanceof Error ? error.message : String(error));
      }
    }
    for (const port of [mcpPort, editorPort]) {
      try {
        await assertPortFree(port);
      } catch (error) {
        cleanupErrors.push(`Owned port ${port} remains occupied: ${String(error)}`);
      }
    }
    metadata.cleanup = cleanupErrors.length ? cleanupErrors : 'OWNED_PROCESSES_AND_PORTS_CLOSED';
    metadata.finishedAt = new Date().toISOString();
    if (cleanupErrors.length) metadata.status = 'CLEANUP_FAIL';
    process.off('SIGINT', onInterrupt);
    process.off('SIGTERM', onTerminate);
    await writeMetadata();
    console.log(
      JSON.stringify({
        status: metadata.status,
        logDirectory,
        processIds: metadata.processIds,
        cleanup: metadata.cleanup,
      }),
    );
    if (cleanupErrors.length) process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.stack : String(error));
  process.exitCode = 1;
});
