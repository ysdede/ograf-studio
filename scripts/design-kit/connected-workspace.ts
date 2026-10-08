import fs from 'node:fs/promises';
import path from 'node:path';
import * as z from 'zod/v4';
import { localMcpEndpoint, type SourceIdentity } from './diagnostics';
import { createDesignWorkspace } from './workspace';
import { assertCanonicalChildDirectory, getProjectsRoot, isPathInside } from './project-root';

const bindingSchema = z.strictObject({
  format: z.literal('ograf-connected-workspace/v1'),
  sourceRepo: z.string().min(1),
  projectsRoot: z.string().min(1).optional(),
  designPath: z
    .string()
    .regex(/^design-workspaces\/[a-z0-9][a-z0-9_-]{0,63}\/graphic\.design\.json$/),
  source: z.strictObject({
    studioVersion: z.string().min(1),
    sourceDigest: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  endpoint: z.string().min(1),
});

export type ConnectedWorkspaceBinding = z.infer<typeof bindingSchema>;

function samePath(a: string, b: string): boolean {
  return process.platform === 'win32' ? a.toLowerCase() === b.toLowerCase() : a === b;
}

async function assertAbsent(target: string) {
  try {
    await fs.lstat(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
    throw error;
  }
  throw new Error(`Refusing to overwrite an existing workspace: ${target}`);
}

/** The bootstrap holds live links; native files and imported resources stay in the MCP repository. */
export async function createConnectedWorkspace(options: {
  repoRoot: string;
  projectRoot?: string;
  bootstrapDirectory: string;
  name: string;
  template: unknown;
  source: SourceIdentity;
  endpoint: string;
}) {
  if (!path.isAbsolute(options.bootstrapDirectory))
    throw new Error('Bootstrap directory must be an absolute path.');
  const root = await fs.realpath(options.repoRoot);
  const projectsRoot = await getProjectsRoot(
    root,
    options.projectRoot
      ? { ...process.env, OGRAF_PROJECTS_ROOT: options.projectRoot }
      : process.env,
  );
  const endpoint = localMcpEndpoint(options.endpoint).mcpUrl.toString();
  const bootstrap = path.resolve(options.bootstrapDirectory);
  const parent = await fs.realpath(path.dirname(bootstrap));
  if (isPathInside(root, parent))
    throw new Error(
      'Use init-workspace for folders inside the source repository. A connected bootstrap must be outside it.',
    );
  // Resolve the parent first, preventing an apparently external junction from targeting the source.
  const directory = path.join(parent, path.basename(bootstrap));
  await assertAbsent(directory);
  if (
    !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(options.name) ||
    /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(options.name)
  ) {
    throw new Error('Use a simple lowercase workspace name (letters, numbers, hyphens).');
  }
  for (const relative of [
    'skills/ograf-authoring/SKILL.md',
    'scripts/design-kit/workspace-cli.ts',
    'scripts/design-kit/cli.ts',
    'node_modules/tsx/package.json',
  ]) {
    await fs.access(path.join(root, relative));
  }
  const template: any = options.template;
  if (
    template.target?.sourceDigest !== options.source.sourceDigest ||
    template.target?.studioVersion !== options.source.studioVersion
  ) {
    throw new Error(
      'Starter template is stale. Review source changes and regenerate examples first.',
    );
  }
  const designPath = `design-workspaces/${options.name}/graphic.design.json`;
  const workspacesRoot = path.join(projectsRoot, 'design-workspaces');
  try {
    await fs.lstat(workspacesRoot);
    await assertCanonicalChildDirectory(projectsRoot, workspacesRoot, 'Design workspaces root');
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  }
  const nativeWorkspace = path.join(workspacesRoot, options.name);
  await assertAbsent(nativeWorkspace);
  const binding = bindingSchema.parse({
    format: 'ograf-connected-workspace/v1',
    sourceRepo: root,
    projectsRoot,
    designPath,
    source: options.source,
    endpoint,
  });
  // Claim the external directory before the native scaffold. Never merge a caller's existing folder.
  await fs.mkdir(directory);
  try {
    const native = await createDesignWorkspace({
      repoRoot: root,
      projectRoot: projectsRoot,
      name: options.name,
      template: options.template,
      source: options.source,
    });
    const write = (name: string, content: string) =>
      fs.writeFile(path.join(directory, name), content, { flag: 'wx' });
    await write('ograf-workspace.json', JSON.stringify(binding, null, 2) + '\n');
    await fs.symlink(
      native.directory,
      path.join(directory, 'design'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await fs.mkdir(path.join(directory, '.agents/skills'), { recursive: true });
    await fs.symlink(
      path.join(root, 'skills/ograf-authoring'),
      path.join(directory, '.agents/skills/ograf-authoring'),
      process.platform === 'win32' ? 'junction' : 'dir',
    );
    await fs.mkdir(path.join(directory, '.codex'));
    await write(
      '.codex/config.toml',
      `# Project-scoped connection. Codex loads this only in a trusted workspace.\n[mcp_servers.ograf-editor]\nurl = ${JSON.stringify(endpoint)}\n`,
    );
    const wrapper = [
      "import { spawnSync } from 'node:child_process';",
      "import path from 'node:path';",
      "import { fileURLToPath } from 'node:url';",
      `const sourceRepo = ${JSON.stringify(root)};`,
      "const binding = path.join(path.dirname(fileURLToPath(import.meta.url)), 'ograf-workspace.json');",
      "const result = spawnSync(process.execPath, ['--import', 'tsx', path.join(sourceRepo, 'scripts/design-kit/workspace-cli.ts'), process.argv[2] ?? 'info', binding, ...process.argv.slice(3)], { cwd: sourceRepo, stdio: 'inherit', shell: false });",
      'if (result.error) { console.error(result.error.message); process.exitCode = 1; } else { process.exitCode = result.status ?? 1; }',
      '',
    ].join('\n');
    await write('ograf-workspace.mjs', wrapper);
    await write(
      'AGENTS.md',
      `# Connected OGraf authoring workspace\n\nRead ${path.join(root, 'skills/ograf-authoring/SKILL.md')} and ${path.join(root, 'design-kit/CREATIVE_AGENT_PROMPT.md')}. The skill folder is also linked under .agents/skills. Current contracts, templates, field guides and examples remain in the Studio source repository at ${path.join(root, 'design-kit')}. This design and its project assets live in the separate projects monorepo at ${projectsRoot}.\n\nUse node ograf-workspace.mjs info and check-lock before editing. Read design/BRIEF.md and fill design/graphic.design.json. design is a live directory link to ${native.directory}. Its assets and evidence remain inside OGRAF_PROJECTS_ROOT. The source code, skill, templates and MCP contracts stay in the Studio source repo.\n\nThe project-scoped MCP name is ograf-editor; its endpoint is ${endpoint}. Use node ograf-workspace.mjs diagnose to inspect actual workspace/editor readiness. The native skill requires inspection, revision-checked MCP operations, measured checks, visual QA and certified Studio save/export. Preserve user sessions and unrelated layers.\n\nUse node ograf-workspace.mjs validate for isolated numeric/schema checks, and apply for an explicit live submission into a new named session. Check each acceptance gate separately. Imported asset paths are relative to OGRAF_PROJECTS_ROOT: design-workspaces/${options.name}/assets/..., with real bytes, checksums and licenses. Native .ogs and .ograf.zip outputs must be saved by Studio under its configured project workspace.\n\nThe binding pins the current source digest and version plus the projects root. Source changes fail closed; review the regenerated contract and deliberately rebind, preserving design, assets and evidence. Never update a digest just to silence a mismatch.\n`,
    );
    await write(
      'README.md',
      `# ${options.name}: connected OGraf workspace\n\nStart at AGENTS.md. Edit the native design through design/. The source kit and skill are live references in ${root}; project work lives under ${projectsRoot}.\n\n~~~powershell\nnode ograf-workspace.mjs info\nnode ograf-workspace.mjs check-lock\nnode ograf-workspace.mjs diagnose\nnode ograf-workspace.mjs validate\n~~~\n\nOpen this folder as a Codex workspace and trust it to load its project MCP configuration. Managed policies can still restrict MCP. The helper can diagnose the endpoint independently of Codex registration.\n\nEvidence and asset directories live in design/ and remain confined to ${projectsRoot}. Commands reject stale bindings, a different source root, or changed project root. Native relative instructions resolve against ${native.directory}. Existing folders are never overwritten. If creation fails midway, inspect the explicitly reported owned paths; do not delete a user folder to retry.\n`,
    );
    return {
      directory,
      nativeDirectory: native.directory,
      bindingFile: path.join(directory, 'ograf-workspace.json'),
      status: 'UNREVIEWED_CONNECTED_STARTER' as const,
    };
  } catch (error) {
    // Keep partial artifacts identifiable; no recursive cleanup could remove a concurrent user edit.
    throw new Error(
      `Connected workspace creation failed. Inspect ${directory} and ${nativeWorkspace}; existing contents are preserved. ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

/** Read current roots, source pins and native file location before dispatching any command. */
export async function resolveConnectedWorkspace(options: {
  bindingPath: string;
  repoRoot: string;
  projectRoot?: string;
  currentSource: SourceIdentity;
  sourceLock: SourceIdentity;
}) {
  const binding = bindingSchema.parse(JSON.parse(await fs.readFile(options.bindingPath, 'utf8')));
  const root = await fs.realpath(options.repoRoot);
  const boundRoot = await fs.realpath(binding.sourceRepo);
  if (!samePath(root, boundRoot))
    throw new Error('Connected workspace belongs to a different source repository.');
  for (const identity of [binding.source, options.sourceLock]) {
    if (
      identity.studioVersion !== options.currentSource.studioVersion ||
      identity.sourceDigest !== options.currentSource.sourceDigest
    ) {
      throw new Error(
        'Connected workspace or source lock is stale. Review contract/source changes before deliberately rebinding.',
      );
    }
  }
  const endpoint = localMcpEndpoint(binding.endpoint).mcpUrl.toString();
  const configuredRoot =
    options.projectRoot ??
    (binding.projectsRoot ? (process.env.OGRAF_PROJECTS_ROOT ?? binding.projectsRoot) : root);
  const projectsRoot = await getProjectsRoot(root, {
    ...process.env,
    OGRAF_PROJECTS_ROOT: configuredRoot,
  });
  if (binding.projectsRoot && !samePath(projectsRoot, await fs.realpath(binding.projectsRoot)))
    throw new Error('Connected workspace projects root changed; rebind explicitly after review.');
  const expectedFile = path.resolve(projectsRoot, binding.designPath);
  const designFile = await fs.realpath(expectedFile);
  if (!isPathInside(projectsRoot, designFile) || !samePath(designFile, expectedFile))
    throw new Error(
      'Connected design must retain its own native path inside the configured projects root.',
    );
  if (!(await fs.stat(designFile)).isFile()) throw new Error('Connected design is not a file.');
  return {
    binding,
    root,
    projectsRoot,
    designFile,
    endpoint,
    assetsDirectory: path.join(path.dirname(designFile), 'assets'),
    evidenceDirectory: path.join(path.dirname(designFile), 'evidence'),
  };
}
