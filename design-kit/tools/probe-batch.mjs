#!/usr/bin/env node
/**
 * Probe every design in a manifest, recording progress after each one so a long run survives a
 * crash and a second invocation continues instead of starting over.
 *
 * A multi-module project means a dozen or more probe runs in a row. Doing that by hand loses the
 * record of what already passed, and re-runs the whole set after a single failure. This walks the
 * manifest, writes the progress file after every asset, and stops at the first failure with the log
 * kept, because a failure is worth reading before the next run buries it.
 *
 * It drives the projects root's own entry point (`tools/ograf.mjs probe`), which resolves the design
 * path, provisions the pinned Playwright and Chromium under the projects root, and forwards the
 * browser flags. This tool therefore needs no browser plumbing of its own.
 *
 * Usage:
 *   node probe-batch.mjs --projects <projects-root> --manifest <manifest.json> --out <dir>
 *        [--resume] [--force] [--continue-on-failure] [--report-dir <dir>]
 *        [--probe-args "--frames 0,12,24,33,42 --expect-transparent start,end --certify"]
 *
 * Manifest format:
 *   { "assets": [ { "id": "station-clock", "design": "design-workspaces/<slug>/station-clock.design.json" },
 *                 { "id": "overview",       "design": "...", "skip": true } ] }
 *
 * Exit codes: 0 all probed, 1 an asset failed or the run was refused, 2 usage error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

/**
 * Frames worth probing, derived from the design's own lifecycle.
 *
 * The launcher requires that an explicit `--frames` list contains both 0 and the native total, and
 * it rejects any frame beyond that total. A fixed default list therefore only suits designs whose
 * lifecycle happens to be that long: probing a 460-frame design with `0,12,24,33,42` is refused
 * outright, and a list that merely fits is not probing the states that matter.
 *
 * The step settle points are the cumulative transition durations, because the launcher computes the
 * native total exactly that way (probe-launcher.ts: `lifecycle.transitions.reduce(sum durationFrames)`).
 * Those boundaries are where each step has finished arriving, so they are the frames worth looking at.
 */
function deriveFrames(designPath) {
  let design;
  try {
    design = JSON.parse(fs.readFileSync(designPath, 'utf8'));
  } catch (error) {
    return { error: `design is not readable JSON (${error.message})` };
  }
  const transitions = design?.lifecycle?.transitions;
  if (!Array.isArray(transitions) || !transitions.length)
    return { error: 'design declares no lifecycle transitions, so no frame set can be derived' };
  let running = 0;
  const boundaries = [];
  for (const transition of transitions) {
    const frames = Number(transition?.durationFrames);
    if (!Number.isSafeInteger(frames) || frames < 0)
      return {
        error: `lifecycle transition has an unusable durationFrames (${transition?.durationFrames})`,
      };
    running += frames;
    boundaries.push(running);
  }
  const frames = [...new Set([0, ...boundaries])].sort((a, b) => a - b);
  return { frames, totalFrames: running, boundaries, frameRate: design?.canvas?.frameRate ?? null };
}

