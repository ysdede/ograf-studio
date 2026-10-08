import fs from 'node:fs/promises';
import path from 'node:path';

/** Resolve the trusted design-project root. Source code and contracts remain in sourceRepo. */
export async function getProjectsRoot(
  sourceRepo: string,
  env: NodeJS.ProcessEnv = process.env,
): Promise<string> {
  const configured = env.OGRAF_PROJECTS_ROOT?.trim();
  if (configured && !path.isAbsolute(configured))
    throw new Error('OGRAF_PROJECTS_ROOT must be an absolute path to an existing directory.');
  const candidate = configured || sourceRepo;
  let root: string;
  try {
    root = await fs.realpath(candidate);
  } catch {
    throw new Error(`OGRAF projects root does not exist or cannot be resolved: ${candidate}`);
  }
  if (!(await fs.stat(root)).isDirectory())
    throw new Error(`OGRAF projects root must be a directory: ${candidate}`);
  return root;
}

export function isPathInside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return (
    relative === '' ||
    (!relative.startsWith('..' + path.sep) && relative !== '..' && !path.isAbsolute(relative))
  );
}

/** Require a real, direct child directory; symlink/junction roots are not accepted. */
export async function assertCanonicalChildDirectory(
  root: string,
  childDirectory: string,
  label: string,
): Promise<string> {
  const rootReal = await fs.realpath(root);
  const childAbsolute = path.resolve(childDirectory);
  const expectedParent = path.dirname(childAbsolute);
  const realParent = await fs.realpath(expectedParent);
  const same = (a: string, b: string) =>
    process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
  if (!same(realParent, rootReal))
    throw new Error(`${label} parent must be the configured root: ${expectedParent}`);
  const childReal = await fs.realpath(childAbsolute);
  if (!same(childReal, childAbsolute) || !isPathInside(rootReal, childReal))
    throw new Error(`${label} must not be a linked directory or escape the configured root.`);
  if (!(await fs.stat(childReal)).isDirectory()) throw new Error(`${label} must be a directory.`);
  return childReal;
}

/** Resolve an existing project file and reject paths that resolve outside the monorepo. */
export async function resolveProjectFile(projectRoot: string, inputPath: string): Promise<string> {
  const rootReal = await fs.realpath(projectRoot);
  const target = await fs.realpath(path.resolve(rootReal, inputPath));
  if (!isPathInside(rootReal, target))
    throw new Error(`Project file escapes OGRAF_PROJECTS_ROOT: ${inputPath}`);
  if (!(await fs.stat(target)).isFile())
    throw new Error(`Project input is not a file: ${inputPath}`);
  return target;
}
