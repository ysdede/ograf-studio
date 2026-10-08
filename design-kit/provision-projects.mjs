#!/usr/bin/env node
/**
 * Provision a projects root from design-kit/templates/project-workspace.
 *
 * A projects root owns creative work; this Studio checkout owns contracts, scripts and
 * dependencies. This script copies the tracked adapters into an empty directory, binds that
 * directory to THIS Studio checkout, verifies the source lock and runs the relocation tests.
 * It replaces the manual "copy these entries, rename the .template files, then bootstrap" list.
 *
 * Usage:
 *   node design-kit/provision-projects.mjs <target-directory>
 *        [--studio-source <studio-checkout>] [--force] [--skip-tests]
 *
 * Exit codes: 0 provisioned, 1 refused or failed, 2 usage error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const STUDIO_DEFAULT = path.resolve(HERE, '..');
const TEMPLATE = path.join(HERE, 'templates/project-workspace');

/** Template file name -> installed file name. Everything else keeps its path. */
const RENAMES = new Map([
  ['ograf-projects.json.template', 'ograf-projects.json'],
  ['AGENTS.md.template', 'AGENTS.md'],
  ['.gitignore.template', '.gitignore'],
]);

/** Files that must exist in the Studio checkout for a projects root to be workable. */
const REQUIRED_STUDIO_ENTRIES = [
  'skills/ograf-authoring/SKILL.md',
  'scripts/design-kit/cli.ts',
  'design-kit/generated/source-lock.json',
  'design-kit/BROWSER_PROBE.md',
];

function log(msg) {
  console.log(`[provision] ${msg}`);
}
function fail(msg, code = 1) {
  console.error(`[provision] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { target: null, studioSource: null, force: false, skipTests: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--studio-source') out.studioSource = argv[++i];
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
      '',
      'The target directory must not exist or must be empty unless --force is given.',
      '--studio-source defaults to the Studio checkout this script lives in.',
    ].join('\n'),
  );
}

/** Recursive copy that applies the template renames and skips nothing else. */
function copyTemplate(from, to) {
  fs.mkdirSync(to, { recursive: true });
  const written = [];
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const source = path.join(from, entry.name);
    const target = path.join(to, RENAMES.get(entry.name) ?? entry.name);
    if (entry.isDirectory()) written.push(...copyTemplate(source, target));
    else if (entry.isFile()) {
      fs.copyFileSync(source, target);
      written.push(path.relative(to, target) || target);
    }
  }
  return written;
}

function run(label, command, args, cwd) {
  log(`${label}: ${path.basename(command)} ${args.join(' ')}`);
  const result = spawnSync(command, args, { cwd, stdio: 'inherit', shell: false });
  if (result.error) fail(`${label} could not start: ${result.error.message}`);
  if (result.status !== 0) fail(`${label} failed with exit code ${result.status}`);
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
  const target = path.resolve(args.target);

  // --- preflight: the Studio side must be complete and reviewed ---
  if (!fs.existsSync(TEMPLATE)) fail(`template missing at ${TEMPLATE}`);
  for (const rel of REQUIRED_STUDIO_ENTRIES) {
    if (!fs.existsSync(path.join(studio, rel))) fail(`Studio checkout is missing ${rel}`);
  }
  const lockPath = path.join(studio, 'design-kit/generated/source-lock.json');
  const lock = JSON.parse(fs.readFileSync(lockPath, 'utf8'));
  if (!lock.sourceDigest || !lock.studioVersion) fail(`source lock at ${lockPath} is unusable`);
  log(`Studio source: ${studio}`);
  log(`Source lock: ${lock.studioVersion} ${lock.sourceDigest.slice(0, 16)}...`);

  // --- target must be free: never write into an existing workspace by accident ---
  if (fs.existsSync(target)) {
    const entries = fs.readdirSync(target);
    if (entries.length && !args.force) {
      fail(
        `target ${target} is not empty (${entries.length} entries). Provision into a new ` +
          'directory, or pass --force after confirming it holds no user work.',
      );
    }
    if (entries.length) log(`target is not empty; continuing because --force was given`);
  }

  // --- copy the tracked adapters ---
  const written = copyTemplate(TEMPLATE, target);
  log(`copied ${written.length} files into ${target}`);

  // --- align the digest pin with the reviewed lock ---
  // bootstrap refuses source-lock drift, so a template pin that has fallen behind would
  // produce a root that reports REPAIR_REQUIRED on arrival. Align it and say so loudly.
  const bindingPath = path.join(target, 'ograf-projects.json');
  const binding = JSON.parse(fs.readFileSync(bindingPath, 'utf8'));
  const previousPin = binding.expectedSourceDigest ?? null;
  if (previousPin !== lock.sourceDigest) {
    binding.expectedSourceDigest = lock.sourceDigest;
    fs.writeFileSync(bindingPath, `${JSON.stringify(binding, null, 2)}\n`);
    log(
      `digest pin updated ${previousPin ? previousPin.slice(0, 16) : '(none)'}... -> ` +
        `${lock.sourceDigest.slice(0, 16)}... (the template pin had drifted from this Studio)`,
    );
  } else {
    log('digest pin already matches this Studio');
  }

  // --- bind, verify, and prove the copy is relocatable ---
  const ograf = path.join(target, 'tools/ograf.mjs');
  run('bootstrap', process.execPath, [ograf, 'bootstrap', '--studio-source', studio], target);
  run('info', process.execPath, [ograf, 'info'], target);
  run('doctor', process.execPath, [ograf, 'doctor'], target);
  run('check-lock', process.execPath, [ograf, 'check-lock'], target);
  if (!args.skipTests) {
    run(
      'relocation tests',
      process.execPath,
      ['--test', path.join(target, 'tools/workspace-context.test.mjs')],
      target,
    );
  }

  const agentEntry = {
    status: 'PROVISIONED',
    projectsRoot: target,
    studioSource: studio,
    studioVersion: lock.studioVersion,
    sourceDigest: lock.sourceDigest,
    agentInstructions: path.join(target, 'AGENTS.md'),
    binding: bindingPath,
    agentContext: path.join(target, '.ograf/agent-context.md'),
    entryCommands: [
      `node ${path.join(target, 'tools/ograf.mjs')} info`,
      `node ${path.join(target, 'tools/ograf.mjs')} prepare <slug>`,
      `node ${path.join(target, 'tools/ograf.mjs')} validate design-workspaces/<slug>/graphic.design.json`,
      `node ${path.join(target, 'tools/ograf.mjs')} probe --design design-workspaces/<slug>/graphic.design.json --certify`,
    ],
  };
  log('done');
  console.log(JSON.stringify(agentEntry, null, 2));
}

main();
