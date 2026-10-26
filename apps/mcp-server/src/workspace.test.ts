import {
  mkdir,
  realpath,
  readdir,
  mkdtemp,
  readFile,
  rm,
  rmdir,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import {
  createProject,
  PROJECT_SOURCE_EXTENSION,
  templateThumbnailName,
} from '@ograf-editor/scene-model';
import { AuthoringWorkspace } from './workspace';
async function linkDirectory(target: string, linkPath: string): Promise<void> {
  await symlink(target, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
}

it('opens a saved project into the existing editor as an undoable replacement', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-open-')));
  try {
    const workspace = new AuthoringWorkspace(root),
      before = workspace.get('editor').snapshot().project;
    const changes: Array<{ documentContext?: 'standalone' }> = [];
    workspace.get('editor').subscribe((change) => changes.push(change));
    await writeFile(join(root, 'graphic.ogs'), JSON.stringify(createProject({ name: 'Masks' })));
    const opened = await workspace.open('editor', 'graphic.ogs');
    expect(opened.snapshot().project.name).toBe('Masks');
    expect(changes).toEqual([expect.objectContaining({ documentContext: 'standalone' })]);
    expect(opened.undo(opened.revision).project).toEqual(before);
    expect(changes[1]!.documentContext).toBeUndefined();
    await expect(workspace.open('other', '../outside.ogs')).rejects.toThrow('configured workspace');
  } finally {
    await rm(join(root, 'graphic.ogs'), { force: true });
    await rmdir(root);
  }
});

it('delegates project bootstrap to the configured external toolkit with explicit roots', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-toolkit-boundary-')));
  const projectsRoot = join(root, 'projects');
  const toolkitRoot = join(root, 'toolkit');
  await mkdir(projectsRoot);
  await mkdir(join(toolkitRoot, 'tools'), { recursive: true });
  try {
    await writeFile(
      join(toolkitRoot, 'tools/run-kit.mjs'),
      `
      import { join } from 'node:path';
      if (process.argv[2] !== 'init-workspace' || !process.env.OGRAF_STUDIO_SOURCE)
        throw new Error('Missing bootstrap contract');
      const directory = join(process.env.OGRAF_PROJECTS_ROOT, 'design-workspaces', process.argv[3]);
      console.log(JSON.stringify({ directory, designFile: join(directory, 'graphic.design.json') }));
    `,
    );
    const workspace = new AuthoringWorkspace(projectsRoot, toolkitRoot);
    const created = await workspace.bootstrapDesignWorkspace!('weather-bug');
    expect(created.status).toBe('UNREVIEWED_STARTER');
    expect(created.directory).toBe(join(projectsRoot, 'design-workspaces', 'weather-bug'));
    expect(created.projectsRoot).toBe(projectsRoot);
    await expect(workspace.bootstrapDesignWorkspace!('../escape')).rejects.toThrow(
      /workspace name/,
    );
    await writeFile(
      join(toolkitRoot, 'tools/run-kit.mjs'),
      "console.error('source lock is stale'); process.exit(1);",
    );
    await expect(workspace.bootstrapDesignWorkspace!('weather-bug')).rejects.toThrow(
      /source lock is stale/,
    );
    await writeFile(
      join(toolkitRoot, 'tools/run-kit.mjs'),
      "console.log(JSON.stringify({directory:'outside',designFile:'outside'}));",
    );
    await expect(workspace.bootstrapDesignWorkspace!('weather-bug')).rejects.toThrow(
      /unexpected workspace location/,
    );
    expect(await readdir(projectsRoot)).toEqual([]);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('reports the optional toolkit binding when it is unavailable', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-no-toolkit-')));
  try {
    expect(new AuthoringWorkspace(root, '').bootstrapDesignWorkspace).toBeUndefined();
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('requires a separate projects root instead of creating designs in the source checkout', async () => {
  const sourceRoot = fileURLToPath(new URL('../../../', import.meta.url));
  const workspace = new AuthoringWorkspace(sourceRoot, 'unused-toolkit');
  await expect(workspace.bootstrapDesignWorkspace!('must-not-create')).rejects.toThrow(
    /separate projects root/,
  );
});

it('rejects reads and writes through a link that escapes the workspace root', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-escape-'))),
    outside = await realpath(await mkdtemp(join(tmpdir(), 'ograf-outside-')));
  try {
    const workspace = new AuthoringWorkspace(root);
    await writeFile(join(outside, 'secret.ogs'), JSON.stringify(createProject({ name: 'Secret' })));
    await linkDirectory(outside, join(root, 'escape'));
    const rejection = 'configured workspace';
    expect(() => workspace.resolveAllowedPath('escape/secret.ogs')).toThrow(rejection);
    expect(() => workspace.resolveAllowedPath('escape/new.ogs')).toThrow(rejection);
    expect(() => workspace.resolveAllowedPath('escape/missing/deep/new.ogs')).toThrow(rejection);
    await expect(workspace.open('escape-session', 'escape/secret.ogs')).rejects.toThrow(rejection);
    expect(await readdir(outside)).toEqual(['secret.ogs']);
  } finally {
    await rm(join(root, 'escape'), { force: true });
    await rm(outside, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

it('rejects a link to a root-prefix sibling directory', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-prefix-'))),
    sibling = `${root}-sibling`;
  try {
    await mkdir(sibling);
    await writeFile(join(sibling, 'other.ogs'), JSON.stringify(createProject({ name: 'Other' })));
    const workspace = new AuthoringWorkspace(root);
    await linkDirectory(sibling, join(root, 'sibling'));
    expect(() => workspace.resolveAllowedPath('sibling/other.ogs')).toThrow('configured workspace');
    expect(() => workspace.resolveAllowedPath('sibling/missing/other.ogs')).toThrow(
      'configured workspace',
    );
    expect(await readdir(sibling)).toEqual(['other.ogs']);
  } finally {
    await rm(join(root, 'sibling'), { force: true });
    await rm(sibling, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});

it('allows new nested write paths that stay inside the workspace root', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-nested-')));
  try {
    const workspace = new AuthoringWorkspace(root);
    const target = workspace.resolveAllowedPath('missing/deep/new.ogs');
    expect(target).toBe(join(root, 'missing', 'deep', 'new.ogs'));
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, 'written');
    expect(await readFile(target, 'utf8')).toBe('written');
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

it('treats names that merely start with two dots as ordinary in-root names', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-dotdot-')));
  try {
    await mkdir(join(root, '..assets'));
    await linkDirectory(join(root, '..assets'), join(root, 'alias'));
    const workspace = new AuthoringWorkspace(root);
    expect(workspace.resolveAllowedPath('..assets/new.ogs')).toBe(
      join(root, '..assets', 'new.ogs'),
    );
    expect(workspace.resolveAllowedPath('alias/new.ogs')).toBe(join(root, 'alias', 'new.ogs'));
    expect(() => workspace.resolveAllowedPath('../outside.ogs')).toThrow('configured workspace');
  } finally {
    await rm(join(root, 'alias'), { force: true });
    await rm(root, { recursive: true, force: true });
  }
});

it('follows an internal link that stays inside the workspace root', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-internal-')));
  try {
    await mkdir(join(root, 'real'));
    await writeFile(
      join(root, 'real', 'graphic.ogs'),
      JSON.stringify(createProject({ name: 'Linked' })),
    );
    await linkDirectory(join(root, 'real'), join(root, 'alias'));
    const workspace = new AuthoringWorkspace(root);
    expect(workspace.resolveAllowedPath('alias/graphic.ogs')).toBe(
      join(root, 'alias', 'graphic.ogs'),
    );
    const opened = await workspace.open('alias-session', 'alias/graphic.ogs');
    expect(opened.snapshot().project.name).toBe('Linked');
    const nested = workspace.resolveAllowedPath('alias/missing/new.ogs');
    expect(nested).toBe(join(root, 'alias', 'missing', 'new.ogs'));
  } finally {
    await rm(join(root, 'alias'), { force: true });
    await rm(root, { recursive: true, force: true });
  }
});

it('treats the configured root itself as canonical', async () => {
  const realRoot = await realpath(await mkdtemp(join(tmpdir(), 'ograf-realroot-'))),
    linkedRoot = `${realRoot}-link`,
    outside = await realpath(await mkdtemp(join(tmpdir(), 'ograf-canonical-outside-')));
  try {
    await linkDirectory(realRoot, linkedRoot);
    await writeFile(
      join(realRoot, 'graphic.ogs'),
      JSON.stringify(createProject({ name: 'Canonical' })),
    );
    const workspace = new AuthoringWorkspace(linkedRoot);
    expect(workspace.resolveAllowedPath('graphic.ogs')).toBe(join(linkedRoot, 'graphic.ogs'));
    const opened = await workspace.open('canonical', 'graphic.ogs');
    expect(opened.snapshot().project.name).toBe('Canonical');
    await linkDirectory(outside, join(realRoot, 'out'));
    expect(() => workspace.resolveAllowedPath('out/any.ogs')).toThrow('configured workspace');
    expect(await readdir(outside)).toEqual([]);
  } finally {
    await rm(join(realRoot, 'out'), { force: true });
    await rm(linkedRoot, { force: true });
    await rm(outside, { recursive: true, force: true });
    await rm(realRoot, { recursive: true, force: true });
  }
});

it('rejects save and export targets that live under an escaping link', async () => {
  const root = await realpath(await mkdtemp(join(tmpdir(), 'ograf-delivery-'))),
    outside = await realpath(await mkdtemp(join(tmpdir(), 'ograf-delivery-outside-')));
  try {
    const workspace = new AuthoringWorkspace(root),
      thumbnailName = templateThumbnailName(createProject({ name: 'Delivery' })),
      rejection = 'configured workspace';
    await linkDirectory(outside, join(root, 'escape'));
    // ograf_save_project resolves the .ogs source and the thumbnail sidecar in
    // join(dirname(target), templateThumbnailName(project)) before any write.
    expect(() => workspace.resolveAllowedPath(`escape/saved${PROJECT_SOURCE_EXTENSION}`)).toThrow(
      rejection,
    );
    expect(() => workspace.resolveAllowedPath(join('escape', thumbnailName))).toThrow(rejection);
    // ograf_export_package resolves the .ograf.zip target before atomicWrite.
    expect(() => workspace.resolveAllowedPath('escape/delivery.ograf.zip')).toThrow(rejection);
    // A legitimate save pair inside the root still resolves.
    const source = workspace.resolveAllowedPath(`nested/saved${PROJECT_SOURCE_EXTENSION}`);
    expect(workspace.resolveAllowedPath(join(dirname(source), thumbnailName))).toBe(
      join(root, 'nested', thumbnailName),
    );
    expect(await readdir(outside)).toEqual([]);
  } finally {
    await rm(join(root, 'escape'), { force: true });
    await rm(outside, { recursive: true, force: true });
    await rm(root, { recursive: true, force: true });
  }
});
