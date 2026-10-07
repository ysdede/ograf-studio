import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../', import.meta.url));
const git = (...args) => execFileSync('git', args, { cwd: root, maxBuffer: 32 * 1024 * 1024 });
const args = process.argv.slice(2);
const option = (name) => {
  const i = args.indexOf(name);
  return i < 0 ? undefined : args[i + 1];
};
let base = option('--base');
if (!base) {
  try {
    git('rev-parse', '--verify', 'upstream/dev');
    base = 'upstream/dev';
  } catch {
    try {
      base = JSON.parse(
        readFileSync(
          new URL('../docs/production-authoring/INTEGRATION.json', import.meta.url),
          'utf8',
        ),
      ).upstreamCommit;
    } catch {}
  }
}
if (!base)
  throw new Error('Missing audit base. Fetch upstream/dev or pass --base <upstream commit>.');
git('rev-parse', '--verify', `${base}^{commit}`);
const denied =
  /^(?:design-workspaces|mydesigns|migration-records|node_modules|\.logs|\.ograf)\/|^design-kit\/reports\/|^docs\/audits\/|(?:^|\/)__pycache__\//;
const media = /\.(?:mp4|mov|mkv|webm|avi|log|pyc)$/i;
const secrets = [
  /gh[pousr]_[A-Za-z0-9]{36,}/,
  /github_pat_[A-Za-z0-9_]{70,}/,
  /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/,
];
const maxBytes = 16 * 1024 * 1024;
function audit(revision) {
  git('rev-parse', '--verify', `${revision}^{commit}`);
  const files = git(
    'diff',
    '--name-only',
    '--no-renames',
    '--diff-filter=ACMR',
    '-z',
    base,
    revision,
  )
    .toString()
    .split('\0')
    .filter(Boolean);
  const problems = [];
  let largest = 0;
  for (const path of files) {
    if (
      denied.test(path) ||
      media.test(path) ||
      (/(?:^|\/)\.env(?:\.|$)/.test(path) &&
        !path.endsWith('.env.example') &&
        !path.endsWith('.env.sample'))
    )
      problems.push({ path, reason: 'private/generated/media path' });
    const bytes = git('show', `${revision}:${path}`);
    largest = Math.max(largest, bytes.length);
    if (bytes.length > maxBytes) problems.push({ path, reason: 'above 16 MiB' });
    if (!bytes.includes(0) && secrets.some((pattern) => pattern.test(bytes.toString('utf8'))))
      problems.push({ path, reason: 'credential/private-key signature' });
  }
  if (problems.length)
    throw new Error(JSON.stringify({ revision, base, status: 'REJECTED', problems }, null, 2));
  console.log(
    JSON.stringify({
      revision,
      base,
      status: 'FORK_CONTENTS_PASS',
      changedFiles: files.length,
      largestNewOrChangedFileBytes: largest,
      scope:
        'Changed committed paths, 16 MiB limit and known credential/private-key signatures. This is not a comprehensive security audit.',
    }),
  );
}
try {
  if (args.includes('--check-push')) {
    const updates = readFileSync(0, 'utf8').trim().split(/\r?\n/).filter(Boolean);
    for (const line of updates) {
      const revision = line.split(/\s+/)[1];
      if (revision && !/^0+$/.test(revision)) audit(revision);
    }
  } else audit(option('--revision') ?? 'HEAD');
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
