#!/usr/bin/env node
// Sync the Studio fork with zerodensity/ograf-studio. See docs/FORK.md.
//
//   node scripts/fork-sync.mjs [--apply] [--date YYYYMMDD] [--worktree DIR] [--skip-verify] [--push]
//
// Without --apply it only prints what it would do. It never pushes unless --push is given, only
// pushes the new merge branch to `origin`, and never writes to the `zerodensity` remote.
import { execFileSync, spawnSync } from 'node:child_process';
import { resolve } from 'node:path';

const UPSTREAM_REMOTE = 'zerodensity';
const FORK_REMOTE = 'origin';
const UPSTREAM_BRANCH = 'upstream-dev';
const GENERATED = new Set([
  'docs/generated/mcp-contracts.json',
  'docs/generated/mcp-contracts.md',
  'skills/ograf-authoring/ograf-authoring.zip',
  'skills/ograf-authoring/ograf-authoring-skill.zip',
  'packages/codegen/src/offlinePreviewAssets.ts',
]);
const REGENERATE = [
  ['npm', ['run', 'contracts:generate']],
  ['node', ['scripts/packageAuthoringSkill.mjs']],
  ['node', ['scripts/generateOfflinePreviewAssets.mjs']],
];

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
};
const apply = flag('--apply');
const push = flag('--push');
const date = option('--date') ?? new Date().toISOString().slice(0, 10).replaceAll('-', '');
const branch = `merge/${UPSTREAM_REMOTE}-dev-${date}`;
const repo = resolve(import.meta.dirname, '..');
const worktree = resolve(option('--worktree') ?? `${repo}/../ograf-studio-merge-${date}`);

const win = process.platform === 'win32';
const show = (command, commandArgs) => `$ ${[command, ...commandArgs].join(' ')}`;
function run(command, commandArgs, { cwd = repo, mutates = true, allowFail = false } = {}) {
  if (command === 'git' && commandArgs[0] === 'push' && commandArgs[2] === UPSTREAM_REMOTE)
    throw new Error('Refusing to push to the upstream remote.');
  if (!apply && mutates) {
    console.log(`[dry-run] ${show(command, commandArgs)}`);
    return '';
  }
  console.log(show(command, commandArgs));
  const result = spawnSync(command, commandArgs, {
    cwd,
    encoding: 'utf8',
    shell: win && command === 'npm',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
  if (result.status !== 0 && !allowFail) throw new Error(`${show(command, commandArgs)} failed.`);
  return (result.stdout ?? '').trim();
}
const git = (gitArgs, options) => run('git', gitArgs, options);
const read = (gitArgs, cwd = repo) => run('git', gitArgs, { cwd, mutates: false, allowFail: true });

function stop(message, files = []) {
  console.error(`\nStopped: ${message}`);
  for (const file of files) console.error(`  ${file}`);
  process.exit(1);
}

console.log(apply ? 'Applying.' : 'Dry run. Pass --apply to make changes.');

// 1. Fetch (read-only for both remotes).
for (const remote of [UPSTREAM_REMOTE, FORK_REMOTE]) git(['fetch', remote], { mutates: false });

// 2. Fast-forward upstream-dev to zerodensity/dev, or refuse.
const upstreamTip = read(['rev-parse', `${UPSTREAM_REMOTE}/dev`]);
const localTip = read(['rev-parse', '--verify', '--quiet', `refs/heads/${UPSTREAM_BRANCH}`]);
if (!upstreamTip) stop(`${UPSTREAM_REMOTE}/dev not found. Is the remote configured?`);
if (!localTip) {
  console.log(`${UPSTREAM_BRANCH} does not exist: it will be created at ${upstreamTip}.`);
  git(['update-ref', `refs/heads/${UPSTREAM_BRANCH}`, upstreamTip]);
} else if (localTip !== upstreamTip) {
  const isAncestor =
    spawnSync('git', ['merge-base', '--is-ancestor', localTip, upstreamTip], { cwd: repo })
      .status === 0;
  if (!isAncestor)
    stop(
      `${UPSTREAM_BRANCH} is not an ancestor of ${UPSTREAM_REMOTE}/dev. It must stay an exact copy; fix it by hand.`,
    );
  git(['update-ref', `refs/heads/${UPSTREAM_BRANCH}`, upstreamTip, localTip]);
} else console.log(`${UPSTREAM_BRANCH} is already at ${upstreamTip}.`);

// 3. New merge branch from origin/dev, in its own worktree.
if (read(['rev-parse', '--verify', '--quiet', `refs/heads/${branch}`]))
  stop(`${branch} already exists. Pass --date for another name.`);
git(['worktree', 'add', '-b', branch, worktree, `${FORK_REMOTE}/dev`]);
const inTree = { cwd: worktree };

// 4. Merge upstream-dev. Only generated files may conflict; they are regenerated.
if (apply) {
  const merged = spawnSync('git', ['merge', '--no-ff', '--no-edit', UPSTREAM_BRANCH], {
    cwd: worktree,
    encoding: 'utf8',
  });
  if (merged.status !== 0) {
    const conflicts = read(['diff', '--name-only', '--diff-filter=U'], worktree)
      .split('\n')
      .filter(Boolean);
    const other = conflicts.filter((file) => !GENERATED.has(file));
    if (!conflicts.length || other.length)
      stop(
        `merge conflicts in ${worktree}. Resolve them there, then regenerate and run npm run verify.`,
        other.length ? other : [merged.stderr],
      );
    console.log('Only generated files conflict; regenerating them.');
    for (const file of conflicts) git(['checkout', '--ours', '--', file], inTree);
    git(['add', '--', ...conflicts], inTree);
    git(['commit', '--no-edit'], inTree);
  }
} else console.log(`[dry-run] $ git merge --no-ff --no-edit ${UPSTREAM_BRANCH}   (in ${worktree})`);

// 5. Regenerate generated files, commit if they changed.
run('npm', ['ci', '--no-audit', '--no-fund'], inTree);
for (const [command, commandArgs] of REGENERATE) run(command, commandArgs, inTree);
if (apply && read(['status', '--porcelain', '--', ...GENERATED], worktree)) {
  git(['add', '--', ...GENERATED], inTree);
  git(['commit', '-m', 'Regenerate generated files after the upstream merge'], inTree);
} else if (!apply) console.log('[dry-run] commit regenerated files if they changed');

// 6. Verify.
if (flag('--skip-verify')) console.log('Skipping npm run verify (--skip-verify).');
else run('npm', ['run', 'verify'], inTree);

// 7. Push only on request, then print the PR command.
if (push) git(['push', FORK_REMOTE, branch], inTree);
console.log(`\n${push ? 'Pushed' : 'Not pushed'}: ${branch} (worktree ${worktree}).`);
if (!push) console.log(`Push it with: git -C ${worktree} push ${FORK_REMOTE} ${branch}`);
console.log(
  `Open the PR into the fork's dev: gh pr create --repo ysdede/ograf-studio --base dev --head ${branch} --title "Merge ${UPSTREAM_REMOTE}/dev (${date})"`,
);
