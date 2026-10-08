import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pendingAcceptanceLedger } from './acceptance-ledger';
import { assertCanonicalChildDirectory, isPathInside } from './project-root';

/** Preserve each run and reject linked evidence directories outside their intended namespace. */
export async function writeExecutionReport(options: {
  repoRoot: string;
  projectRoot?: string;
  inputPath: string;
  command: 'validate' | 'apply';
  report: unknown;
}) {
  const root = await fs.realpath(options.projectRoot ?? options.repoRoot);
  const input = await fs.realpath(options.inputPath);
  let inWorkspace = false;
  let workspaceRootExists = true;
  try {
    await fs.lstat(path.join(root, 'design-workspaces'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') workspaceRootExists = false;
    else throw error;
  }
  if (workspaceRootExists) {
    const workspaceRoot = await assertCanonicalChildDirectory(
      root,
      path.join(root, 'design-workspaces'),
      'Design workspaces root',
    );
    inWorkspace = isPathInside(workspaceRoot, input);
  }
  let directory: string;
  let realDirectory: string;
  if (inWorkspace) {
    directory = path.join(path.dirname(input), 'evidence');
    await fs.mkdir(directory, { recursive: true });
    realDirectory = await fs.realpath(directory);
  } else {
    const designKitRoot = path.join(root, 'design-kit');
    try {
      await fs.mkdir(designKitRoot);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    const canonicalKit = await assertCanonicalChildDirectory(root, designKitRoot, 'Project design-kit root');
    const reportsRoot = path.join(canonicalKit, 'reports');
    try {
      await fs.mkdir(reportsRoot);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
    }
    realDirectory = await assertCanonicalChildDirectory(canonicalKit, reportsRoot, 'Project reports root');
    directory = reportsRoot;
  }
  const matches =
    process.platform === 'win32'
      ? realDirectory.toLowerCase() === directory.toLowerCase()
      : realDirectory === directory;
  if (!matches)
    throw new Error(
      'Evidence directory must retain its intended repository path; linked destinations are rejected.',
    );
  const filename = `${path.basename(input, '.json')}.${options.command}.${new Date().toISOString().replace(/[:.]/g, '-')}.${randomUUID()}.json`;
  const reportPath = path.join(realDirectory, filename);
  await fs.writeFile(reportPath, JSON.stringify(options.report, null, 2) + '\n', { flag: 'wx' });
  return reportPath;
}

/** Write an explicitly migrated draft without overwriting or escaping the MCP repository. */
export async function writeDraftMigration(options: {
  repoRoot: string;
  projectRoot?: string;
  outputPath: string;
  draft: unknown;
}) {
  const projectsRoot = options.projectRoot ?? options.repoRoot;
  const output = path.resolve(projectsRoot, options.outputPath);
  const realRoot = await fs.realpath(projectsRoot);
  const realParent = await fs.realpath(path.dirname(output));
  const relative = path.relative(realRoot, realParent);
  if (relative.startsWith('..') || path.isAbsolute(relative))
    throw new Error('Migration output must remain inside the repository.');
  await fs.writeFile(output, JSON.stringify(options.draft, null, 2) + '\n', { flag: 'wx' });
  return output;
}

/** Scaffold a design inside the MCP workspace; never overwrite an existing user's workspace. */
export async function createDesignWorkspace(options: {
  repoRoot: string;
  projectRoot?: string;
  name: string;
  template: unknown;
  source: { studioVersion: string; sourceDigest: string };
}) {
  if (
    !/^[a-z0-9][a-z0-9_-]{0,63}$/.test(options.name) ||
    /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i.test(options.name)
  )
    throw new Error('Use a simple lowercase workspace name (letters, numbers, hyphens).');
  const sourceRoot = await fs.realpath(options.repoRoot);
  const projectsRoot = await fs.realpath(options.projectRoot ?? options.repoRoot);
  const parent = path.join(projectsRoot, 'design-workspaces');
  const directory = path.join(parent, options.name);
  const template: any = structuredClone(options.template);
  if (
    template.target?.sourceDigest !== options.source.sourceDigest ||
    template.target?.studioVersion !== options.source.studioVersion
  )
    throw new Error(
      'Starter template is stale. Review source changes and regenerate examples first.',
    );
  template.stage = 'starter';
  template.formatVersion = 3;
  template.evidenceLedger = { schemaVersion: 1, path: `design-workspaces/${options.name}/evidence/acceptance-ledger.json` };
  template.brief.name = options.name;
  template.brief.intent = 'REPLACE — audience, broadcast purpose, reference and art direction';
  template.brief.limitations.push(
    'Unreviewed local starter; browser, runtime, visual and certification gates are pending.',
  );
  try {
    await fs.mkdir(parent);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error;
  }
  // A linked output directory could escape the configured projects root.
  await assertCanonicalChildDirectory(projectsRoot, parent, 'Design workspaces root');
  await fs.mkdir(directory); // EEXIST is intentional; no partial overwrite or merge.
  await fs.mkdir(path.join(directory, 'assets'));
  await fs.mkdir(path.join(directory, 'evidence'));
  const write = (name: string, text: string) =>
    fs.writeFile(path.join(directory, name), text, { flag: 'wx' });
  const designBytes = Buffer.from(JSON.stringify(template, null, 2) + '\n');
  await write('graphic.design.json', designBytes.toString('utf8'));
  await write('evidence/acceptance-ledger.json', JSON.stringify(pendingAcceptanceLedger(`design-workspaces/${options.name}/graphic.design.json`, designBytes, options.source), null, 2) + '\n');
  await write(
    'BRIEF.md',
    `# ${options.name}\n\nStatus: unreviewed starter.\n\n## Intent and reference\n\nFill audience, broadcast use, reference files, hierarchy and art direction.\n\n## Decisions\n\nFor every domain in ${path.join(sourceRoot, 'design-kit/DESIGN_REVIEW_CHECKLIST.md')} record used, not-needed with reason, or blocked with the exact gap. Blocked items and starter status cannot be presented as production acceptance.\n\n## Assets and operator data\n\nPut actual resources/licenses under assets. Use paths relative to OGRAF_PROJECTS_ROOT in graphic.design.json (design-workspaces/${options.name}/assets/...). Record data limits, missing/long/zero cases and fallback behavior.\n\n## Motion and acceptance\n\nSpecify IN/HOLD/UPDATE/OUT, frame timings and optional rules/actions/media. Numeric/data checks live in graphic.design.json. Browser, runtime, visual and certification evidence remains pending under evidence.\n`,
  );
  await write(
    'AGENTS.md',
    `# Local OGraf design workspace\n\nRead ${path.join(sourceRoot, 'skills/ograf-authoring/SKILL.md')}, ${path.join(sourceRoot, 'design-kit/AUTHORING_PROTOCOL.md')} and ${path.join(sourceRoot, 'design-kit/CREATIVE_AGENT_PROMPT.md')} before native authoring. Use the current generated source lock, feature index and MCP schemas under ${path.join(sourceRoot, 'design-kit/generated')}. Source scripts and contracts stay in the Studio source repository; this project root holds design workspaces and project reports.\n\nWork on this design and its assets. Keep user work and unrelated editor layers intact. Use the configured OGraf MCP connection and verify its workspace/session identity.\n\nThe starter is editable input, not an approved design. Read BRIEF.md and fill graphic.design.json deliberately. Native coordinates, variables and frames are the numeric authority; visual review still establishes appearance and motion quality. Use Studio MCP for live native authoring and certified save/export. Do not fabricate .ogs or playout ZIP files.\n\nRun helpers from the Studio source repository with its installed dependencies. Set OGRAF_PROJECTS_ROOT to ${projectsRoot} so project-relative design and asset paths resolve in this monorepo. Validation reports for designs go to this workspace's evidence directory; non-workspace reports go under ${path.join(projectsRoot, 'design-kit/reports')}.\n\nBefore native browser probes, use ${path.join(sourceRoot, 'design-kit/BROWSER_PROBE.md')} and follow its launcher output/process scope. Read ${path.join(sourceRoot, 'design-kit/VISUAL_STRUCTURE_GUIDE.md')} before assigning parentId or groupId. Verify Start/End opacity and transparent captures independently.\n\nLive application is a separate explicit step. Use the verified local MCP endpoint; it creates a new named session. Browser, runtime, visual and certification gates remain separate.\n`,
  );
  await write(
    'evidence/STATUS.md',
    '# Evidence\n\nNumeric: pending\nData: pending\nBrowser/fonts: pending\nRuntime: pending\nVisual: pending\nCertification: pending\n\nKeep artifact hashes, source identity, payloads and frame/schedule context with evidence.\n',
  );
  await write(
    'assets/README.md',
    '# Assets\n\nPlace actual source files and licenses here. Register them through the native importer using repository-relative paths and checksums.\n',
  );
  return {
    directory,
    designFile: path.join(directory, 'graphic.design.json'),
    status: 'UNREVIEWED_STARTER',
  };
}