function fail(msg, code = 1) {
  console.error(`[probe-batch] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = {
    projects: null,
    manifest: null,
    out: null,
    resume: false,
    force: false,
    continueOnFailure: false,
    reportDir: null,
    probeArgs: null,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--projects') out.projects = argv[++i];
    else if (arg === '--manifest') out.manifest = argv[++i];
    else if (arg === '--out') out.out = argv[++i];
    else if (arg === '--resume') out.resume = true;
    else if (arg === '--force') out.force = true;
    else if (arg === '--continue-on-failure') out.continueOnFailure = true;
    else if (arg === '--report-dir') out.reportDir = argv[++i];
    else if (arg === '--probe-args') out.probeArgs = argv[++i];
    else if (arg === '--help' || arg === '-h') out.help = true;
    else fail(`unknown option ${arg}`, 2);
  }
  return out;
}

const usage = () =>
  console.log(
    'Usage: node probe-batch.mjs --projects <projects-root> --manifest <manifest.json> --out <dir> ' +
      '[--resume] [--force] [--continue-on-failure] [--report-dir <dir>] ' +
      '[--probe-args "<extra launcher flags>"]\n\n' +
      "By default the frame set is derived from each design's lifecycle: the settle point of every\n" +
      'step (cumulative transition durations) plus 0 and the native total, which is exactly what the\n' +
      'launcher requires when --expect-transparent is used with --frames. Pass --probe-args to\n' +
      'override the launcher flags entirely.',
  );

/** The last complete JSON object the launcher printed, if the log holds one. */
function lastJsonObject(text) {
  const trimmed = text.trim();
  const direct = (value) => {
    try {
      return JSON.parse(value);
    } catch {
      return null;
    }
  };
  const whole = direct(trimmed);
  if (whole) return whole;
  // Scan from the end for the last balanced {...} so interleaved log lines do not hide the summary.
  for (let end = trimmed.lastIndexOf('}'); end !== -1; end = trimmed.lastIndexOf('}', end - 1)) {
    let depth = 0;
    let inString = false;
    let escaped = false;
    for (let start = end; start >= 0; start -= 1) {
      const ch = trimmed[start];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (ch === '"') inString = !inString;
      if (inString) continue;
      if (ch === '}') depth += 1;
      else if (ch === '{') {
        depth -= 1;
        if (depth === 0) {
          const candidate = direct(trimmed.slice(start, end + 1));
          if (candidate && typeof candidate === 'object') return candidate;
          break;
        }
      }
    }
  }
  return null;
}

/** Report files the launcher wrote during the run, when the caller names where they land. */
function reportsSince(directory, startedAt) {
  if (!directory || !fs.existsSync(directory)) return [];
  const found = [];
  const walk = (dir) => {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.isFile() && entry.name.endsWith('.json')) {
        const stat = fs.statSync(full);
        if (stat.mtimeMs >= startedAt) found.push(full);
      }
    }
  };
  walk(directory);
  return found.sort();
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.projects || !args.manifest || !args.out) {
    usage();
    if (!args.projects || !args.manifest || !args.out) process.exit(2);
    return;
  }

  const projectsRoot = path.resolve(args.projects);
  const manifestPath = path.resolve(args.manifest);
  const outDir = path.resolve(args.out);
  const entryPoint = path.join(projectsRoot, 'tools/ograf.mjs');

  if (!fs.existsSync(entryPoint))
    fail(
      `${projectsRoot} has no tools/ograf.mjs. Provision the projects root first: ` +
        'node design-kit/provision-projects.mjs <target>',
    );
  if (!fs.existsSync(manifestPath)) fail(`no manifest at ${manifestPath}`);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const assets = Array.isArray(manifest.assets) ? manifest.assets : null;
  if (!assets) fail('manifest.assets must be an array');

  const progressPath = path.join(outDir, 'progress.json');
  const previous = fs.existsSync(progressPath)
    ? JSON.parse(fs.readFileSync(progressPath, 'utf8'))
    : null;
  if (previous && !args.resume && !args.force)
    fail(
      `${progressPath} already records a run. Pass --resume to continue it, or --force to start a ` +
        'fresh record (the existing file is preserved as .previous.json).',
    );
  if (previous && !args.resume && args.force) {
    fs.copyFileSync(progressPath, `${progressPath}.previous.json`);
    console.log(`[probe-batch] previous progress kept at ${progressPath}.previous.json`);
  }

  fs.mkdirSync(outDir, { recursive: true });
  const logsDir = path.join(outDir, 'logs');
  fs.mkdirSync(logsDir, { recursive: true });

  // Resume skips only what actually passed. A recorded failure is retried, because the reason to
  // re-run a batch is almost always that the failure was just fixed. (The original driver skipped
  // every recorded id, which made a corrected asset impossible to re-run without editing the file.)
  const done = new Map(
    (args.resume && previous?.results ? previous.results : [])
      .filter((r) => r.status === 'PASS')
      .map((r) => [r.id, r]),
  );
  const results = args.resume && previous?.results ? [...previous.results] : [];
  /** One record per asset: a retried asset replaces its earlier record instead of stacking up. */
  const recordResult = (record) => {
    const existing = results.findIndex((r) => r.id === record.id);
    if (existing === -1) results.push(record);
    else results[existing] = record;
  };
  const writeProgress = () =>
    fs.writeFileSync(
      progressPath,
      `${JSON.stringify(
        {
          results,
          total: assets.length,
          completed: results.length,
          passed: results.filter((r) => r.status === 'PASS').length,
          failed: results.filter((r) => r.status !== 'PASS').length,
        },
        null,
        2,
      )}\n`,
    );
  const explicitArgs = args.probeArgs ? args.probeArgs.split(/\s+/).filter(Boolean) : null;
  const reportDir = args.reportDir ? path.resolve(args.reportDir) : null;

  console.log(
    `[probe-batch] ${assets.length} assets, ${done.size} already recorded, ` +
      (explicitArgs
        ? `launcher flags from --probe-args: ${explicitArgs.join(' ')}`
        : 'frame set derived per design from its lifecycle'),
  );

  let failed = false;
  for (const [index, entry] of assets.entries()) {
    const position = `[${index + 1}/${assets.length}]`;
    const id = entry.id ?? `asset-${index + 1}`;
    if (entry.skip === true) {
      console.log(`[probe-batch] ${position} ${id}: skipped (manifest marks it skip)`);
      continue;
    }
    if (done.has(id)) {
      console.log(`[probe-batch] ${position} ${id}: already recorded, skipping`);
      continue;
    }
    if (!entry.design) {
      failed = true;
      const record = { id, status: 'INVALID_ENTRY', detail: 'manifest entry has no design path' };
      recordResult(record);
      writeProgress();
      console.error(`[probe-batch] ${position} ${id}: ${record.detail}`);
      if (!args.continueOnFailure) break;
      continue;
    }

    const startedAt = Date.now();
    const logPath = path.join(logsDir, `${id.replace(/[^\w.-]+/g, '_')}.log`);

    let extra = explicitArgs;
    let framesInfo = null;
    if (!extra) {
      const designPath = path.isAbsolute(entry.design)
        ? entry.design
        : path.join(projectsRoot, entry.design);
      const derived = deriveFrames(designPath);
      if (derived.error) {
        failed = true;
        const record = { id, design: entry.design, status: 'NO_FRAME_SET', detail: derived.error };
        recordResult(record);
        writeProgress();
        console.error(`[probe-batch] ${position} ${id}: ${derived.error}`);
        if (!args.continueOnFailure) break;
        continue;
      }
      framesInfo = derived;
      extra = [
        '--frames',
        derived.frames.join(','),
        '--expect-transparent',
        'start,end',
        '--certify',
      ];
      console.log(
        `[probe-batch] ${position} ${id}: frames ${derived.frames.join(',')} ` +
          `(lifecycle total ${derived.totalFrames})`,
      );
    }
    console.log(`[probe-batch] ${position} ${id}: probing`);
    const launched = spawnSync(
      process.execPath,
      [entryPoint, 'probe', '--design', entry.design, ...extra],
      { cwd: projectsRoot, encoding: 'utf8', maxBuffer: 1 << 30 },
    );
    const log = `${launched.stdout ?? ''}${launched.stderr ?? ''}`;
    fs.writeFileSync(logPath, log);

    const summary = lastJsonObject(log);
    const record = {
      id,
      design: entry.design,
      exitCode: launched.status,
      status: launched.status === 0 ? 'PASS' : 'FAIL',
      durationSeconds: Number(((Date.now() - startedAt) / 1000).toFixed(3)),
      log: path.relative(outDir, logPath),
      frames: framesInfo?.frames ?? null,
      lifecycleTotalFrames: framesInfo?.totalFrames ?? null,
      reportStatus: summary?.status ?? null,
      gates: summary?.gates ?? null,
    };
    const reports = reportsSince(reportDir, startedAt);
    if (reports.length) record.reports = reports.map((p) => path.relative(outDir, p));

    recordResult(record);
    // Rewrite progress after every asset: a crash costs at most the asset in flight.
    writeProgress();
    console.log(
      `[probe-batch] ${position} ${id}: ${record.status} in ${record.durationSeconds}s` +
        (record.reportStatus ? ` (report ${record.reportStatus})` : ''),
    );

    if (launched.status !== 0) {
      failed = true;
      console.error(
        `[probe-batch] stopped after a failed launcher: read ${path.relative(outDir, logPath)} ` +
          'before re-running. The failure is kept so it can be corrected, not overwritten.',
      );
      if (!args.continueOnFailure) break;
    }
  }

  const passed = results.filter((r) => r.status === 'PASS').length;
  const summary = {
    status: failed ? 'FAILED' : 'PASS',
    projectsRoot,
    manifest: manifestPath,
    progress: progressPath,
    logs: logsDir,
    total: assets.length,
    recorded: results.length,
    passed,
    failed: results.length - passed,
  };
  // summary.json describes the most recent run, so it is rewritten — leaving a stale one in place
  // would contradict the run that just happened. The per-run file beside it is written with wx and
  // never replaced, so no earlier run's record can be lost either way.
  const runPath = path.join(outDir, `run-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
  fs.writeFileSync(runPath, `${JSON.stringify(summary, null, 2)}\n`, { flag: 'wx' });
  summary.runRecord = path.relative(outDir, runPath);
  fs.writeFileSync(path.join(outDir, 'summary.json'), `${JSON.stringify(summary, null, 2)}\n`);

  console.log(JSON.stringify(summary, null, 2));
  process.exit(failed ? 1 : 0);
}

main();
