import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { parseDesignPackage } from './schema';
import { checkAcceptanceLedger } from './acceptance-ledger';
import { createDesignWorkspace, writeDraftMigration } from './workspace';

const roots: string[] = [];
const source = { studioVersion: '0.22.0', sourceDigest: 'a'.repeat(64), provenance: 'git-worktree', sources: [], commit: 'test-commit' };
const template = { target: source, brief: { name: 'Starter', intent: 'Replace', limitations: [] } };
async function root() {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-workspace-test-'));
  roots.push(directory);
  return directory;
}
afterEach(async () => {
  for (const directory of roots.splice(0)) {
    if (
      !path
        .resolve(directory)
        .startsWith(path.join(path.resolve(os.tmpdir()), 'ograf-workspace-test-'))
    )
      throw new Error('Unexpected cleanup target');
    await fs.rm(directory, { recursive: true, force: true });
  }
});
describe('local designer workspace', () => {
  it('writes migrated drafts only inside the repository and preserves user files', async () => {
    const repoRoot = await root();
    const outsideRoot = await root();
    const output = await writeDraftMigration({
      repoRoot,
      outputPath: 'draft.json',
      draft: { stage: 'starter' },
    });
    expect(JSON.parse(await fs.readFile(output, 'utf8'))).toEqual({ stage: 'starter' });
    await fs.writeFile(output, 'user edits');
    await expect(
      writeDraftMigration({ repoRoot, outputPath: 'draft.json', draft: {} }),
    ).rejects.toThrow();
    expect(await fs.readFile(output, 'utf8')).toBe('user edits');
    await expect(
      writeDraftMigration({
        repoRoot,
        outputPath: path.join(outsideRoot, 'escape.json'),
        draft: {},
      }),
    ).rejects.toThrow(/inside the repository/);
    expect(await fs.readdir(outsideRoot)).toEqual([]);
    await fs.symlink(
      outsideRoot,
      path.join(repoRoot, 'linked'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      writeDraftMigration({ repoRoot, outputPath: 'linked/escape.json', draft: {} }),
    ).rejects.toThrow(/inside the repository/);
    expect(await fs.readdir(outsideRoot)).toEqual([]);
  });
  it('creates local skill/tool guidance and refuses to overwrite an existing design', async () => {
    const repoRoot = await root();
    const result = await createDesignWorkspace({ repoRoot, name: 'scorebug', template, source });
    const design = JSON.parse(await fs.readFile(result.designFile, 'utf8'));
    expect(design.target).toEqual(source);
    expect(design.evidenceLedger).toBeDefined();
    expect(design.formatVersion).toBe(3);
    const ledger = JSON.parse(await fs.readFile(path.join(result.directory, 'evidence/acceptance-ledger.json'), 'utf8'));
    expect((await checkAcceptanceLedger({ repoRoot, ledger, ...source, inputPath: result.designFile })).status).toBe('EVIDENCE_INTEGRITY_VERIFIED');
    await expect(checkAcceptanceLedger({ repoRoot, ledger, ...source, inputPath: path.join(repoRoot, 'different.json') })).rejects.toThrow('different design');
    expect(result.status).toBe('UNREVIEWED_STARTER');
    expect(await fs.readFile(path.join(result.directory, 'AGENTS.md'), 'utf8')).toContain(
      path.join(repoRoot, 'skills/ograf-authoring/SKILL.md'),
    );
    await fs.writeFile(result.designFile, 'user edits');
    await expect(
      createDesignWorkspace({ repoRoot, name: 'scorebug', template, source }),
    ).rejects.toThrow();
    expect(await fs.readFile(result.designFile, 'utf8')).toBe('user edits');
  });
  it('scaffolds design and report roots in a separate projects monorepo while keeping guidance source-linked', async () => {
    const repoRoot = await root();
    const projectRoot = await root();
    const result = await createDesignWorkspace({
      repoRoot,
      projectRoot,
      name: 'external-project',
      template,
      source,
    });
    expect(result.directory).toBe(path.join(projectRoot, 'design-workspaces', 'external-project'));
    expect(await fs.readdir(repoRoot)).toEqual([]);
    const guidance = await fs.readFile(path.join(result.directory, 'AGENTS.md'), 'utf8');
    expect(guidance).toContain(path.join(repoRoot, 'skills/ograf-authoring/SKILL.md'));
    expect(guidance).toContain(`OGRAF_PROJECTS_ROOT to ${projectRoot}`);
    const ledger = JSON.parse(await fs.readFile(path.join(result.directory, 'evidence/acceptance-ledger.json'), 'utf8'));
    expect((await checkAcceptanceLedger({ repoRoot: projectRoot, ledger, ...source, inputPath: result.designFile })).status).toBe('EVIDENCE_INTEGRITY_VERIFIED');
  });
  it('rejects path escape, Windows device names and stale source contracts', async () => {
    const repoRoot = await root();
    for (const name of ['../outside', 'C:\\outside', 'con', 'nested/design'])
      await expect(createDesignWorkspace({ repoRoot, name, template, source })).rejects.toThrow(
        /workspace name/,
      );
    await expect(
      createDesignWorkspace({
        repoRoot,
        name: 'valid',
        template,
        source: { ...source, sourceDigest: 'b'.repeat(64) },
      }),
    ).rejects.toThrow(/stale/);
    expect(await fs.readdir(repoRoot)).toEqual([]);
  });
  it('rejects a linked design-workspaces root without creating through it', async () => {
    const repoRoot = await root();
    const projectRoot = await root();
    const outside = await root();
    await fs.symlink(
      outside,
      path.join(projectRoot, 'design-workspaces'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      createDesignWorkspace({ repoRoot, projectRoot, name: 'blocked', template, source }),
    ).rejects.toThrow(/linked directory/);
    expect(await fs.readdir(outside)).toEqual([]);
  });
});

it('requires v3 ledger pointer while preserving explicit legacy v2 parsing', async () => {
  const raw = JSON.parse(await fs.readFile(new URL('../../design-kit/templates/graphic.template.json', import.meta.url), 'utf8'));
  expect(parseDesignPackage({ ...raw, formatVersion: 2 }).formatVersion).toBe(2);
  expect(() => parseDesignPackage({ ...raw, formatVersion: 3, evidenceLedger: undefined })).toThrow(/linked acceptance ledger/);
  expect(parseDesignPackage({ ...raw, formatVersion: 3, evidenceLedger: { schemaVersion: 1, path: 'evidence/acceptance-ledger.json' } }).formatVersion).toBe(3);
});
