#!/usr/bin/env node
/**
 * Archive finished design workspaces out of design-workspaces/ into archives/.
 *
 * Evidence is compressed, never deleted: each workspace is tarred, the archive is verified
 * against the on-disk file count, and only then are the originals removed. Dry run by default.
 *
 * Usage:
 *   node design-kit/archive-workspaces.mjs --projects <projects-root>
 *        [--pattern <regex>] [--min-age-days N] [--archive-dir <dir>] [--apply] [--keep-free-gb N]
 *
 * Defaults: pattern 'trial-|smoke|closeout|e2e-|[0-9]{8}$', minimum age 1 day, free-space floor
 * 40 GB (refuses to start a write that would cross it).
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

function fail(msg, code = 1) {
  console.error(`[archive] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = {
    projects: null,
    pattern: 'trial-|smoke|closeout|e2e-|-pilot-',
    minAgeDays: 1,
    archiveDir: null,
    apply: false,
    keepFreeGb: 40,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--projects') out.projects = argv[++i];
    else if (a === '--pattern') out.pattern = argv[++i];
    else if (a === '--min-age-days') out.minAgeDays = Number(argv[++i]);
    else if (a === '--archive-dir') out.archiveDir = argv[++i];
    else if (a === '--keep-free-gb') out.keepFreeGb = Number(argv[++i]);
    else if (a === '--apply') out.apply = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else fail(`unknown option ${a}`, 2);
  }
  return out;
}

function usage() {
  console.log(
    [
      'Archive finished design workspaces.',
      '',
      'Usage:',
      '  node design-kit/archive-workspaces.mjs --projects <projects-root>',
      '       [--pattern <regex>] [--min-age-days N] [--archive-dir <dir>] [--apply]',
      '',
      'Dry run by default; pass --apply to write the archive and remove the originals.',
    ].join('\n'),
  );
}

/** Newest mtime under a directory, in ms. */
function newestMtime(dir) {
  let newest = 0;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      let stat;
      try {
        stat = fs.lstatSync(full);
      } catch {
        continue;
      }
      if (stat.mtimeMs > newest) newest = stat.mtimeMs;
      if (entry.isDirectory()) stack.push(full);
    }
  }
  return newest;
}

/** Recursive byte total and file count. */
function measure(dir) {
  let bytes = 0;
  let files = 0;
  const stack = [dir];
  while (stack.length) {
    const current = stack.pop();
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      let stat;
      try {
        stat = fs.lstatSync(full);
      } catch {
        continue;
      }
      if (entry.isDirectory()) stack.push(full);
      else if (entry.isFile()) {
        bytes += stat.size;
        files += 1;
      }
    }
  }
  return { bytes, files };
}

function freeBytes(target) {
  const result = spawnSync('df', ['-Pk', target], { encoding: 'utf8' });
  if (result.status !== 0) return null;
  const line = result.stdout.trim().split('\n').pop();
  const avail = Number(line.split(/\s+/)[3]);
  return Number.isFinite(avail) ? avail * 1024 : null;
}

function human(bytes) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toFixed(value >= 10 || unit === 0 ? 0 : 1)}${units[unit]}`;
}

function run(label, command, args) {
  const result = spawnSync(command, args, { stdio: 'inherit', shell: false });
  if (result.error) fail(`${label} could not start: ${result.error.message}`);
  if (result.status !== 0) fail(`${label} failed with exit code ${result.status}`);
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.projects) {
    usage();
    if (!args.projects) process.exit(2);
    return;
  }

  const projects = path.resolve(args.projects);
  const workspacesDir = path.join(projects, 'design-workspaces');
  const archiveDir = path.resolve(args.archiveDir ?? path.join(projects, 'archives'));
  if (!fs.existsSync(workspacesDir)) fail(`no design-workspaces at ${workspacesDir}`);

  const pattern = new RegExp(args.pattern);
  const cutoff = Date.now() - args.minAgeDays * 86_400_000;

  const candidates = [];
  for (const name of fs.readdirSync(workspacesDir)) {
    const full = path.join(workspacesDir, name);
    if (!fs.statSync(full).isDirectory()) continue;
    if (!pattern.test(name)) continue;
    const newest = newestMtime(full);
    if (newest > cutoff) {
      console.log(`  skip (too recent, modified ${new Date(newest).toISOString()}): ${name}`);
      continue;
    }
    const { bytes, files } = measure(full);
    candidates.push({ name, bytes, files });
  }

  const total = candidates.reduce((sum, c) => sum + c.bytes, 0);
  const totalFiles = candidates.reduce((sum, c) => sum + c.files, 0);
  console.log(`projects root : ${projects}`);
  console.log(`archive dir   : ${archiveDir}`);
  console.log(
    `candidates    : ${candidates.length} workspaces, ${totalFiles} files, ${human(total)}`,
  );
  for (const c of candidates.sort((a, b) => b.bytes - a.bytes))
    console.log(`  ${c.name.padEnd(52)} ${human(c.bytes).padStart(9)}  ${c.files} files`);

  if (!candidates.length) {
    console.log('[archive] nothing to do');
    return;
  }

  const free = freeBytes(projects);
  if (free === null) fail('cannot measure free space; refusing to write');
  console.log(`free on target: ${human(free)} (floor ${args.keepFreeGb} GB)`);
  // The archive is written before the originals are removed, so peak usage is the archive
  // size on top of everything already on disk.
  const projected = free - total;
  if (projected < args.keepFreeGb * 1024 ** 3)
    fail(
      `archiving would leave ${human(projected)} free, below the ${args.keepFreeGb} GB floor. ` +
        'Move the archive elsewhere, raise --keep-free-gb deliberately, or archive in batches.',
    );

  const stamp = new Date().toISOString().slice(0, 10);
  const tarPath = path.join(archiveDir, `design-workspaces-archive-${stamp}.tar.gz`);

  if (!args.apply) {
    console.log(
      `[archive] DRY RUN — would write ${tarPath} and remove ${candidates.length} workspaces`,
    );
    console.log('[archive] rerun with --apply to execute');
    return;
  }

  fs.mkdirSync(archiveDir, { recursive: true });
  const names = candidates.map((c) => c.name);
  run('tar', 'tar', ['-czf', tarPath, '-C', workspacesDir, ...names]);

  // Verify before removing anything: the archive must hold at least as many entries as disk.
  const listed = spawnSync('tar', ['-tzf', tarPath], { encoding: 'utf8', maxBuffer: 1 << 30 });
  if (listed.status !== 0) fail('archive verification failed: tar could not list it');
  const archivedFiles = listed.stdout.split('\n').filter(Boolean).length;
  if (archivedFiles < totalFiles)
    fail(
      `archive holds ${archivedFiles} entries but ${totalFiles} files were measured; keeping originals`,
    );
  console.log(`verified: archive holds ${archivedFiles} entries (>= ${totalFiles} measured files)`);

  for (const name of names)
    fs.rmSync(path.join(workspacesDir, name), { recursive: true, force: true });

  const archiveBytes = fs.statSync(tarPath).size;
  const after = freeBytes(projects);
  console.log('[archive] done');
  console.log(
    JSON.stringify(
      {
        status: 'ARCHIVED',
        archive: tarPath,
        archiveBytes,
        archivedWorkspaces: names,
        reclaimedBytes: total - archiveBytes,
        freeBefore: free,
        freeAfter: after,
      },
      null,
      2,
    ),
  );
}

main();
