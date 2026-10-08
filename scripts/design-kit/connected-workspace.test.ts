import { realpathSync } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createConnectedWorkspace, resolveConnectedWorkspace } from './connected-workspace';
import { writeExecutionReport } from './workspace';

const roots: string[] = [];
const source = { studioVersion: '0.22.0', sourceDigest: 'a'.repeat(64) };
const template = { target: source, brief: { name: 'Starter', intent: 'Replace', limitations: [] } };
const endpoint = 'http://127.0.0.1:4318/mcp';

async function fixture() {
  const directory = await fs.mkdtemp(
    path.join(realpathSync.native(os.tmpdir()), 'ograf-connected-test-'),
  );
  roots.push(directory);
  const repo = path.join(directory, 'source');
  const projects = path.join(directory, 'projects');
  await fs.mkdir(repo);
  await fs.mkdir(projects);
  for (const relative of [
    'skills/ograf-authoring/SKILL.md',
    'scripts/design-kit/workspace-cli.ts',
    'scripts/design-kit/cli.ts',
    'node_modules/tsx/package.json',
  ]) {
    await fs.mkdir(path.dirname(path.join(repo, relative)), { recursive: true });
    await fs.writeFile(path.join(repo, relative), 'fixture; no execution');
  }
  return { directory, repo, projects, bootstrap: path.join(directory, 'creative') };
}

afterEach(async () => {
  for (const root of roots.splice(0)) {
    const resolved = path.resolve(root);
    if (
      !resolved.startsWith(
        path.join(path.resolve(realpathSync.native(os.tmpdir())), 'ograf-connected-test-'),
      )
    )
      throw new Error('Unexpected cleanup target');
    await fs.rm(resolved, { recursive: true, force: true });
  }
});

