import { lstat, mkdtemp, readFile, rm, rmdir, symlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { createProject } from '@ograf-editor/scene-model';
import { AuthoringWorkspace } from './workspace';

it('opens a saved project into the existing editor as an undoable replacement', async () => {
  const root = await mkdtemp(join(tmpdir(), 'ograf-open-'));
  try {
    const workspace = new AuthoringWorkspace(root),
      before = workspace.get('editor').snapshot().project;
    await writeFile(join(root, 'graphic.ogs'), JSON.stringify(createProject({ name: 'Masks' })));
    const opened = await workspace.open('editor', 'graphic.ogs');
    expect(opened.snapshot().project.name).toBe('Masks');
    expect(opened.undo(opened.revision).project).toEqual(before);
    await expect(workspace.open('other', '../outside.ogs')).rejects.toThrow('configured workspace');
  } finally {
    await rm(join(root, 'graphic.ogs'), { force: true });
    await rmdir(root);
  }
});

it('bootstraps a source-locked design workspace without overwriting existing work', async () => {
  const projectsRoot = await mkdtemp(join(tmpdir(), 'ograf-bootstrap-projects-'));
  try {
    const workspace = new AuthoringWorkspace(projectsRoot);
    const created = await workspace.bootstrapDesignWorkspace('weather-bug');
    expect(created.status).toBe('UNREVIEWED_STARTER');
    expect(created.directory).toBe(join(projectsRoot, 'design-workspaces', 'weather-bug'));
    expect(created.designFile).toBe(join(created.directory, 'graphic.design.json'));
    expect(created.projectsRoot).toBe(projectsRoot);
    const design = JSON.parse(await readFile(created.designFile, 'utf8'));
    expect(design.stage).toBe('starter');
    expect(design.target.sourceDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(
      (await readFile(join(created.directory, 'AGENTS.md'), 'utf8')).replaceAll('\\', '/'),
    ).toContain('skills/ograf-authoring/SKILL.md');
    await writeFile(created.designFile, 'keep user changes');
    await expect(workspace.bootstrapDesignWorkspace('weather-bug')).rejects.toThrow();
    expect(await readFile(created.designFile, 'utf8')).toBe('keep user changes');
    await expect(workspace.bootstrapDesignWorkspace('../escape')).rejects.toThrow(/workspace name/);
    expect(
      await lstat(join(projectsRoot, 'design-workspaces', 'weather-bug')).then((x) =>
        x.isDirectory(),
      ),
    ).toBe(true);
  } finally {
    await rm(projectsRoot, { recursive: true, force: true });
  }
});

it('refuses a linked design-workspaces root before writing through it', async () => {
  const projectsRoot = await mkdtemp(join(tmpdir(), 'ograf-bootstrap-root-'));
  const outsideRoot = await mkdtemp(join(tmpdir(), 'ograf-bootstrap-outside-'));
  try {
    await symlink(
      outsideRoot,
      join(projectsRoot, 'design-workspaces'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    const workspace = new AuthoringWorkspace(projectsRoot);
    await expect(workspace.bootstrapDesignWorkspace('guarded')).rejects.toThrow(/linked directory/);
    expect(await (await import('node:fs/promises')).readdir(outsideRoot)).toEqual([]);
  } finally {
    await rm(projectsRoot, { recursive: true, force: true });
    await rm(outsideRoot, { recursive: true, force: true });
  }
});

it('requires a separate projects root instead of creating designs in the source checkout', async () => {
  const sourceRoot = fileURLToPath(new URL('../../../', import.meta.url));
  const workspace = new AuthoringWorkspace(sourceRoot);
  await expect(workspace.bootstrapDesignWorkspace('must-not-create')).rejects.toThrow(
    /separate projects root/,
  );
});
