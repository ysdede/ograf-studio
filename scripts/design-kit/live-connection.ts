import fs from 'node:fs/promises';
import path from 'node:path';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { call, connection, kitDirectory, repo, sourceIdentity } from './kit';
import { getProjectsRoot } from './project-root';
import {
  diagnoseConnectedWorkspace,
  httpHealthReader,
  type ReadinessReport,
  type SourceIdentity,
  type SourceLock,
} from './diagnostics';

export const DEFAULT_MCP_ENDPOINT = 'http://127.0.0.1:4318/mcp';
const CAPABILITY_TIMEOUT_MS = 5_000;

export type ReadinessThreshold = 'transport' | 'editor' | 'certification';
type OpenConnection = Awaited<ReturnType<typeof connection>>;

export type VerifiedConnectionDependencies = {
  currentSource(): Promise<SourceIdentity>;
  readSourceLock(): Promise<SourceLock>;
  realpath(filePath: string): Promise<string>;
  projectsRoot(): Promise<string>;
  readHealth: typeof httpHealthReader;
  connect(endpoint: string): Promise<OpenConnection>;
  getCapabilities(client: Client): Promise<unknown>;
};

const defaultDependencies: VerifiedConnectionDependencies = {
  currentSource: sourceIdentity,
  readSourceLock: async () =>
    JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'generated/source-lock.json'), 'utf8'),
    ) as SourceLock,
  realpath: fs.realpath,
  projectsRoot: () => getProjectsRoot(repo),
  readHealth: httpHealthReader,
  connect: (endpoint) =>
    connection(endpoint, {
      timeout: CAPABILITY_TIMEOUT_MS,
      maxTotalTimeout: CAPABILITY_TIMEOUT_MS,
    }),
  getCapabilities: (client) =>
    call(
      client,
      'get_capabilities',
      { sections: ['editor'] },
      { timeout: CAPABILITY_TIMEOUT_MS, maxTotalTimeout: CAPABILITY_TIMEOUT_MS },
    ),
};

export function meetsReadinessThreshold(
  report: ReadinessReport,
  threshold: ReadinessThreshold,
): boolean {
  if (threshold === 'transport') return report.transport === 'connected';
  if (threshold === 'editor') return report.editor.connected && report.editor.responsive;
  return report.editor.certificationReady;
}

/** Performs local source/workspace preflight before opening an MCP client. */
export async function verifiedConnection(
  endpoint = DEFAULT_MCP_ENDPOINT,
  dependencies: VerifiedConnectionDependencies = defaultDependencies,
): Promise<{ client: Client; close(): Promise<void>; readiness: ReadinessReport }> {
  const currentSource = await dependencies.currentSource();
  const sourceLock = await dependencies.readSourceLock();
  let open: OpenConnection | undefined;
  try {
    const readiness = await diagnoseConnectedWorkspace({
      endpoint,
      expectedWorkspaceRoot: await dependencies.projectsRoot(),
      currentSource,
      sourceLock,
      dependencies: {
        realpath: dependencies.realpath,
        readHealth: dependencies.readHealth,
        readCapabilities: async () => {
          open = await dependencies.connect(endpoint);
          return dependencies.getCapabilities(open.client);
        },
      },
    });
    if (!open) throw new Error('Verified MCP connection was not initialized.');
    return { client: open.client, close: open.close, readiness };
  } catch (error) {
    if (open) await open.close().catch(() => undefined);
    throw error;
  }
}
