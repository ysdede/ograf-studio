export type SourceIdentity = {
  studioVersion: string;
  sourceDigest: string;
};

export type SourceLock = SourceIdentity & Record<string, unknown>;

export type EditorHealth = {
  connected: boolean;
  responsive: boolean;
  certificationReady: boolean;
  certificationLikelyCause?: string | null;
};

export type WorkspaceHealth = {
  ok: true;
  workspaceRoot: string;
  editorConnected?: boolean;
};

export type ReadinessReport = {
  endpoint: string;
  source: {
    status: 'match';
    studioVersion: string;
    sourceDigest: string;
  };
  workspace: {
    status: 'match';
    expectedRoot: string;
    endpointRoot: string;
  };
  transport: 'connected';
  editor: {
    connected: boolean;
    responsive: boolean;
    certificationReady: boolean;
    reason: string | null;
  };
};

export class WorkspaceDiagnosticError extends Error {
  constructor(
    message: string,
    readonly code:
      | 'unsupported-endpoint'
      | 'stale-source-lock'
      | 'unknown-workspace'
      | 'wrong-workspace'
      | 'invalid-health'
      | 'invalid-capabilities',
  ) {
    super(message);
    this.name = 'WorkspaceDiagnosticError';
  }
}

export type DiagnosticDependencies = {
  realpath(path: string): Promise<string>;
  readHealth(healthUrl: URL): Promise<unknown>;
  readCapabilities(mcpUrl: URL): Promise<unknown>;
};

