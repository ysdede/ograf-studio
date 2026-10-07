import { describe, expect, it, vi } from 'vitest';
import type { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { repo } from './kit';
import {
  meetsReadinessThreshold,
  verifiedConnection,
  type VerifiedConnectionDependencies,
} from './live-connection';

const identity = { studioVersion: '0.21.0', sourceDigest: 'current' };
const lock = { ...identity, commit: 'abc', sources: [] };
const goodCaps = {
  editor: {
    connected: true,
    responsive: true,
    certificationReady: true,
    certificationLikelyCause: null,
  },
};

function deps(overrides: Partial<VerifiedConnectionDependencies> = {}) {
  const events: string[] = [];
  const client = {} as Client;
  const close = vi.fn(async () => {
    events.push('close');
  });
  const dependencies: VerifiedConnectionDependencies = {
    currentSource: async () => {
      events.push('source');
      return identity;
    },
    readSourceLock: async () => {
      events.push('lock');
      return lock;
    },
    realpath: async (filePath) => (filePath === repo ? 'N:\\workspace\\ograf-studio' : filePath),
    projectsRoot: async () => repo,
    readHealth: async () => {
      events.push('health');
      return { ok: true, workspaceRoot: 'N:\\workspace\\ograf-studio' };
    },
    connect: async () => {
      events.push('connect');
      return { client, close };
    },
    getCapabilities: async () => {
      events.push('capabilities');
      return goodCaps;
    },
    ...overrides,
  };
  return { dependencies, events, client, close };
}

describe('verified live connection', () => {
  it('checks lock and health identity before opening MCP, then returns the live client', async () => {
    const fixture = deps();
    const result = await verifiedConnection('http://127.0.0.1:4318/mcp', fixture.dependencies);
    expect(fixture.events).toEqual(['source', 'lock', 'health', 'connect', 'capabilities']);
    expect(result.client).toBe(fixture.client);
    expect(result.readiness.workspace.status).toBe('match');
    await result.close();
    expect(fixture.close).toHaveBeenCalledOnce();
  });

  it('never opens MCP when source lock is stale', async () => {
    const connect = vi.fn();
    const fixture = deps({
      readSourceLock: async () => ({ ...lock, sourceDigest: 'old' }),
      connect: connect as unknown as VerifiedConnectionDependencies['connect'],
    });
    await expect(
      verifiedConnection('http://127.0.0.1:4318/mcp', fixture.dependencies),
    ).rejects.toMatchObject({ code: 'stale-source-lock' });
    expect(connect).not.toHaveBeenCalled();
  });

  it('never opens MCP when the endpoint serves another workspace', async () => {
    const connect = vi.fn();
    const fixture = deps({
      readHealth: async () => ({ ok: true, workspaceRoot: 'N:\\other\\workspace' }),
      connect: connect as unknown as VerifiedConnectionDependencies['connect'],
    });
    await expect(
      verifiedConnection('http://127.0.0.1:4318/mcp', fixture.dependencies),
    ).rejects.toMatchObject({ code: 'wrong-workspace' });
    expect(connect).not.toHaveBeenCalled();
  });

  it('closes MCP if the bounded capabilities probe fails', async () => {
    const fixture = deps({
      getCapabilities: async () => {
        throw new Error('timeout');
      },
    });
    await expect(
      verifiedConnection('http://127.0.0.1:4318/mcp', fixture.dependencies),
    ).rejects.toMatchObject({ code: 'invalid-capabilities' });
    expect(fixture.close).toHaveBeenCalledOnce();
  });

  it('applies the requested editor and certification thresholds independently', () => {
    const fixture = deps();
    const report = {
      endpoint: 'http://127.0.0.1:4318/mcp',
      source: { status: 'match' as const, ...identity },
      workspace: { status: 'match' as const, expectedRoot: 'a', endpointRoot: 'a' },
      transport: 'connected' as const,
      editor: {
        connected: true,
        responsive: false,
        certificationReady: false,
        reason: 'tab sleeping',
      },
    };
    expect(meetsReadinessThreshold(report, 'transport')).toBe(true);
    expect(meetsReadinessThreshold(report, 'editor')).toBe(false);
    expect(meetsReadinessThreshold(report, 'certification')).toBe(false);
    expect(fixture.events).toEqual([]);
  });
});
