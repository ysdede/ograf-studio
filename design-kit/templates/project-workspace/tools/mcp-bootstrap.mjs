import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { startEditorSupervisor } from './editor-supervisor.mjs';
import { resolveContext, inspectFiles } from './workspace-context.mjs';

// stdout is reserved for MCP JSON-RPC. All onboarding output goes to stderr.
const projectsRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const binding = resolveContext(projectsRoot);
const checks = inspectFiles(binding);
if (checks.status !== 'FILES_READY') throw new Error(`Source not ready: ${JSON.stringify(checks)}`);
const sourceRoot = binding.studioSource;
const requireSource = createRequire(path.join(sourceRoot, 'package.json'));
const load = (name) => import(pathToFileURL(requireSource.resolve(name)).href);

async function runStart() {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [path.join(projectsRoot, 'tools/ograf.mjs'), 'start'], {
      cwd: projectsRoot,
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    });
    child.stdout.pipe(process.stderr, { end: false });
    child.stderr.pipe(process.stderr, { end: false });
    child.once('error', reject);
    child.once('exit', (code, signal) =>
      code === 0 ? resolve() : reject(new Error(`OGraf startup failed (${signal ?? code}).`)),
    );
  });
}

try {
  await runStart();
  // Supervisor: keep the owned headless editor worker alive for the life of this MCP session.
  // A connected editor (owned worker or the user's visible browser) is never touched.
  const supervisor = startEditorSupervisor({
    endpoint: binding.endpoint,
    projectsRoot,
    sourceRoot,
    start: runStart,
  });
  const [
    { Client },
    { StreamableHTTPClientTransport },
    { Server },
    { StdioServerTransport },
    schemas,
  ] = await Promise.all([
    load('@modelcontextprotocol/sdk/client/index.js'),
    load('@modelcontextprotocol/sdk/client/streamableHttp.js'),
    load('@modelcontextprotocol/sdk/server/index.js'),
    load('@modelcontextprotocol/sdk/server/stdio.js'),
    load('@modelcontextprotocol/sdk/types.js'),
  ]);
  const client = new Client({ name: 'ograf-workspace-bootstrap', version: '1.0.0' });
  await client.connect(new StreamableHTTPClientTransport(new URL(binding.endpoint)));
  const server = new Server(
    { name: 'ograf-workspace-bootstrap', version: '1.0.0' },
    { capabilities: { tools: {} } },
  );
  server.setRequestHandler(schemas.ListToolsRequestSchema, (request) =>
    client.listTools(request.params),
  );
  server.setRequestHandler(schemas.CallToolRequestSchema, (request, extra) =>
    client.callTool(request.params, undefined, { signal: extra.signal, timeout: 300000 }),
  );
  let closing = false;
  async function close() {
    if (closing) return;
    closing = true;
    clearInterval(supervisor);
    await Promise.allSettled([client.close(), server.close()]);
  }
  server.onclose = () => {
    void close();
  };
  process.once('SIGINT', () => {
    void close().finally(() => process.exit(0));
  });
  process.once('SIGTERM', () => {
    void close().finally(() => process.exit(0));
  });
  await server.connect(new StdioServerTransport());
} catch (error) {
  console.error(error.stack ?? error);
  process.exitCode = 1;
}
