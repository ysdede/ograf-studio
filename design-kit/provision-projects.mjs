#!/usr/bin/env node
/**
 * Provision or update a projects root from design-kit/templates/project-workspace.
 *
 * A projects root owns creative work; this Studio checkout owns contracts, scripts and
 * dependencies. `provision` builds a fresh root. `--update` moves an older root onto the current
 * adapters WITHOUT touching the creative work inside it: a file the operator has edited since it
 * was installed is reported as a conflict and left alone, never overwritten.
 *
 * Usage:
 *   node design-kit/provision-projects.mjs <target-directory>
 *        [--studio-source <studio-checkout>] [--force] [--skip-tests]
 *   node design-kit/provision-projects.mjs --update <target-directory>
 *        [--studio-source <studio-checkout>] [--skip-tests]
 *
 * Exit codes: 0 success, 1 refused or failed, 2 usage error, 3 conflicts need review.
 *
 * Cross-platform: the relative Studio binding is written with forward slashes and read accepting
 * either separator, so one projects root works from Windows and from POSIX.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DEFAULT = path.resolve(HERE, '..');
const TEMPLATE = path.join(HERE, 'templates/project-workspace');
const MANIFEST_REL = '.ograf/adapter-manifest.json';

/** Template file name -> installed file name. Everything else keeps its path. */
const RENAMES = new Map([
  ['ograf-projects.json.template', 'ograf-projects.json'],
  ['AGENTS.md.template', 'AGENTS.md'],
  ['.gitignore.template', '.gitignore'],
]);

/** Seed files: created when absent, then owned by the operator. Never overwritten by --update. */
const SEEDS = new Set(['ograf-projects.json', 'AGENTS.md', '.gitignore']);

/** Directories a root is expected to have, so the layout is discoverable and stable. */
const SKELETON = [
  'design-workspaces',
  'mockups',
  'outputs',
  'archives',
  'assets',
  'design-kit/reports',
];

/** Files that must exist in the Studio checkout for a projects root to be workable. */
const REQUIRED_STUDIO_ENTRIES = [
  'skills/ograf-authoring/SKILL.md',
  'scripts/design-kit/cli.ts',
  'design-kit/generated/source-lock.json',
  'design-kit/BROWSER_PROBE.md',
];

const log = (msg) => console.log(`[provision] ${msg}`);
const posix = (p) => p.split(path.sep).join('/');
const sha256 = (file) => createHash('sha256').update(fs.readFileSync(file)).digest('hex');

function fail(msg, code = 1) {
  console.error(`[provision] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { target: null, studioSource: null, force: false, skipTests: false, update: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--studio-source') out.studioSource = argv[++i];
    else if (arg === '--update') out.update = true;
    else if (arg === '--force') out.force = true;
    else if (arg === '--skip-tests') out.skipTests = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else if (arg.startsWith('-')) fail(`unknown option ${arg}`, 2);
    else if (!out.target) out.target = arg;
    else fail(`unexpected argument ${arg}`, 2);
  }
  return out;
}

function usage() {
  console.log(
    [
      'Provision a projects root from the tracked workspace template.',
      '',
      'Usage:',
      '  node design-kit/provision-projects.mjs <target-directory>',
      '       [--studio-source <studio-checkout>] [--force] [--skip-tests]',
      '  node design-kit/provision-projects.mjs --update <target-directory>',
      '',
      'The target must not exist or must be empty unless --force is given.',
      '--update replaces only adapter files nobody has edited since install, and reports the rest.',
    ].join('\n'),
  );
}

/** Every file the template ships, as template-relative path -> absolute source path. */
function templateFiles(from = TEMPLATE, prefix = '', out = new Map()) {
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const full = path.join(from, entry.name);
    const rel = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) templateFiles(full, rel, out);
    else if (entry.isFile()) out.set(rel, full);
  }
  return out;
}

/** Installed path for a template-relative path, applying the renames. */
function installRel(rel) {
  const parts = rel.split('/');
  const last = parts.pop();
  parts.push(RENAMES.get(last) ?? last);
  return parts.join('/');
}

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function createSkeleton(root) {
  for (const dir of SKELETON) {
    const full = path.join(root, dir);
    fs.mkdirSync(full, { recursive: true });
    // A .gitkeep keeps the location in history while the directory is still empty.
    if (!dir.startsWith('design-kit/')) {
      const keep = path.join(full, '.gitkeep');
      if (!fs.existsSync(keep) && fs.readdirSync(full).length === 0) fs.writeFileSync(keep, '');
    }
  }
}

function run(label, command, args, cwd) {
  log(`${label}: ${path.basename(command)} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: false });
  if (result.error) fail(`${label} could not start: ${result.error.message}`);
  if (result.status !== 0) fail(`${label} failed with exit code ${result.status}`);
}