export function localMcpEndpoint(raw: string): { mcpUrl: URL; healthUrl: URL } {
  let mcpUrl: URL;
  try {
    mcpUrl = new URL(raw);
  } catch {
    throw new WorkspaceDiagnosticError(
      'MCP endpoint must be an absolute URL.',
      'unsupported-endpoint',
    );
  }
  if (
    !['http:', 'https:'].includes(mcpUrl.protocol) ||
    !['localhost', '127.0.0.1', '[::1]'].includes(mcpUrl.hostname) ||
    mcpUrl.pathname !== '/mcp' ||
    mcpUrl.username ||
    mcpUrl.password ||
    mcpUrl.search !== '' ||
    mcpUrl.hash !== ''
  ) {
    throw new WorkspaceDiagnosticError(
      'Only a loopback Studio MCP endpoint at /mcp without credentials, query parameters, or fragments is supported; remote or unknown endpoints cannot prove workspace identity.',
      'unsupported-endpoint',
    );
  }
  const healthUrl = new URL(mcpUrl);
  healthUrl.pathname = '/health';
  healthUrl.search = '';
  healthUrl.hash = '';
  return { mcpUrl, healthUrl };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function parseHealth(value: unknown): WorkspaceHealth {
  if (
    !isRecord(value) ||
    value.ok !== true ||
    typeof value.workspaceRoot !== 'string' ||
    value.workspaceRoot.trim() === ''
  ) {
    throw new WorkspaceDiagnosticError(
      'The endpoint health response did not identify a workspace root; endpoint identity is unknown.',
      'unknown-workspace',
    );
  }
  return value as WorkspaceHealth;
}

function parseCapabilities(value: unknown): EditorHealth {
  if (!isRecord(value) || !isRecord(value.editor)) {
    throw new WorkspaceDiagnosticError(
      'MCP capabilities did not include the editor health object; connectivity or readiness is unknown.',
      'invalid-capabilities',
    );
  }
  const editor = value.editor;
  if (
    typeof editor.connected !== 'boolean' ||
    typeof editor.responsive !== 'boolean' ||
    typeof editor.certificationReady !== 'boolean'
  ) {
    throw new WorkspaceDiagnosticError(
      'MCP capabilities returned an incomplete editor health object.',
      'invalid-capabilities',
    );
  }
  if (
    (editor.responsive && !editor.connected) ||
    (editor.certificationReady && (!editor.connected || !editor.responsive))
  ) {
    throw new WorkspaceDiagnosticError(
      'MCP capabilities returned contradictory editor readiness flags.',
      'invalid-capabilities',
    );
  }
  return editor as EditorHealth;
}

/**
 * Read-only readiness probe. The source identity and lock are supplied by the caller's
 * existing kit/sourceIdentity implementation; this helper intentionally does not reproduce it.
 */
export async function diagnoseConnectedWorkspace(input: {
  endpoint: string;
  expectedWorkspaceRoot: string;
  currentSource: SourceIdentity;
  sourceLock: SourceLock;
  dependencies: DiagnosticDependencies;
  /** Filesystem path comparison semantics; defaults to the current host platform. */
  pathPlatform?: 'win32' | 'posix';
}): Promise<ReadinessReport> {
  const { mcpUrl, healthUrl } = localMcpEndpoint(input.endpoint);
  const { currentSource, sourceLock } = input;
  if (
    currentSource.studioVersion !== sourceLock.studioVersion ||
    currentSource.sourceDigest !== sourceLock.sourceDigest
  ) {
    throw new WorkspaceDiagnosticError(
      `Design-kit source lock is stale (current ${currentSource.studioVersion}/${currentSource.sourceDigest.slice(0, 12)}, locked ${sourceLock.studioVersion}/${sourceLock.sourceDigest.slice(0, 12)}); regenerate and review the contract before connecting.`,
      'stale-source-lock',
    );
  }

  let healthResponse: unknown;
  try {
    healthResponse = await input.dependencies.readHealth(healthUrl);
  } catch (error) {
    if (error instanceof WorkspaceDiagnosticError) throw error;
    throw new WorkspaceDiagnosticError(
      `Could not read ${healthUrl}; verify that the intended local Studio server is running. ${error instanceof Error ? error.message : String(error)}`,
      'invalid-health',
    );
  }
  const health = parseHealth(healthResponse);
  let expectedRoot: string;
  let endpointRoot: string;
  try {
    [expectedRoot, endpointRoot] = await Promise.all([
      input.dependencies.realpath(input.expectedWorkspaceRoot),
      input.dependencies.realpath(health.workspaceRoot),
    ]);
  } catch {
    throw new WorkspaceDiagnosticError(
      `Could not resolve both workspace roots (expected "${input.expectedWorkspaceRoot}", endpoint reported "${health.workspaceRoot}"); endpoint workspace identity is unknown.`,
      'unknown-workspace',
    );
  }
  const pathPlatform = input.pathPlatform ?? (process.platform === 'win32' ? 'win32' : 'posix');
  const rootsMatch =
    pathPlatform === 'win32'
      ? expectedRoot.toLocaleLowerCase('en-US') === endpointRoot.toLocaleLowerCase('en-US')
      : expectedRoot === endpointRoot;
  if (!rootsMatch) {
    throw new WorkspaceDiagnosticError(
      `Connected MCP endpoint belongs to "${endpointRoot}", but this kit targets "${expectedRoot}". Use the matching workspace endpoint.`,
      'wrong-workspace',
    );
  }

  let capabilityResponse: unknown;
  try {
    capabilityResponse = await input.dependencies.readCapabilities(mcpUrl);
  } catch (error) {
    if (error instanceof WorkspaceDiagnosticError) throw error;
    throw new WorkspaceDiagnosticError(
      `The workspace health route matched, but MCP capabilities could not be read from ${mcpUrl}. ${error instanceof Error ? error.message : String(error)}`,
      'invalid-capabilities',
    );
  }
  const editor = parseCapabilities(capabilityResponse);
  return {
    endpoint: mcpUrl.toString(),
    source: {
      status: 'match',
      studioVersion: currentSource.studioVersion,
      sourceDigest: currentSource.sourceDigest,
    },
    workspace: { status: 'match', expectedRoot, endpointRoot },
    transport: 'connected',
    editor: {
      connected: editor.connected,
      responsive: editor.responsive,
      certificationReady: editor.certificationReady,
      reason: editor.certificationLikelyCause ?? null,
    },
  };
}

/** Default read-only HTTP facts adapter. SDK-specific MCP capability access stays with the caller. */
export const httpHealthReader = async (url: URL): Promise<unknown> => {
  const response = await fetch(url, {
    method: 'GET',
    redirect: 'error',
    signal: AbortSignal.timeout(5_000),
  });
  if (!response.ok) {
    throw new WorkspaceDiagnosticError(
      `Health endpoint returned HTTP ${response.status}; workspace identity could not be verified.`,
      'invalid-health',
    );
  }
  return response.json();
};
