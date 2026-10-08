// Owned headless editor supervisor for MCP bootstrap sessions.
// Polls the Studio health endpoint and restarts the verified services when the editor bridge has
// fully disconnected. A connected editor (owned worker or the user's visible browser) is never
// touched; only a disconnected bridge triggers recovery. All effects are injectable for tests.

import path from 'node:path';
import { realpathSync } from 'node:fs';
function identity(value) {
  if (typeof value !== 'string') return null;
  let resolved = path.resolve(value);
  try {
    resolved = realpathSync(resolved);
  } catch {}
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved;
}
export function startEditorSupervisor({
  endpoint,
  projectsRoot,
  sourceRoot,
  start,
  intervalMs = 20_000,
  fetchImpl = fetch,
  log = (message) => console.error(message),
} = {}) {
  if (typeof endpoint !== 'string' || endpoint.trim() === '')
    throw new Error('Editor supervisor needs an MCP endpoint.');
  if (typeof start !== 'function') throw new Error('Editor supervisor needs a start function.');
  const healthUrl = new URL(endpoint);
  healthUrl.pathname = '/health';
  healthUrl.search = '';

  let recovering = false;
  const timer = setInterval(async () => {
    if (recovering) return;
    recovering = true;
    try {
      const response = await fetchImpl(healthUrl, { signal: AbortSignal.timeout(5_000) });
      const health = await response.json();
      if (
        (projectsRoot && identity(health.workspaceRoot) !== identity(projectsRoot)) ||
        (sourceRoot && identity(health.sourceRoot) !== identity(sourceRoot))
      )
        throw new Error(
          'MCP identity mismatch; refusing automatic recovery of another workspace/source.',
        );
      if (!health?.editorConnected) {
        log('[ograf] editor bridge disconnected; restarting the owned headless editor worker...');
        await start();
      }
    } catch (error) {
      log(`[ograf] editor supervisor check failed: ${error?.message ?? error}`);
    } finally {
      recovering = false;
    }
  }, intervalMs);
  timer.unref?.();
  return timer;
}