/**
 * Align the tracked digest pin with the reviewed lock. bootstrap refuses source-lock drift, so a
 * stale pin would otherwise produce a root that reports REPAIR_REQUIRED the moment it is created.
 */
function alignPin(target, lock) {
  const bindingPath = path.join(target, 'ograf-projects.json');
  if (!fs.existsSync(bindingPath)) return;
  const binding = JSON.parse(fs.readFileSync(bindingPath, 'utf8'));
  const previous = binding.expectedSourceDigest ?? null;
  if (previous !== lock.sourceDigest) {
    binding.expectedSourceDigest = lock.sourceDigest;
    fs.writeFileSync(bindingPath, `${JSON.stringify(binding, null, 2)}\n`);
    log(
      `digest pin ${previous ? `${previous.slice(0, 16)}...` : '(none)'} -> ` +
        `${lock.sourceDigest.slice(0, 16)}... (aligned with this Studio's reviewed lock)`,
    );
  }
}

/** Ensure the binding declares the assets location, so it is discoverable rather than implied. */
function declareAssets(target) {
  const bindingPath = path.join(target, 'ograf-projects.json');
  if (!fs.existsSync(bindingPath)) return;
  const binding = JSON.parse(fs.readFileSync(bindingPath, 'utf8'));
  if (binding.assets === 'assets') return;
  const rebuilt = {};
  for (const [key, value] of Object.entries(binding)) {
    rebuilt[key] = value;
    if (key === 'mockups') rebuilt.assets = 'assets';
  }
  if (!('assets' in rebuilt)) rebuilt.assets = 'assets';
  fs.writeFileSync(bindingPath, `${JSON.stringify(rebuilt, null, 2)}\n`);
  log("binding now declares assets: 'assets'");
}

function verify(target, skipTests) {
  const ograf = path.join(target, 'tools/ograf.mjs');
  run('info', process.execPath, [ograf, 'info'], target);
  run('doctor', process.execPath, [ograf, 'doctor'], target);
  run('check-lock', process.execPath, [ograf, 'check-lock'], target);
  if (!skipTests)
    run(
      'relocation tests',
      process.execPath,
      ['--test', path.join(target, 'tools/workspace-context.test.mjs')],
      target,
    );
}

function entrySummary(target, studio, lock) {
  return {
    projectsRoot: posix(target),
    studioSource: posix(studio),
    studioVersion: lock.studioVersion,
    sourceDigest: lock.sourceDigest,
    agentInstructions: posix(path.join(target, 'AGENTS.md')),
    assetsRoot: posix(path.join(target, 'assets')),
    binding: posix(path.join(target, 'ograf-projects.json')),
    agentContext: posix(path.join(target, '.ograf/agent-context.md')),
    entryCommands: [
      `node ${posix(path.join(target, 'tools/ograf.mjs'))} info`,
      `node ${posix(path.join(target, 'tools/ograf.mjs'))} prepare <slug>`,
      `node ${posix(path.join(target, 'tools/ograf.mjs'))} validate design-workspaces/<slug>/graphic.design.json`,
      `node ${posix(path.join(target, 'tools/ograf.mjs'))} probe --design design-workspaces/<slug>/graphic.design.json --certify`,
    ],
  };
}

function writeManifest(target, lock, files) {
  const manifestPath = path.join(target, MANIFEST_REL);
  fs.mkdirSync(path.dirname(manifestPath), { recursive: true });
  fs.writeFileSync(
    manifestPath,
    `${JSON.stringify(
      {
        format: 'ograf-adapter-manifest/v1',
        studioVersion: lock.studioVersion,
        sourceDigest: lock.sourceDigest,
        updatedAt: new Date().toISOString(),
        files,
      },
      null,
      2,
    )}\n`,
  );
}

