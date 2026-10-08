// Shared prepare/start/probe workflow for the OGraf projects monorepo.
// Every source (Studio) operation is delegated to the design-kit CLI in the Studio source
// checkout; this module only composes existing commands, stages supplied references and
// reports readiness. It never authors design content, writes `.ogs`/playout artifacts or
// mutates Studio contracts.
//
// Portability: the Studio checkout is expected as a sibling of this projects root. Bindings,
// output and generated guidance are repository-relative; nothing here persists machine-absolute
// project/source/tool paths. Browser runtime paths are computed at execution and only reported.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

export const STARTER_SCRIPT = 'scripts/design-kit/cli.ts';
export const PROBE_SCRIPT = 'scripts/design-kit/probe-launcher.ts';
export const WORKSPACES_DIR = 'design-workspaces';
export const REFERENCES_DIR = 'references';
export const BRIEF_REFERENCES_MARKER = '<!-- supplied-references -->';
export const DEFAULT_ENDPOINT = 'http://127.0.0.1:4318/mcp';
export const EDITOR_URL = 'http://127.0.0.1:5173/';
export const READINESS_THRESHOLDS = ['transport', 'editor', 'certification'];
export const GENERATED_REF_FILES = ['AGENTS.md', 'BRIEF.md'];
// Project-local discovery dirs and the canonical skills a standalone session should be routed to.
export const LOCAL_SKILL_DIRS = ['.agents/skills', '.omp/skills'];
export const LOCAL_ROUTER_SKILLS = [
  {
    name: 'ograf-authoring',
    canonical: ({ sourceRoot }) => path.join(sourceRoot, 'skills', 'ograf-authoring', 'SKILL.md'),
    description:
      'Routes this standalone OGraf project to the canonical, source-locked native authoring skill in the Studio checkout.',
  },
  {
    name: 'ograf-project-workflow',
    canonical: ({ projectsRoot }) =>
      path.join(projectsRoot, '.agents', 'skills', 'ograf-project-workflow', 'SKILL.md'),
    description:
      'Routes this standalone OGraf project to the canonical automated project workflow skill in the projects root.',
  },
];

// Mirrors the design-kit workspace scaffold rule (lowercase, no reserved device names).
const WORKSPACE_NAME = /^[a-z0-9][a-z0-9_-]{0,63}$/;
const RESERVED_DEVICE = /^(con|prn|aux|nul|com[0-9]|lpt[0-9])$/i;

/** Repository-relative, forward-slash path (never a cwd-relative or absolute reference). */
export function repoPath(from, target) {
  return path.relative(from, target).split(path.sep).join('/');
}

/** Resolve a binding value against the projects root, never against process.cwd(). */
export function resolveBinding(projectsRoot, value, fallback) {
  const raw = value ?? fallback;
  if (raw === undefined) throw new Error('Binding value is required.');
  if (path.isAbsolute(raw)) return path.resolve(raw);
  return path.resolve(projectsRoot, raw);
}

export function assertWorkspaceName(name) {
  if (typeof name !== 'string' || !WORKSPACE_NAME.test(name) || RESERVED_DEVICE.test(name))
    throw new Error(
      'Use a simple lowercase project name (letters, numbers, hyphens; not a reserved device name).',
    );
  return name;
}

function optionValue(argv, index, name) {
  const value = argv[index + 1];
  if (value === undefined || value.startsWith('--'))
    throw new Error(`Option ${name} requires a value.`);
  return value;
}

function assertReadinessThreshold(value) {
  if (!READINESS_THRESHOLDS.includes(value))
    throw new Error('--require must be transport, editor, or certification.');
  return value;
}

/** Parse `prepare <slug> [--mockup <path>]... [--restart-mcp] [--require <threshold>]`. */
export function parsePrepareArgs(argv) {
  const parsed = { slug: undefined, mockups: [], restartMcp: false, require: 'certification' };
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (token === '--mockup') {
      parsed.mockups.push(optionValue(argv, index, token));
      index++;
    } else if (token === '--restart-mcp') {
      parsed.restartMcp = true;
    } else if (token === '--require') {
      parsed.require = assertReadinessThreshold(optionValue(argv, index, token));
      index++;
    } else if (token.startsWith('--')) {
      throw new Error(`Unknown option ${token}.`);
    } else if (parsed.slug === undefined) {
      parsed.slug = token;
    } else {
      throw new Error('prepare accepts exactly one project name.');
    }
  }
  if (parsed.slug === undefined) throw new Error('Usage: prepare <name> [--mockup <path>]...');
  assertWorkspaceName(parsed.slug);
  return parsed;
}

