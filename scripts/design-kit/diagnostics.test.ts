import { describe, expect, it, vi } from 'vitest';
import {
  diagnoseConnectedWorkspace,
  WorkspaceDiagnosticError,
  type DiagnosticDependencies,
} from './diagnostics';

const source = { studioVersion: '0.21.0', sourceDigest: 'digest-current' };
const lock = { ...source, commit: 'abc', sources: [] };
const endpoint = 'http://127.0.0.1:4318/mcp';

function dependencies(overrides: Partial<DiagnosticDependencies> = {}): DiagnosticDependencies {
  return {
    realpath: async (path) => path.replaceAll('/', '\\').toLocaleLowerCase(),
    readHealth: async () => ({ ok: true, workspaceRoot: 'N:/work/ograf' }),
    readCapabilities: async () => ({
      editor: {
        connected: true,
        responsive: true,
        certificationReady: true,
        certificationLikelyCause: null,
      },
    }),
    ...overrides,
  };
}

const run = (
  options: {
    endpoint?: string;
    currentSource?: typeof source;
    sourceLock?: typeof lock;
    dependencies?: DiagnosticDependencies;
    pathPlatform?: 'win32' | 'posix';
    expectedWorkspaceRoot?: string;
  } = {},
) =>
  diagnoseConnectedWorkspace({
    endpoint: options.endpoint ?? endpoint,
    expectedWorkspaceRoot: options.expectedWorkspaceRoot ?? 'N:/work/ograf',
    currentSource: options.currentSource ?? source,
    sourceLock: options.sourceLock ?? lock,
    dependencies: options.dependencies ?? dependencies(),
    ...(options.pathPlatform ? { pathPlatform: options.pathPlatform } : {}),
  });

describe('connected workspace diagnostics', () => {
  it('reports matching source, endpoint workspace, MCP transport and browser readiness separately', async () => {
    const report = await run();
    expect(report).toMatchObject({
      source: { status: 'match', studioVersion: '0.21.0', sourceDigest: 'digest-current' },
      workspace: { status: 'match' },
      transport: 'connected',
      editor: { connected: true, responsive: true, certificationReady: true, reason: null },
    });
  });

  it('rejects stale source version or content before probing a service', async () => {
    const readHealth = vi.fn();
    await expect(
      run({
        currentSource: { studioVersion: '0.22.0', sourceDigest: 'digest-current' },
        dependencies: dependencies({ readHealth }),
      }),
    ).rejects.toMatchObject({
      code: 'stale-source-lock',
    } satisfies Partial<WorkspaceDiagnosticError>);
    expect(readHealth).not.toHaveBeenCalled();
  });

  it('rejects a responsive endpoint rooted in another workspace', async () => {
    await expect(
      run({
        dependencies: dependencies({
          readHealth: async () => ({ ok: true, workspaceRoot: 'N:/other/studio' }),
        }),
      }),
    ).rejects.toMatchObject({ code: 'wrong-workspace' });
  });

  it('rejects remote and unrecognized endpoint URLs', async () => {
    await expect(run({ endpoint: 'https://studio.example/mcp' })).rejects.toMatchObject({
      code: 'unsupported-endpoint',
    });
    await expect(run({ endpoint: 'http://127.0.0.1:4318/other' })).rejects.toMatchObject({
      code: 'unsupported-endpoint',
    });
  });

  it('rejects endpoint query strings, fragments, and credentials without echoing secrets', async () => {
    for (const url of [
      'http://127.0.0.1:4318/mcp?session=secret',
      'http://127.0.0.1:4318/mcp#fragment',
      'http://user:password@127.0.0.1:4318/mcp',
    ]) {
      const error = await run({ endpoint: url }).catch((value: unknown) => value);
      expect(error).toMatchObject({ code: 'unsupported-endpoint' });
      expect((error as Error).message).not.toMatch(/secret|password/);
    }
  });

  it('uses host path case rules and preserves case-sensitive distinctions on POSIX', async () => {
    const pathDependencies = dependencies({
      readHealth: async () => ({ ok: true, workspaceRoot: 'N:/WORK/OGRAF' }),
      realpath: async (path) => (path === 'N:/work/ograf' ? '/Work/OGraf' : '/work/ograf'),
    });
    await expect(
      run({ dependencies: pathDependencies, pathPlatform: 'posix' }),
    ).rejects.toMatchObject({
      code: 'wrong-workspace',
    });
    await expect(
      run({ dependencies: pathDependencies, pathPlatform: 'win32' }),
    ).resolves.toMatchObject({
      workspace: { status: 'match' },
    });
  });

  it('reports connected but unresponsive and uncertifiable editor as unready', async () => {
    const report = await run({
      dependencies: dependencies({
        readCapabilities: async () => ({
          editor: {
            connected: true,
            responsive: false,
            certificationReady: false,
            certificationLikelyCause: 'The editor is not responsive.',
          },
        }),
      }),
    });
    expect(report.transport).toBe('connected');
    expect(report.editor).toEqual({
      connected: true,
      responsive: false,
      certificationReady: false,
      reason: 'The editor is not responsive.',
    });
  });

  it('fails closed when health cannot prove the real workspace root', async () => {
    await expect(
      run({
        dependencies: dependencies({
          readHealth: async () => ({ ok: true }),
        }),
      }),
    ).rejects.toMatchObject({ code: 'unknown-workspace' });
  });

  it('fails closed if external workspace paths cannot be resolved on this host', async () => {
    await expect(
      run({
        dependencies: dependencies({
          realpath: async () => {
            throw new Error('missing');
          },
        }),
      }),
    ).rejects.toMatchObject({ code: 'unknown-workspace' });
  });

  it.each([
    { connected: false, responsive: true, certificationReady: false },
    { connected: false, responsive: false, certificationReady: true },
    { connected: true, responsive: false, certificationReady: true },
  ])('rejects contradictory editor health flags %#', async (editor) => {
    await expect(
      run({
        dependencies: dependencies({ readCapabilities: async () => ({ editor }) }),
      }),
    ).rejects.toMatchObject({ code: 'invalid-capabilities' });
  });
});
