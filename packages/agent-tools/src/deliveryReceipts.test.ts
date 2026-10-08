import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, type Project } from '@ograf-editor/scene-model';
import {
  createOGrafToolRecords,
  deliverySceneIdentity,
  type AgentToolRecord,
  type AuthoringWorkspacePort,
  type EditorBridgePort,
} from './index';

const TINY_PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+XcJR8QAAAABJRU5ErkJggg==';
const sha = (bytes: string | Uint8Array) => createHash('sha256').update(bytes).digest('hex');

const temporaryDirectories: string[] = [];

async function temporaryRoot(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-delivery-'));
  temporaryDirectories.push(root);
  return root;
}

afterEach(async () => {
  await Promise.all(
    temporaryDirectories
      .splice(0)
      .map((directory) => fs.rm(directory, { recursive: true, force: true })),
  );
});

function fakeWorkspace(root: string, project: Project, revision = 4): AuthoringWorkspacePort {
  const session = {
    id: 'editor',
    revision,
    snapshot: () => ({
      sessionId: 'editor',
      revision,
      project,
      validation: { valid: true, errors: [] },
    }),
  };
  return {
    root,
    list: () => [],
    get: () => session,
    create: () => session,
    delete: () => undefined,
    open: async () => session,
    resolveAllowedPath: (input: string) =>
      path.isAbsolute(input) ? input : path.resolve(root, input),
  } as unknown as AuthoringWorkspacePort;
}

function fakeBridge(): EditorBridgePort {
  return {
    health: {
      connected: true,
      responsive: true,
      latencyMs: 1,
      lastHeartbeat: null,
      likelyCause: null,
      certificationReady: true,
      certificationLikelyCause: null,
    },
    certify: async () => ({ valid: true, checks: [], errors: [] }),
    capture: async () => ({
      mimeType: 'image/png',
      data: TINY_PNG,
      width: 1,
      height: 1,
      originalWidth: 1,
      originalHeight: 1,
      resolvedFonts: [],
      url: 'http://127.0.0.1/captures/test',
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    }),
    renderStrip: async () => {
      throw new Error('renderStrip is not used by the delivery contract.');
    },
    measureText: async () => {
      throw new Error('measureText is not used by the delivery contract.');
    },
    presentProposal: () => undefined,
  };
}

function tool(records: AgentToolRecord[], name: string): AgentToolRecord {
  const found = records.find((record) => record.name === name);
  if (!found) throw new Error(`Missing tool record: ${name}`);
  return found;
}

interface DeliveryArtifactReceipt {
  path: string;
  kind: string;
  sha256: string;
  bytes: number;
}

interface DeliveryReceipt {
  sessionId: string;
  revision: number;
  profile?: string;
  sceneIdentity: { algorithm: string; sha256: string; scope: string };
  artifacts: DeliveryArtifactReceipt[];
}

interface DeliveryResult {
  deliveryReceipt: DeliveryReceipt;
  [key: string]: unknown;
}

async function invoke(
  records: AgentToolRecord[],
  name: string,
  args: Record<string, unknown>,
): Promise<DeliveryResult> {
  // The handler contract returns an untyped tool envelope; the receipt shape is what this test owns.
  const result = (await tool(records, name).handler(args)) as {
    structuredContent: DeliveryResult;
  };
  return result.structuredContent;
}

describe('delivery tool revision and identity contract', () => {
  it('rejects certify, save and export when the expected revision drifted, without writes', async () => {
    const root = await temporaryRoot();
    const records = createOGrafToolRecords(fakeWorkspace(root, createProject()), fakeBridge());
    const stale = { sessionId: 'editor', expectedRevision: 3 };

    await expect(
      invoke(records, 'ograf_certify_project', { ...stale, profile: 'dual' }),
    ).rejects.toThrow(/Revision conflict: expected 3, current revision is 4/);
    await expect(
      invoke(records, 'ograf_save_project', {
        ...stale,
        path: 'master.ogs',
        confirm: true,
        thumbnailFrame: 0,
      }),
    ).rejects.toThrow(/Revision conflict/);
    await expect(
      invoke(records, 'ograf_export_package', {
        ...stale,
        path: 'pack.ograf.zip',
        confirm: true,
        profile: 'dual',
        thumbnailFrame: 0,
      }),
    ).rejects.toThrow(/Revision conflict/);

    await expect(fs.stat(path.join(root, 'master.ogs'))).rejects.toThrow();
    await expect(fs.stat(path.join(root, 'pack.ograf.zip'))).rejects.toThrow();
  });

  it('binds certify, save and export to one scene identity and exact output bytes', async () => {
    const root = await temporaryRoot();
    const records = createOGrafToolRecords(fakeWorkspace(root, createProject()), fakeBridge());

    const certification = await invoke(records, 'ograf_certify_project', {
      sessionId: 'editor',
      expectedRevision: 4,
      profile: 'dual',
    });
    const saved = await invoke(records, 'ograf_save_project', {
      sessionId: 'editor',
      expectedRevision: 4,
      path: 'master.ogs',
      confirm: true,
      thumbnailFrame: 0,
    });
    const exported = await invoke(records, 'ograf_export_package', {
      sessionId: 'editor',
      expectedRevision: 4,
      path: 'pack.ograf.zip',
      confirm: true,
      profile: 'dual',
      thumbnailFrame: 0,
    });

    const receipts = [certification, saved, exported].map((result) => result.deliveryReceipt);
    for (const receipt of receipts) expect(receipt.revision).toBe(4);
    expect(new Set(receipts.map((receipt) => receipt.sceneIdentity.sha256)).size).toBe(1);
    expect(receipts[0]!.sceneIdentity.algorithm).toBe('sha256');

    const masterBytes = await fs.readFile(path.join(root, 'master.ogs'));
    const masterArtifact = saved.deliveryReceipt.artifacts.find(
      (artifact) => artifact.kind === 'editable-master',
    );
    expect(masterArtifact).toMatchObject({
      sha256: sha(masterBytes),
      bytes: masterBytes.length,
    });

    const zipBytes = await fs.readFile(path.join(root, 'pack.ograf.zip'));
    const exportArtifact = exported.deliveryReceipt.artifacts.find(
      (artifact) => artifact.kind === 'Studio-exported-package',
    );
    expect(exportArtifact).toMatchObject({
      sha256: sha(zipBytes),
      bytes: zipBytes.length,
    });
  });

  it('excludes delivery-only thumbnail metadata from the shared scene identity', () => {
    const project = createProject();
    expect(deliverySceneIdentity({ ...project, thumbnailFrame: 0 }).sha256).toBe(
      deliverySceneIdentity({ ...project, thumbnailFrame: 12 }).sha256,
    );
    const changed: Project = structuredClone(project);
    changed.name = 'Another scene';
    expect(deliverySceneIdentity(changed).sha256).not.toBe(deliverySceneIdentity(project).sha256);
  });
});