/** Parse `start [--restart-mcp] [--require <threshold>] [--url <endpoint>]`. */
export function parseStartArgs(argv) {
  const parsed = { restartMcp: false, require: 'certification', endpoint: undefined };
  for (let index = 0; index < argv.length; index++) {
    const token = argv[index];
    if (token === '--restart-mcp') parsed.restartMcp = true;
    else if (token === '--require') {
      parsed.require = assertReadinessThreshold(optionValue(argv, index, token));
      index++;
    } else if (token === '--url') {
      parsed.endpoint = optionValue(argv, index, token);
      index++;
    } else {
      throw new Error(`Unknown option ${token}.`);
    }
  }
  return parsed;
}

/** Validate supplied mockup paths before anything is created; reject missing files and name collisions. */
const IMAGE_FILE = /\.(avif|bmp|gif|jpe?g|png|svg|tiff?|webp)$/i;
export function discoverMockupFolder(projectsRoot, projectDir) {
  const directory = path.resolve(projectDir);
  const mockupDir = path.join(directory, 'mockup');
  const candidates = [];
  const walk = (dir, rootOnly) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch (error) {
      if (error.code === 'ENOENT') return;
      throw error;
    }
    for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      if (entry.name.startsWith('.')) continue;
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        if (!rootOnly && entry.name !== 'assets' && entry.name !== 'evidence') walk(full, false);
      } else if (!rootOnly || IMAGE_FILE.test(entry.name)) candidates.push(full);
    }
  };
  walk(mockupDir, false);
  walk(directory, true);
  return candidates
    .map((file) => repoPath(path.resolve(projectsRoot), file))
    .sort((a, b) => {
      const aBase = path.basename(a);
      const bBase = path.basename(b);
      const aMain = /^main(\.[a-z0-9]+)?$/i.test(aBase);
      const bMain = /^main(\.[a-z0-9]+)?$/i.test(bBase);
      if (aMain !== bMain) return aMain ? -1 : 1;
      return a < b ? -1 : 1;
    });
}

export function resolveMockupInputs(projectsRoot, requested) {
  const root = path.resolve(projectsRoot);
  const seen = new Map();
  const inputs = [];
  const add = (requestedAs, real) => {
    const stat = fs.statSync(real);
    if (stat.size === 0) throw new Error(`Mockup reference is empty: ${requestedAs}`);
    const name = path.basename(real);
    const key = process.platform === 'win32' ? name.toLowerCase() : name;
    const previous = seen.get(key);
    if (previous)
      throw new Error(
        `Mockup references collide on ${name}: ${previous.requestedAs} and ${requestedAs}. Rename or supply one.`,
      );
    const withinProjectsRoot = repoPath(root, real);
    const input = {
      name,
      requestedAs,
      sourcePath: real,
      copiedFrom: withinProjectsRoot.startsWith('..') ? undefined : withinProjectsRoot,
      bytes: stat.size,
    };
    seen.set(key, input);
    inputs.push(input);
  };
  for (const requestedAs of requested) {
    if (typeof requestedAs !== 'string' || requestedAs.trim() === '')
      throw new Error('--mockup requires a non-empty path.');
    const resolved = path.isAbsolute(requestedAs)
      ? path.resolve(requestedAs)
      : path.resolve(root, requestedAs);
    let stat;
    try {
      stat = fs.statSync(resolved);
    } catch (error) {
      if (error && error.code === 'ENOENT')
        throw new Error(`Mockup reference not found: ${requestedAs}`);
      throw error;
    }
    if (stat.isDirectory()) {
      let count = 0;
      const walk = (dir) => {
        let entries = fs.readdirSync(dir, { withFileTypes: true });
        for (const entry of entries.sort((a, b) => (a.name < b.name ? -1 : 1))) {
          if (entry.name.startsWith('.')) continue;
          const full = path.join(dir, entry.name);
          if (entry.isDirectory()) walk(full);
          else {
            const realMember = fs.realpathSync(full);
            const relative = repoPath(root, realMember);
            const memberRequested = relative.startsWith('..')
              ? path.basename(realMember)
              : relative;
            add(memberRequested, realMember);
            count++;
          }
        }
      };
      walk(resolved);
      if (count === 0) throw new Error(`Mockup reference folder contains no files: ${requestedAs}`);
    } else {
      add(requestedAs, fs.realpathSync(resolved));
    }
  }
  return inputs;
}