describe('connected external OGraf workspace', () => {
  it('links the live skill and native design, keeps edits and resources within the source root', async () => {
    const f = await fixture();
    const made = await createConnectedWorkspace({
      repoRoot: f.repo,
      bootstrapDirectory: f.bootstrap,
      name: 'scorebug',
      template,
      source,
      endpoint,
    });
    expect(await fs.realpath(path.join(made.directory, 'design'))).toBe(
      await fs.realpath(made.nativeDirectory),
    );
    expect(await fs.realpath(path.join(made.directory, '.agents/skills/ograf-authoring'))).toBe(
      await fs.realpath(path.join(f.repo, 'skills/ograf-authoring')),
    );
    const changed = {
      ...template,
      stage: 'starter',
      brief: { ...template.brief, name: 'My design' },
    };
    await fs.writeFile(
      path.join(made.directory, 'design/graphic.design.json'),
      JSON.stringify(changed),
    );
    const resolved = await resolveConnectedWorkspace({
      repoRoot: f.repo,
      bindingPath: made.bindingFile,
      currentSource: source,
      sourceLock: source,
    });
    expect(JSON.parse(await fs.readFile(resolved.designFile, 'utf8'))).toEqual(changed);
    expect(resolved.assetsDirectory).toBe(path.join(made.nativeDirectory, 'assets'));
    expect(resolved.endpoint).toBe(endpoint);
    expect(await fs.readFile(path.join(made.directory, '.codex/config.toml'), 'utf8')).toContain(
      `[mcp_servers.ograf-editor]\nurl = "${endpoint}"`,
    );
    expect(await fs.readFile(path.join(made.directory, 'AGENTS.md'), 'utf8')).toContain(
      path.join(f.repo, 'skills/ograf-authoring/SKILL.md'),
    );
    await fs.writeFile(
      path.join(f.repo, 'skills/ograf-authoring/SKILL.md'),
      'current revised skill',
    );
    expect(
      await fs.readFile(
        path.join(made.directory, '.agents/skills/ograf-authoring/SKILL.md'),
        'utf8',
      ),
    ).toBe('current revised skill');
    expect(template.brief.name).toBe('Starter');
  });

  it('stores connected native projects in the separately configured projects root', async () => {
    const f = await fixture();
    const made = await createConnectedWorkspace({
      repoRoot: f.repo,
      projectRoot: f.projects,
      bootstrapDirectory: f.bootstrap,
      name: 'scorebug',
      template,
      source,
      endpoint,
    });
    const binding = JSON.parse(await fs.readFile(made.bindingFile, 'utf8'));
    expect(binding.projectsRoot).toBe(await fs.realpath(f.projects));
    expect(made.nativeDirectory).toBe(path.join(f.projects, 'design-workspaces', 'scorebug'));
    await expect(fs.access(path.join(f.repo, 'design-workspaces'))).rejects.toThrow();
    const resolved = await resolveConnectedWorkspace({
      repoRoot: f.repo,
      projectRoot: f.projects,
      bindingPath: made.bindingFile,
      currentSource: source,
      sourceLock: source,
    });
    expect(resolved.projectsRoot).toBe(await fs.realpath(f.projects));
    expect(resolved.designFile).toBe(path.join(f.projects, binding.designPath));
  });

  it('rejects existing external/native workspaces without touching their files', async () => {
    const f = await fixture();
    await fs.mkdir(f.bootstrap);
    await fs.writeFile(path.join(f.bootstrap, 'user.txt'), 'keep');
    await expect(
      createConnectedWorkspace({
        repoRoot: f.repo,
        bootstrapDirectory: f.bootstrap,
        name: 'scorebug',
        template,
        source,
        endpoint,
      }),
    ).rejects.toThrow(/overwrite/);
    expect(await fs.readFile(path.join(f.bootstrap, 'user.txt'), 'utf8')).toBe('keep');
    await expect(fs.access(path.join(f.repo, 'design-workspaces'))).rejects.toThrow();
    await fs.mkdir(path.join(f.repo, 'design-workspaces/existing'), { recursive: true });
    await fs.writeFile(path.join(f.repo, 'design-workspaces/existing/user.txt'), 'native keep');
    await expect(
      createConnectedWorkspace({
        repoRoot: f.repo,
        bootstrapDirectory: path.join(f.directory, 'another'),
        name: 'existing',
        template,
        source,
        endpoint,
      }),
    ).rejects.toThrow(/overwrite/);
    await expect(fs.access(path.join(f.directory, 'another'))).rejects.toThrow();
    expect(
      await fs.readFile(path.join(f.repo, 'design-workspaces/existing/user.txt'), 'utf8'),
    ).toBe('native keep');
  });

  it('rejects stale templates, remote endpoints, bad names, internal or linked internal bootstrap roots before writing', async () => {
    const f = await fixture();
    const options = {
      repoRoot: f.repo,
      bootstrapDirectory: f.bootstrap,
      name: 'valid',
      template,
      source,
      endpoint,
    };
    await expect(
      createConnectedWorkspace({ ...options, source: { ...source, sourceDigest: 'b'.repeat(64) } }),
    ).rejects.toThrow(/stale/);
    await expect(
      createConnectedWorkspace({ ...options, endpoint: 'https://example.com/mcp' }),
    ).rejects.toThrow(/loopback/);
    await expect(createConnectedWorkspace({ ...options, name: '../escape' })).rejects.toThrow(
      /workspace name/,
    );
    await expect(
      createConnectedWorkspace({ ...options, bootstrapDirectory: 'relative' }),
    ).rejects.toThrow(/absolute/);
    await expect(
      createConnectedWorkspace({ ...options, bootstrapDirectory: path.join(f.repo, 'internal') }),
    ).rejects.toThrow(/outside/);
    await fs.symlink(
      f.repo,
      path.join(f.directory, 'linked-parent'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      createConnectedWorkspace({
        ...options,
        bootstrapDirectory: path.join(f.directory, 'linked-parent/escape'),
      }),
    ).rejects.toThrow(/outside/);
    await expect(fs.access(f.bootstrap)).rejects.toThrow();
    await expect(fs.access(path.join(f.repo, 'design-workspaces'))).rejects.toThrow();
  });

  it('fails closed on changed pins, unknown fields, wrong roots and a different native target', async () => {
    const f = await fixture();
    const made = await createConnectedWorkspace({
      repoRoot: f.repo,
      bootstrapDirectory: f.bootstrap,
      name: 'scorebug',
      template,
      source,
      endpoint,
    });
    const binding = JSON.parse(await fs.readFile(made.bindingFile, 'utf8'));
    const args = {
      repoRoot: f.repo,
      bindingPath: made.bindingFile,
      currentSource: source,
      sourceLock: source,
    };
    await expect(
      resolveConnectedWorkspace({
        ...args,
        currentSource: { ...source, sourceDigest: 'b'.repeat(64) },
      }),
    ).rejects.toThrow(/stale/);
    await expect(
      resolveConnectedWorkspace({ ...args, sourceLock: { ...source, studioVersion: 'old' } }),
    ).rejects.toThrow(/stale/);
    await fs.writeFile(made.bindingFile, JSON.stringify({ ...binding, invented: true }));
    await expect(resolveConnectedWorkspace(args)).rejects.toThrow();
    await fs.writeFile(made.bindingFile, JSON.stringify({ ...binding, sourceRepo: f.directory }));
    await expect(resolveConnectedWorkspace(args)).rejects.toThrow(/different source/);
    await fs.writeFile(
      made.bindingFile,
      JSON.stringify({ ...binding, designPath: '../outside.json' }),
    );
    await expect(resolveConnectedWorkspace(args)).rejects.toThrow();
    await fs.writeFile(made.bindingFile, JSON.stringify(binding));
    const moved = path.join(f.directory, 'moved-design');
    await fs.rename(made.nativeDirectory, moved);
    const other = path.join(moved, 'graphic.design.json');
    const otherBefore = await fs.readFile(other, 'utf8');
    await fs.symlink(
      moved,
      made.nativeDirectory,
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(resolveConnectedWorkspace(args)).rejects.toThrow(/own native path/);
    expect(await fs.readFile(other, 'utf8')).toBe(otherBefore);
  });
});

describe('immutable execution report routing', () => {
  it('writes reports beside external project inputs, with global reports under the projects root', async () => {
    const f = await fixture();
    const input = path.join(f.projects, 'design-workspaces/scorebug/graphic.design.json');
    await fs.mkdir(path.dirname(input), { recursive: true });
    await fs.writeFile(input, '{}');
    const report = await writeExecutionReport({
      repoRoot: f.repo,
      projectRoot: f.projects,
      inputPath: input,
      command: 'validate',
      report: { pass: true },
    });
    expect(path.dirname(report)).toBe(path.join(path.dirname(input), 'evidence'));
    await fs.mkdir(path.join(f.projects, 'design-kit'), { recursive: true });
    const outsideDesign = path.join(f.projects, 'one-off.json');
    await fs.writeFile(outsideDesign, '{}');
    const global = await writeExecutionReport({
      repoRoot: f.repo,
      projectRoot: f.projects,
      inputPath: outsideDesign,
      command: 'apply',
      report: { pass: true },
    });
    expect(path.dirname(global)).toBe(path.join(f.projects, 'design-kit/reports'));
  });

  it('rejects a linked projects workspace root instead of routing evidence through it', async () => {
    const f = await fixture();
    const outside = path.join(f.directory, 'outside-workspaces');
    await fs.mkdir(outside);
    await fs.symlink(
      outside,
      path.join(f.projects, 'design-workspaces'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const input = path.join(outside, 'graphic.design.json');
    await fs.writeFile(input, '{}');
    await expect(
      writeExecutionReport({
        repoRoot: f.repo,
        projectRoot: f.projects,
        inputPath: input,
        command: 'validate',
        report: {},
      }),
    ).rejects.toThrow(/linked directory/);
    expect(await fs.readdir(outside)).toEqual(['graphic.design.json']);
  });

  it('rejects a linked global reports directory before writing outside the projects root', async () => {
    const f = await fixture();
    const outside = path.join(f.directory, 'outside-reports');
    await fs.mkdir(outside);
    await fs.symlink(
      outside,
      path.join(f.projects, 'design-kit'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const input = path.join(f.projects, 'one-off.json');
    await fs.writeFile(input, '{}');
    await expect(
      writeExecutionReport({
        repoRoot: f.repo,
        projectRoot: f.projects,
        inputPath: input,
        command: 'validate',
        report: {},
      }),
    ).rejects.toThrow(/linked directory/);
    expect(await fs.readdir(outside)).toEqual([]);
  });

  it('preserves repeated runs and places two equally named designs in their own evidence folders', async () => {
    const f = await fixture();
    const inputA = path.join(f.repo, 'design-workspaces/a/graphic.design.json');
    const inputB = path.join(f.repo, 'design-workspaces/b/graphic.design.json');
    for (const input of [inputA, inputB]) {
      await fs.mkdir(path.dirname(input), { recursive: true });
      await fs.writeFile(input, '{}');
    }
    const first = await writeExecutionReport({
      repoRoot: f.repo,
      inputPath: inputA,
      command: 'validate',
      report: { run: 1 },
    });
    const second = await writeExecutionReport({
      repoRoot: f.repo,
      inputPath: inputA,
      command: 'validate',
      report: { run: 2 },
    });
    const third = await writeExecutionReport({
      repoRoot: f.repo,
      inputPath: inputB,
      command: 'validate',
      report: { run: 3 },
    });
    expect(first).not.toBe(second);
    expect(path.dirname(first)).toBe(path.join(path.dirname(inputA), 'evidence'));
    expect(path.dirname(third)).toBe(path.join(path.dirname(inputB), 'evidence'));
    expect(JSON.parse(await fs.readFile(first, 'utf8'))).toEqual({ run: 1 });
    expect(JSON.parse(await fs.readFile(second, 'utf8'))).toEqual({ run: 2 });
  });

  it("rejects an evidence junction to another design and preserves that design's evidence", async () => {
    const f = await fixture();
    const own = path.join(f.repo, 'design-workspaces/own');
    const other = path.join(f.repo, 'design-workspaces/other/evidence');
    await fs.mkdir(own, { recursive: true });
    await fs.mkdir(other, { recursive: true });
    await fs.writeFile(path.join(own, 'graphic.design.json'), '{}');
    await fs.writeFile(path.join(other, 'user.json'), 'keep');
    await fs.symlink(
      other,
      path.join(own, 'evidence'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await expect(
      writeExecutionReport({
        repoRoot: f.repo,
        inputPath: path.join(own, 'graphic.design.json'),
        command: 'validate',
        report: {},
      }),
    ).rejects.toThrow(/linked destinations/);
    expect(await fs.readdir(other)).toEqual(['user.json']);
    expect(await fs.readFile(path.join(other, 'user.json'), 'utf8')).toBe('keep');
  });
});