function update(args, studio, lock) {
  const target = path.resolve(args.target);
  if (!fs.existsSync(target)) fail(`no projects root at ${target}`);

  const manifestPath = path.join(target, MANIFEST_REL);
  const previous = fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, 'utf8'))
    : { files: {} };
  const baseline = previous.files ?? {};

  const files = templateFiles();
  const result = { updated: [], added: [], current: [], conflicts: [], seeds: [], stale: [] };
  const nextManifest = {};

  for (const [rel, source] of [...files.entries()].sort()) {
    const installed = installRel(rel);
    const destination = path.join(target, installed);
    const templateHash = sha256(source);

    if (SEEDS.has(installed)) {
      if (!fs.existsSync(destination)) {
        copyFile(source, destination);
        result.seeds.push(installed);
      }
      continue; // a seed belongs to the operator once it exists
    }

    if (!fs.existsSync(destination)) {
      copyFile(source, destination);
      result.added.push(installed);
      nextManifest[installed] = templateHash;
      continue;
    }

    const diskHash = sha256(destination);
    const knownHash = baseline[installed];
    if (diskHash === templateHash) {
      result.current.push(installed);
      nextManifest[installed] = templateHash;
    } else if (knownHash && diskHash === knownHash) {
      copyFile(source, destination);
      result.updated.push(installed);
      nextManifest[installed] = templateHash;
    } else {
      // Either the operator edited it, or it predates this manifest. Do not guess.
      result.conflicts.push({
        path: installed,
        templateHash,
        baseline: knownHash ?? null,
      });
      nextManifest[installed] = diskHash;
    }
  }

  // Adapters an earlier set installed that this template no longer ships.
  const shipped = new Set([...files.keys()].map(installRel));
  for (const installed of Object.keys(baseline))
    if (!SEEDS.has(installed) && !shipped.has(installed))
      if (fs.existsSync(path.join(target, installed))) result.stale.push(installed);

  createSkeleton(target);
  alignPin(target, lock);
  declareAssets(target);
  writeManifest(target, lock, nextManifest);

  log(
    `update: ${result.updated.length} updated, ${result.added.length} added, ` +
      `${result.current.length} already current, ${result.seeds.length} seeded, ` +
      `${result.conflicts.length} conflict(s)`,
  );
  for (const c of result.conflicts)
    console.warn(
      `[provision] CONFLICT ${c.path}: ${
        c.baseline ? 'edited locally since install' : 'no install baseline recorded'
      }; left untouched. Review it, then re-run --update.`,
    );
  for (const s of result.stale)
    console.warn(`[provision] STALE ${s}: installed by an earlier adapter set, no longer shipped.`);

  verify(target, args.skipTests);
  console.log(
    JSON.stringify(
      { status: 'UPDATED', ...entrySummary(target, studio, lock), ...result },
      null,
      2,
    ),
  );
  if (result.conflicts.length) process.exitCode = 3;
}

function provision(args, studio, lock) {
  const target = path.resolve(args.target);
  if (fs.existsSync(target)) {
    const entries = fs.readdirSync(target);
    if (entries.length && !args.force)
      fail(
        `target ${target} is not empty (${entries.length} entries). Provision into a new directory, ` +
          'or pass --force after confirming it holds no user work.',
      );
  }

  const manifest = {};
  const seeded = [];
  const files = templateFiles();
  for (const [rel, source] of files.entries()) {
    const installed = installRel(rel);
    copyFile(source, path.join(target, installed));
    if (SEEDS.has(installed)) seeded.push(installed);
    else manifest[installed] = sha256(source);
  }
  log(`copied ${files.size} files into ${target}`);
  if (seeded.length) log(`seeded (operator-owned from now on): ${seeded.join(', ')}`);

  createSkeleton(target);
  alignPin(target, lock);
  declareAssets(target);
  writeManifest(target, lock, manifest);

  const ograf = path.join(target, 'tools/ograf.mjs');
  run('bootstrap', process.execPath, [ograf, 'bootstrap', '--studio-source', studio], target);

  verify(target, args.skipTests);
  console.log(
    JSON.stringify({ status: 'PROVISIONED', ...entrySummary(target, studio, lock) }, null, 2),
  );
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help) {
    usage();
    return;
  }
  if (!args.target) {
    usage();
    process.exit(2);
  }

  const studio = path.resolve(args.studioSource ?? STUDIO_DEFAULT);
  if (!fs.existsSync(TEMPLATE)) fail(`template missing at ${TEMPLATE}`);
  for (const rel of REQUIRED_STUDIO_ENTRIES)
    if (!fs.existsSync(path.join(studio, rel))) fail(`Studio checkout is missing ${rel}`);
  const lock = JSON.parse(
    fs.readFileSync(path.join(studio, 'design-kit/generated/source-lock.json'), 'utf8'),
  );
  if (!lock.sourceDigest || !lock.studioVersion) fail('source lock is unusable');
  log(`Studio source: ${studio}`);
  log(`Source lock: ${lock.studioVersion} ${lock.sourceDigest.slice(0, 16)}...`);

  if (args.update) update(args, studio, lock);
  else provision(args, studio, lock);
}

main();