export function resolvePrepareSlot(projectsRoot, slug) {
  assertWorkspaceName(slug);
  const target = path.join(path.resolve(projectsRoot), WORKSPACES_DIR, slug);
  let stat;
  try {
    stat = fs.lstatSync(target);
  } catch (error) {
    if (error && error.code === 'ENOENT') return { directory: target, adopted: false };
    throw error;
  }
  if (stat.isSymbolicLink())
    throw new Error(
      `Refusing to adopt linked project slot ${path.join(WORKSPACES_DIR, slug)}; project directories must live inside the projects root.`,
    );
  if (!stat.isDirectory())
    throw new Error(
      `Refusing to overwrite project slot ${path.join(WORKSPACES_DIR, slug)} (not a directory); choose another name.`,
    );
  if (fs.existsSync(path.join(target, 'graphic.design.json')))
    throw new Error(
      `Project ${path.join(WORKSPACES_DIR, slug)} is already initialized; use start (or authoring) instead of prepare.`,
    );
  return { directory: target, adopted: true };
}

/** Copy supplied originals verbatim into assets/references with a name/hash/provenance manifest. */
export async function stageReferences({ projectDir, inputs, now = new Date() }) {
  const workspaceReal = await fsp.realpath(projectDir);
  const workspaceName = path.basename(workspaceReal);
  const referencesDir = path.join(workspaceReal, 'assets', REFERENCES_DIR);
  await fsp.mkdir(referencesDir, { recursive: true });
  const entries = [];
  for (const input of inputs) {
    const destination = path.join(referencesDir, input.name);
    try {
      await fsp.copyFile(input.sourcePath, destination, fs.constants.COPYFILE_EXCL);
    } catch (error) {
      if (error && error.code === 'EEXIST')
        throw new Error(`Refusing to overwrite existing reference: ${destination}`);
      throw error;
    }
    const bytes = await fsp.readFile(destination);
    const sha256 = createHash('sha256').update(bytes).digest('hex');
    if (bytes.byteLength !== input.bytes)
      throw new Error(`Copied reference size differs from source: ${input.requestedAs}`);
    // Provenance stays portable: an outside-the-root original is identified by basename + hash,
    // never by the machine path the caller happened to type.
    const external = !input.copiedFrom;
    entries.push({
      name: input.name,
      path: `${WORKSPACES_DIR}/${workspaceName}/assets/${REFERENCES_DIR}/${input.name}`,
      sha256,
      bytes: bytes.byteLength,
      provenance: {
        requestedAs: input.copiedFrom ?? input.name,
        copiedFrom: input.copiedFrom ?? null,
        withinProjectsRoot: !external,
        role: external ? 'external-supplied-reference-original' : 'supplied-reference-original',
      },
    });
  }
  const manifest = {
    schemaVersion: 1,
    kind: 'supplied-mockup-references',
    project: workspaceName,
    workspace: `${WORKSPACES_DIR}/${workspaceName}`,
    createdAt: now.toISOString(),
    entries,
    scope:
      'Verbatim copies of caller-supplied reference files. Integrity/provenance only; no authored design, approval or acceptance is implied.',
  };
  const manifestPath = path.join(referencesDir, 'MANIFEST.json');
  await fsp.writeFile(manifestPath, JSON.stringify(manifest, null, 2) + '\n', { flag: 'wx' });
  const guidancePath = path.join(referencesDir, 'README.md');
  await fsp.writeFile(guidancePath, referenceGuidance(manifest), { flag: 'wx' });
  const briefPath = path.join(workspaceReal, 'BRIEF.md');
  const briefAugmented = await augmentBrief({ briefPath, manifest });
  return { referencesDir, manifestPath, guidancePath, briefPath, briefAugmented, manifest };
}

/** Point the generated brief at the staged reference inventory without rewriting authored fields. */
async function augmentBrief({ briefPath, manifest }) {
  let text;
  try {
    text = await fsp.readFile(briefPath, 'utf8');
  } catch (error) {
    if (error && error.code === 'ENOENT') return false;
    throw error;
  }
  if (text.includes(BRIEF_REFERENCES_MARKER)) return false;
  const list = manifest.entries.length
    ? manifest.entries.map((entry) => `- \`${entry.path}\` — sha256 \`${entry.sha256}\``).join('\n')
    : '- None supplied yet; record intended references here before authoring.';
  await fsp.appendFile(
    briefPath,
    `\n${BRIEF_REFERENCES_MARKER}\n## Supplied references (staged by prepare)\n\n${list}\n\n` +
      `Integrity/provenance: \`assets/${REFERENCES_DIR}/MANIFEST.json\`; review guidance: \`assets/${REFERENCES_DIR}/README.md\`.\n` +
      'These are reference input only. Record per-feature authority decisions in `evidence/acceptance-ledger.json`.\n',
  );
  return true;
}

