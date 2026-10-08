import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  assertCanonicalChildDirectory,
  getProjectsRoot,
  isPathInside,
  resolveProjectFile,
} from './project-root';

const roots: string[] = [];
async function makeRoot() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-projects-root-'));
  roots.push(root);
  return root;
}
afterEach(async () => {
  for (const root of roots.splice(0)) {
    if (
      !path.resolve(root).startsWith(path.join(path.resolve(os.tmpdir()), 'ograf-projects-root-'))
    )
      throw new Error('Unexpected cleanup target');
    await fs.rm(root, { recursive: true, force: true });
  }
});

describe('OGRAF_PROJECTS_ROOT', () => {
  it('defaults to the real source repo when no project root is configured', async () => {
    const source = await makeRoot();
    expect(await getProjectsRoot(source, {})).toBe(await fs.realpath(source));
  });

  it('uses only an explicit absolute existing directory and resolves it canonically', async () => {
    const source = await makeRoot();
    const projects = await makeRoot();
    const alias = path.join(source, 'projects-link');
    await fs.symlink(projects, alias, process.platform === 'win32' ? 'junction' : 'dir');
    expect(await getProjectsRoot(source, { OGRAF_PROJECTS_ROOT: alias })).toBe(
      await fs.realpath(projects),
    );
    await expect(
      getProjectsRoot(source, { OGRAF_PROJECTS_ROOT: 'relative/projects' }),
    ).rejects.toThrow(/absolute path/);
    await expect(
      getProjectsRoot(source, { OGRAF_PROJECTS_ROOT: path.join(source, 'missing') }),
    ).rejects.toThrow(/does not exist/);
    await fs.writeFile(path.join(source, 'file'), 'not a directory');
    await expect(
      getProjectsRoot(source, { OGRAF_PROJECTS_ROOT: path.join(source, 'file') }),
    ).rejects.toThrow(/must be a directory/);
  });

  it('confines canonical project paths without accepting sibling-prefix paths', () => {
    const root = path.resolve(os.tmpdir(), 'ograf-projects');
    expect(isPathInside(root, path.join(root, 'design-workspaces'))).toBe(true);
    expect(
      isPathInside(
        root,
        path.join(path.dirname(root), `${path.basename(root)}-old`, 'design-workspaces'),
      ),
    ).toBe(false);
  });

  it('rejects linked workspace roots and project input paths that escape the monorepo', async () => {
    const projectRoot = await makeRoot();
    const outside = await makeRoot();
    const linked = path.join(projectRoot, 'design-workspaces');
    await fs.symlink(outside, linked, process.platform === 'win32' ? 'junction' : 'dir');
    await expect(
      assertCanonicalChildDirectory(projectRoot, linked, 'Design workspaces root'),
    ).rejects.toThrow(/linked directory/);
    const file = path.join(outside, 'graphic.design.json');
    await fs.writeFile(file, '{}');
    await expect(
      resolveProjectFile(projectRoot, 'design-workspaces/graphic.design.json'),
    ).rejects.toThrow(/escapes OGRAF_PROJECTS_ROOT/);
  });
});
