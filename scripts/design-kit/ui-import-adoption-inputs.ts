import path from 'node:path';
import fs from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { assertCanonicalChildDirectory } from './project-root';

export type EvidenceInput = { path: string; sha256: string };
export type UiImportProbeArgs = {
  savedPackage: EvidenceInput;
  retainedReports: EvidenceInput[];
  output: string;
  mcp: string;
  editor: string;
  playwrightModule: string;
  executable: string;
};
const digestPattern = /^[a-f0-9]{64}$/;
function one(argv: string[], name: string): string {
  const hits = argv
    .map((value, index) => (value === name ? index : -1))
    .filter((index) => index >= 0);
  if (hits.length !== 1 || !argv[hits[0]! + 1] || argv[hits[0]! + 1]!.startsWith('--'))
    throw new Error(`Provide ${name} exactly once with a value.`);
  return argv[hits[0]! + 1]!;
}
function many(argv: string[], name: string): string[] {
  const values: string[] = [];
  for (let i = 0; i < argv.length; i++)
    if (argv[i] === name) {
      const value = argv[++i];
      if (!value || value.startsWith('--')) throw new Error(`${name} requires a value.`);
      values.push(value);
    }
  return values;
}
function localUrl(value: string, label: string, ownedPort: string, excludedPort: string): string {
  const url = new URL(value);
  if (!['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    throw new Error(`${label} must use loopback.`);
  if (url.port === excludedPort)
    throw new Error(`User ${label.toLowerCase()} port ${excludedPort} is excluded.`);
  if (url.port !== ownedPort)
    throw new Error(`${label} must use owned launcher port ${ownedPort}.`);
  return url.href;
}
export function parseUiImportProbeArgs(argv: string[]): UiImportProbeArgs {
  const packageFile = path.resolve(one(argv, '--saved-package'));
  if (!packageFile.toLowerCase().endsWith('.zip'))
    throw new Error('--saved-package must be a saved ZIP.');
  const packageSha = one(argv, '--saved-package-sha256').toLowerCase();
  if (!digestPattern.test(packageSha)) throw new Error('Invalid saved package SHA-256.');
  const reports = many(argv, '--retained-report').map((value) => path.resolve(value));
  const reportHashes = many(argv, '--retained-report-sha256').map((value) => value.toLowerCase());
  if (
    !reports.length ||
    reports.length !== reportHashes.length ||
    reportHashes.some((value) => !digestPattern.test(value))
  )
    throw new Error('Retained report paths and SHA-256 values must be supplied in matching pairs.');
  return {
    savedPackage: { path: packageFile, sha256: packageSha },
    retainedReports: reports.map((file, index) => ({ path: file, sha256: reportHashes[index]! })),
    output: path.resolve(one(argv, '--output')),
    mcp: localUrl(one(argv, '--mcp'), 'MCP', '4319', '4318'),
    editor: localUrl(one(argv, '--editor'), 'Editor', '5174', '5173'),
    playwrightModule: path.resolve(one(argv, '--playwright-module')),
    executable: path.resolve(one(argv, '--executable')),
  };
}
export async function verifyFileDigest(input: EvidenceInput): Promise<Buffer> {
  const bytes = await fs.readFile(input.path);
  const digest = createHash('sha256').update(bytes).digest('hex');
  if (digest !== input.sha256) throw new Error(`SHA-256 mismatch: ${input.path}`);
  return bytes;
}

export async function confinedArtifactPath(
  reportFile: string,
  artifactPath: string,
): Promise<string> {
  if (
    !artifactPath ||
    path.isAbsolute(artifactPath) ||
    path.win32.isAbsolute(artifactPath) ||
    artifactPath.split(/[\\/]/).includes('..')
  )
    throw new Error('Report artifact must be a confined relative path.');
  const directory = await fs.realpath(path.dirname(reportFile));
  const resolved = await fs.realpath(path.resolve(directory, artifactPath));
  const relative = path.relative(directory, resolved);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
    throw new Error('Report artifact escaped retained report directory.');
  return resolved;
}

export function assertSavedPackageMembership(
  packagePath: string,
  packageSha: string,
  checked: EvidenceInput[],
): void {
  if (
    !checked.some(
      (item) => path.resolve(item.path) === path.resolve(packagePath) && item.sha256 === packageSha,
    )
  )
    throw new Error('Saved package is not an identified artifact of the retained reports.');
}

export async function assertEvidenceOutput(repoRoot: string, output: string): Promise<void> {
  const root = await fs.realpath(repoRoot);
  if (!path.isAbsolute(output)) throw new Error('Output must be an absolute path.');
  const designKit = await assertCanonicalChildDirectory(
    root,
    path.join(root, 'design-kit'),
    'Project design-kit',
  );
  const reportsReal = await assertCanonicalChildDirectory(
    designKit,
    path.join(designKit, 'reports'),
    'Project design-kit/reports',
  );
  const reports = reportsReal;
  const relative = path.relative(reports, path.resolve(output)).split(path.sep).join('/');
  if (
    !relative ||
    relative.startsWith('../') ||
    path.isAbsolute(relative) ||
    !relative.toLowerCase().endsWith('.json')
  )
    throw new Error('Output must be a new JSON report under design-kit/reports.');
  let lexicalAncestor = path.dirname(path.resolve(output));
  while (true) {
    try {
      if ((await fs.lstat(lexicalAncestor)).isSymbolicLink())
        throw new Error('Report output cannot pass through a linked directory.');
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    }
    if (path.relative(reports, lexicalAncestor) === '') break;
    const parent = path.dirname(lexicalAncestor);
    if (parent === lexicalAncestor)
      throw new Error('Report output path does not reach design-kit/reports.');
    lexicalAncestor = parent;
  }
  let ancestor = path.dirname(output);
  while (true) {
    try {
      ancestor = await fs.realpath(ancestor);
      break;
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      const parent = path.dirname(ancestor);
      if (parent === ancestor) throw error;
      ancestor = parent;
    }
  }
  const actual = path.relative(reportsReal, ancestor);
  if (actual.startsWith('..') || path.isAbsolute(actual))
    throw new Error('Report output escaped design-kit/reports through a linked directory.');
}