export function referenceGuidance(manifest) {
  const list = manifest.entries.length
    ? manifest.entries
        .map((entry) => `- \`${entry.path}\` (sha256 ${entry.sha256}, ${entry.bytes} bytes)`)
        .join('\n')
    : '- No reference files were supplied; record intended references in BRIEF.md before authoring.';
  return `# Supplied references

Verbatim caller-supplied reference originals for \`${manifest.project}\`, staged by \`node tools/ograf.mjs prepare\`.
They are reference input, not authored design, and were copied without resizing or conversion.

${list}

Compare design decisions against these files during visual review. Record per-feature authority in
\`evidence/acceptance-ledger.json\` \`references\`/\`authorityDecisions\` using these hashes and repository-relative
paths; the ledger, not this folder, carries approval state. Import resources into the native design through
Studio MCP and keep .ogs as the editable master. Do not hand-edit this manifest or the copied bytes.
`;
}

/** Local stdio MCP configuration pointing at the shared bootstrap with a project-relative path. */
export function buildLocalMcpConfigs({ toolsBootstrap }) {
  const codexToml = `[mcp_servers.ograf-studio]\ncommand = "node"\nargs = ["${toolsBootstrap}"]\nstartup_timeout_sec = 300\ntool_timeout_sec = 300\n`;
  const ompJson =
    JSON.stringify(
      {
        $schema:
          'https://raw.githubusercontent.com/can1357/oh-my-pi/main/packages/coding-agent/src/config/mcp-schema.json',
        mcpServers: {
          'ograf-studio': {
            type: 'stdio',
            command: 'node',
            args: [toolsBootstrap],
            timeout: 300000,
          },
        },
      },
      null,
      2,
    ) + '\n';
  return { codexToml, ompJson };
}

/** Router SKILL.md that points at a canonical skill by a path relative to the router itself. */
export function routerSkill({ name, description, link }) {
  return `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name} (project router)\n\nCanonical skill: \`${link}\`\n\nResolve that path relative to this file and read it before acting; it is the current source-locked skill for this project. Never rely on a stored absolute path.\n`;
}

/** Add project-local MCP configs and skill routers so a standalone session in the project works. */
export async function stageLocalRouting({ projectDir, projectsRoot, sourceRoot }) {
  const projectReal = await fsp.realpath(projectDir);
  const toolsBootstrap = repoPath(
    projectReal,
    path.join(projectsRoot, 'tools', 'mcp-bootstrap.mjs'),
  );
  const configs = buildLocalMcpConfigs({ toolsBootstrap });
  const writes = [
    { file: path.join(projectReal, '.codex', 'config.toml'), text: configs.codexToml },
    { file: path.join(projectReal, '.omp', 'mcp.json'), text: configs.ompJson },
  ];
  const routers = [];
  for (const dir of LOCAL_SKILL_DIRS) {
    for (const skill of LOCAL_ROUTER_SKILLS) {
      const canonical = skill.canonical({ projectsRoot, sourceRoot });
      if (!fs.existsSync(canonical))
        throw new Error(
          `Canonical skill for router ${skill.name} is missing: ${repoPath(projectsRoot, canonical)}`,
        );
      const routerDir = path.join(projectReal, ...dir.split('/'), skill.name);
      routers.push({ name: skill.name, discovery: dir, link: repoPath(routerDir, canonical) });
      writes.push({
        file: path.join(routerDir, 'SKILL.md'),
        text: routerSkill({
          name: skill.name,
          description: skill.description,
          link: repoPath(routerDir, canonical),
        }),
      });
    }
  }
  for (const { file, text } of writes) {
    await fsp.mkdir(path.dirname(file), { recursive: true });
    try {
      await fsp.writeFile(file, text, { flag: 'wx' });
    } catch (error) {
      if (error && error.code === 'EEXIST')
        throw new Error(
          `Refusing to overwrite existing project file: ${repoPath(projectReal, file)}`,
        );
      throw error;
    }
  }
  return {
    toolsBootstrap,
    mcpConfigs: {
      codex: repoPath(projectsRoot, path.join(projectReal, '.codex', 'config.toml')),
      omp: repoPath(projectsRoot, path.join(projectReal, '.omp', 'mcp.json')),
    },
    routers,
  };
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Normalize legacy machine-absolute source/projects paths in generated docs into
 * workspace-relative forward-slash links (root plus its remaining segments). The current source
 * generator already emits workspace-relative guidance, so this only repairs older workspaces and
 * hand-written refs; generated wording is never rewritten here. Segment tails admit dots only
 * between word characters so a trailing sentence period is never swallowed, and the trailing
 * `(?![\w-])` guard keeps a longer sibling path that merely shares the root prefix untouched.
 */
export async function relativizeGeneratedRefs({ projectDir, projectsRoot, sourceRoot }) {
  const workspaceReal = await fsp.realpath(projectDir);
  const segment = '[\\w~-]+(?:\\.[\\w~-]+)*';
  const rewritten = [];
  for (const name of GENERATED_REF_FILES) {
    const file = path.join(workspaceReal, name);
    let text;
    try {
      text = await fsp.readFile(file, 'utf8');
    } catch (error) {
      if (error && error.code === 'ENOENT') continue;
      throw error;
    }
    const original = text;
    for (const absolute of [sourceRoot, projectsRoot]) {
      const variants = new Set([
        absolute,
        absolute.split(path.sep).join('/'),
        absolute.split('/').join(path.sep),
      ]);
      for (const variant of variants) {
        if (!variant) continue;
        const pattern = new RegExp(
          `${escapeRegExp(variant)}((?:[\\\\/]${segment})*)(?![\\w-])`,
          'g',
        );
        text = text.replace(pattern, (_match, tail) =>
          repoPath(workspaceReal, tail ? absolute + tail.replace(/[\\/]/g, path.sep) : absolute),
        );
      }
    }
    if (text !== original) {
      await fsp.writeFile(file, text);
      rewritten.push(name);
    }
  }
  return rewritten;
}

/** Canonical skill/contract routes (projects-root-relative) so an agent can author without another contract. */
export function launchGuidance({ projectsRoot, sourceRoot, slug, endpoint = DEFAULT_ENDPOINT }) {
  const workspace = `${WORKSPACES_DIR}/${slug}`;
  const fromRoot = (target) => repoPath(projectsRoot, target);
  return {
    resolvedFrom: 'projectsRoot',
    skill: fromRoot(path.join(sourceRoot, 'skills', 'ograf-authoring', 'SKILL.md')),
    skillLink: fromRoot(path.join(projectsRoot, '.agents', 'skills', 'ograf-authoring')),
    skillLinkTarget: fromRoot(path.join(sourceRoot, 'skills', 'ograf-authoring')),
    authoringProtocol: fromRoot(path.join(sourceRoot, 'design-kit', 'AUTHORING_PROTOCOL.md')),
    creativeAgentPrompt: fromRoot(path.join(sourceRoot, 'design-kit', 'CREATIVE_AGENT_PROMPT.md')),
    designReviewChecklist: fromRoot(
      path.join(sourceRoot, 'design-kit', 'DESIGN_REVIEW_CHECKLIST.md'),
    ),
    generatedContracts: fromRoot(path.join(sourceRoot, 'design-kit', 'generated')),
    workspace,
    designFile: `${workspace}/graphic.design.json`,
    brief: `${workspace}/BRIEF.md`,
    ledger: `${workspace}/evidence/acceptance-ledger.json`,
    references: `${workspace}/assets/${REFERENCES_DIR}`,
    endpoint,
    routes: {
      info: 'node tools/ograf.mjs info',
      prepare: 'node tools/ograf.mjs prepare <name> [--mockup <path>]...',
      start: 'node tools/ograf.mjs start',
      checkLock: 'node tools/ograf.mjs check-lock',
      validate: `node tools/ograf.mjs validate ${workspace}/graphic.design.json`,
      diagnose: 'node tools/ograf.mjs diagnose --require certification',
      probe: `node tools/ograf.mjs probe --design ${workspace}/graphic.design.json [--certify] [--frames <n>]`,
      apply: `node tools/ograf.mjs apply ${workspace}/graphic.design.json`,
    },
  };
}

/** Absolute roots only: a relative value would resolve against whatever cwd runs the wrapper. */
function absoluteRoots({ sourceRoot, projectsRoot }) {
  if (!path.isAbsolute(sourceRoot) || !path.isAbsolute(projectsRoot))
    throw new Error(
      'Source and projects roots must be absolute paths; a relative root would resolve against an unrelated cwd and cannot be exported as a process root.',
    );
  return { sourceRoot: path.resolve(sourceRoot), projectsRoot: path.resolve(projectsRoot) };
}

/** Source invocation for the design-kit CLI (cwd + both root env vars; source stays authoritative). */
export function buildSourceInvocation({
  sourceRoot,
  projectsRoot,
  script = STARTER_SCRIPT,
  forwarded = [],
}) {
  const roots = absoluteRoots({ sourceRoot, projectsRoot });
  return {
    script: path.join(roots.sourceRoot, script),
    forwarded,
    cwd: roots.sourceRoot,
    env: {
      ...process.env,
      OGRAF_PROJECTS_ROOT: roots.projectsRoot,
      OGRAF_WORKSPACE_ROOT: roots.projectsRoot,
    },
  };
}

function runSource({ sourceRoot, projectsRoot, script = STARTER_SCRIPT, forwarded = [] }) {
  const invocation = buildSourceInvocation({ sourceRoot, projectsRoot, script, forwarded });
  const result = spawnSync(process.execPath, ['--import', 'tsx', invocation.script, ...forwarded], {
    cwd: invocation.cwd,
    env: invocation.env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  if (result.error) throw result.error;
  const stdout = result.stdout ?? '';
  const stderr = result.stderr ?? '';
  if (result.status !== 0) {
    const detail = [stdout.trim(), stderr.trim()]
      .filter(Boolean)
      .join('\n')
      .split('\n')
      .slice(-12)
      .join('\n');
    throw new Error(
      `Source ${forwarded[0]} failed (exit ${result.status ?? 'null'})${detail ? `:\n${detail}` : '.'}`,
    );
  }
  return { stdout, stderr, status: result.status };
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function powershell() {
  for (const candidate of ['pwsh', 'powershell']) {
    const probe = spawnSync(
      candidate,
      ['-NoProfile', '-Command', '$PSVersionTable.PSVersion.Major'],
      {
        encoding: 'utf8',
      },
    );
    if (!probe.error && probe.status === 0) return candidate;
  }
  throw new Error(
    'Neither pwsh nor powershell is available to launch the Studio services wrapper.',
  );
}

export function serviceEnvironment(inherited = process.env) {
  const env = { ...inherited };
  if (process.platform === 'win32' && !env.PATHEXT)
    env.PATHEXT = '.COM;.EXE;.BAT;.CMD;.VBS;.VBE;.JS;.JSE;.WSF;.WSH;.MSC';
  return env;
}

function startServices({ projectsRoot, restartMcp = false }) {
  const wrapper = path.join(projectsRoot, 'tools', 'start-studio.ps1');
  if (!fs.existsSync(wrapper))
    throw new Error(`Missing Studio services wrapper: ${repoPath(projectsRoot, wrapper)}`);
  const args = [
    '-NoProfile',
    '-NonInteractive',
    '-ExecutionPolicy',
    'Bypass',
    '-File',
    wrapper,
    '-NodeExe',
    process.execPath,
  ];
  if (restartMcp) args.push('-RestartMcp');
  // MCP SDK's Windows whitelist omits PATHEXT. PowerShell caches executable lookup at launch.
  const env = serviceEnvironment();
  const result = spawnSync(powershell(), args, {
    cwd: path.dirname(wrapper),
    env,
    encoding: 'utf8',
  });
  if (result.error) throw result.error;
  const stdout = (result.stdout ?? '').trim();
  const stderr = (result.stderr ?? '').trim();
  if (result.status !== 0)
    throw new Error(
      `Studio services wrapper failed (exit ${result.status ?? 'null'}):\n${[stderr, stdout].filter(Boolean).join('\n').split('\n').slice(-12).join('\n')}`,
    );
  const logs = path.join(projectsRoot, '.logs');
  return {
    wrapper: repoPath(projectsRoot, wrapper),
    stdout,
    stderr,
    logs: repoPath(projectsRoot, logs),
    mcpLog: `${repoPath(projectsRoot, logs)}/mcp.err.log`,
    editorLog: `${repoPath(projectsRoot, logs)}/editor.err.log`,
  };
}

/** Browser adapter is a sibling module; the specifier stays relative (no absolute import). */
async function loadBrowserRuntime() {
  try {
    return await import('./browser-runtime.mjs');
  } catch (error) {
    throw new Error(
      `Browser runtime module tools/browser-runtime.mjs is unavailable: ${error instanceof Error ? error.message : String(error)}`,
    );
  }
}

async function ensureEditorBrowser({ projectsRoot, sourceRoot, endpoint, editorUrl = EDITOR_URL }) {
  const runtime = await loadBrowserRuntime();
  if (typeof runtime.ensureEditorBrowser !== 'function')
    throw new Error('Browser runtime does not export ensureEditorBrowser.');
  return runtime.ensureEditorBrowser({ projectsRoot, sourceRoot, endpoint, editorUrl });
}

/** Poll the canonical diagnose command until the requested threshold is met or attempts run out. */
async function diagnoseReadiness({
  sourceRoot,
  projectsRoot,
  endpoint,
  require: required,
  attempts = 24,
  delayMs = 2500,
}) {
  const history = [];
  for (let attempt = 1; attempt <= attempts; attempt++) {
    const result = spawnSync(
      process.execPath,
      [
        '--import',
        'tsx',
        path.join(sourceRoot, STARTER_SCRIPT),
        'diagnose',
        '--url',
        endpoint,
        '--require',
        required,
      ],
      {
        cwd: sourceRoot,
        env: buildSourceInvocation({ sourceRoot, projectsRoot }).env,
        encoding: 'utf8',
      },
    );
    if (result.error) throw result.error;
    const stdout = (result.stdout ?? '').trim();
    let report;
    try {
      report = stdout ? JSON.parse(stdout) : undefined;
    } catch {
      report = undefined;
    }
    history.push({ attempt, status: result.status, report, stderr: (result.stderr ?? '').trim() });
    if (result.status === 0) return { satisfied: true, attempts: attempt, report, history };
    if (attempt < attempts) await delay(delayMs);
  }
  const last = history.at(-1);
  if (!last?.report)
    throw new Error(
      `diagnose --require ${required} produced no readiness report after ${attempts} attempts:\n${(last?.stderr ?? '').split('\n').slice(-8).join('\n')}`,
    );
  return { satisfied: false, attempts, report: last.report, history };
}

/** start-studio wrapper + owned browser adapter + canonical diagnose readiness. */
export async function runReadyPipeline({
  projectsRoot,
  sourceRoot,
  endpoint = DEFAULT_ENDPOINT,
  require: required = 'certification',
  restartMcp = false,
}) {
  const services = startServices({ projectsRoot, restartMcp });
  const browser = await ensureEditorBrowser({ projectsRoot, sourceRoot, endpoint });
  const diagnose = await diagnoseReadiness({
    sourceRoot,
    projectsRoot,
    endpoint,
    require: required,
  });
  return { services, browser, diagnose };
}

function browserReport(browser) {
  return {
    playwrightModule: browser.playwrightModule,
    executable: browser.executable,
    started: browser.started,
    workerPid: browser.workerPid,
    logPath: browser.logPath,
    readiness: browser.readiness,
    mcpHealth: browser.mcpHealth,
  };
}

export async function runStart({
  projectsRoot,
  sourceRoot,
  args = [],
  endpoint = DEFAULT_ENDPOINT,
}) {
  const parsed = parseStartArgs(args);
  const roots = absoluteRoots({ sourceRoot, projectsRoot });
  const target = parsed.endpoint ?? endpoint;
  const pipeline = await runReadyPipeline({
    ...roots,
    endpoint: target,
    require: parsed.require,
    restartMcp: parsed.restartMcp,
  });
  return {
    command: 'start',
    status: pipeline.diagnose.satisfied ? 'READY' : 'NOT_READY',
    ready: pipeline.diagnose.satisfied,
    endpoint: target,
    editorUrl: EDITOR_URL,
    required: parsed.require,
    services: {
      wrapper: pipeline.services.wrapper,
      logs: pipeline.services.logs,
      mcpLog: pipeline.services.mcpLog,
      editorLog: pipeline.services.editorLog,
      launcherOutput: pipeline.services.stdout,
    },
    browser: browserReport(pipeline.browser),
    readiness: pipeline.diagnose.report,
    attempts: pipeline.diagnose.attempts,
  };
}

export async function runPrepare({
  projectsRoot,
  sourceRoot,
  args = [],
  config = {},
  ensureBrowser = true,
}) {
  const parsed = parsePrepareArgs(args);
  const endpoint = config.endpoint ?? DEFAULT_ENDPOINT;
  const roots = absoluteRoots({ sourceRoot, projectsRoot });
  // Refuse existing slots and invalid references before any source command runs.
  const slot = resolvePrepareSlot(roots.projectsRoot, parsed.slug);
  const requested = parsed.mockups.length
    ? parsed.mockups
    : slot.adopted
      ? discoverMockupFolder(roots.projectsRoot, slot.directory)
      : [];
  const inputs = resolveMockupInputs(roots.projectsRoot, requested);

  runSource({ ...roots, forwarded: ['check-lock'] });
  runSource({ ...roots, forwarded: ['init-workspace', parsed.slug] });

  const realProjects = await fsp.realpath(roots.projectsRoot);
  const projectDir = path.join(realProjects, WORKSPACES_DIR, parsed.slug);
  const realProject = await fsp.realpath(projectDir);
  const relativeProject = repoPath(realProjects, realProject);
  if (relativeProject.startsWith('..') || path.isAbsolute(relativeProject))
    throw new Error('Created project escaped the projects root.');

  // Generated guidance already resolves from the workspace base; this only repairs legacy absolute
  // refs, so reference originals and local routing are staged after it.
  const relativized = await relativizeGeneratedRefs({
    projectDir: realProject,
    projectsRoot: realProjects,
    sourceRoot: roots.sourceRoot,
  });
  const staged = await stageReferences({ projectDir: realProject, inputs });
  const local = await stageLocalRouting({
    projectDir: realProject,
    projectsRoot: realProjects,
    sourceRoot: roots.sourceRoot,
  });
  const pipeline = ensureBrowser
    ? await runReadyPipeline({
        projectsRoot: realProjects,
        sourceRoot: roots.sourceRoot,
        endpoint,
        require: parsed.require,
        restartMcp: parsed.restartMcp,
      })
    : undefined;

  return {
    command: 'prepare',
    status: pipeline
      ? pipeline.diagnose.satisfied
        ? 'PREPARED_READY'
        : 'PREPARED_NOT_READY'
      : 'PREPARED',
    ready: pipeline ? pipeline.diagnose.satisfied : undefined,
    endpoint,
    required: parsed.require,
    project: {
      name: parsed.slug,
      directory: relativeProject,
      adopted: slot.adopted,
      designFile: `${relativeProject}/graphic.design.json`,
      brief: `${relativeProject}/BRIEF.md`,
      ledger: `${relativeProject}/evidence/acceptance-ledger.json`,
      referencesDir: repoPath(realProjects, staged.referencesDir),
      referencesManifest: repoPath(realProjects, staged.manifestPath),
      referencesReadme: repoPath(realProjects, staged.guidancePath),
      references: staged.manifest.entries,
      briefAugmented: staged.briefAugmented,
      relativeRefsRewritten: relativized,
    },
    local: {
      mcpConfigs: local.mcpConfigs,
      toolsBootstrap: local.toolsBootstrap,
      skillRouters: local.routers,
    },
    services: pipeline
      ? {
          wrapper: pipeline.services.wrapper,
          logs: pipeline.services.logs,
          mcpLog: pipeline.services.mcpLog,
          editorLog: pipeline.services.editorLog,
          launcherOutput: pipeline.services.stdout,
        }
      : undefined,
    browser: pipeline ? browserReport(pipeline.browser) : undefined,
    readiness: pipeline?.diagnose.report,
    attempts: pipeline?.diagnose.attempts,
    guidance: launchGuidance({
      projectsRoot: realProjects,
      sourceRoot,
      slug: parsed.slug,
      endpoint,
    }),
  };
}

/** Resolve a relative `--design` against the projects root; the source launcher receives absolute. */
export function resolveProbeDesign({ projectsRoot, args = [] }) {
  const resolved = [...args];
  for (let index = 0; index < resolved.length; index++) {
    if (resolved[index] !== '--design') continue;
    const value = resolved[index + 1];
    if (value === undefined || value.startsWith('--')) continue;
    if (!path.isAbsolute(value)) resolved[index + 1] = path.resolve(projectsRoot, value);
    index++;
  }
  return resolved;
}

/** Inject pinned browser module/executable only when the caller did not supply them. */
export async function autoprovisionProbeArgs({ projectsRoot, args = [] }) {
  const hasFlag = (name) => args.some((value) => value === name);
  if (hasFlag('--playwright-module') && hasFlag('--executable')) return args;
  const runtime = await loadBrowserRuntime();
  if (typeof runtime.ensureBrowserRuntime !== 'function')
    throw new Error('Browser runtime does not export ensureBrowserRuntime.');
  const provisioned = await runtime.ensureBrowserRuntime({ projectsRoot });
  const injected = [...args];
  if (!hasFlag('--playwright-module'))
    injected.push('--playwright-module', provisioned.playwrightModule);
  if (!hasFlag('--executable')) injected.push('--executable', provisioned.executable);
  return injected;
}
