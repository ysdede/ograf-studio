#!/usr/bin/env node
/**
 * Check a showcase composition plan before anything is rendered.
 *
 * When several graphics are composed over one programme feed, the failure that costs the most is
 * two modules claiming the same pixels at the same time. This validates the plan's geometry and
 * timeline and reports every time+space collision, so the error surfaces in a JSON file instead of
 * in a finished video.
 *
 * The plan supplies each module's final rect; deriving that rect from an .ograf package is the
 * caller's job, so this check stays readable and needs no archive reader.
 *
 * Usage:
 *   node showcase-plan.mjs --plan <plan.json> [--report <json>] [--allow-outside]
 *
 * Plan format:
 *   {
 *     "canvas": { "width": 1920, "height": 1080 },
 *     "modules": [
 *       { "id": "station-clock", "start": 0, "stop": 49,
 *         "rect": { "x": 96, "y": 54, "width": 360, "height": 200 } }
 *     ]
 *   }
 *
 * Exit codes: 0 the plan is sound, 1 it is invalid, 2 usage error.
 */
import fs from 'node:fs';
import path from 'node:path';

function fail(msg, code = 1) {
  console.error(`[showcase-plan] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { plan: null, report: null, allowOutside: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--plan') out.plan = argv[++i];
    else if (arg === '--report') out.report = argv[++i];
    else if (arg === '--allow-outside') out.allowOutside = true;
    else if (arg === '--help' || arg === '-h') out.help = true;
    else fail(`unknown option ${arg}`, 2);
  }
  return out;
}

const overlap = (aStart, aStop, bStart, bStop, slack = 0) =>
  aStart < bStop + slack && bStart < aStop + slack;

const rectsOverlap = (a, b) =>
  Math.min(a.x + a.width, b.x + b.width) > Math.max(a.x, b.x) &&
  Math.min(a.y + a.height, b.y + b.height) > Math.max(a.y, b.y);

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.plan) {
    console.log(
      'Usage: node showcase-plan.mjs --plan <plan.json> [--report <json>] [--allow-outside]',
    );
    if (!args.plan) process.exit(2);
    return;
  }

  const planPath = path.resolve(args.plan);
  if (!fs.existsSync(planPath)) fail(`no plan at ${planPath}`);
  const plan = JSON.parse(fs.readFileSync(planPath, 'utf8'));

  const canvas = plan.canvas ?? {};
  const canvasWidth = Number(canvas.width);
  const canvasHeight = Number(canvas.height);
  const canvasKnown =
    Number.isFinite(canvasWidth) && Number.isFinite(canvasHeight) && canvasWidth > 0;
  const modules = Array.isArray(plan.modules) ? plan.modules : null;
  if (!modules) fail('plan.modules must be an array');

  const problems = [];
  const warnings = [];
  const normalised = [];

  for (const [index, module] of modules.entries()) {
    const label = module.id ?? `#${index}`;
    const start = Number(module.start);
    const stop = Number(module.stop);
    const rect = module.rect ?? {};
    const x = Number(rect.x);
    const y = Number(rect.y);
    const width = Number(rect.width);
    const height = Number(rect.height);

    if (![start, stop, x, y, width, height].every(Number.isFinite)) {
      problems.push({ module: label, problem: 'start, stop and a numeric rect are required' });
      continue;
    }
    if (stop <= start) {
      problems.push({ module: label, problem: `stop (${stop}) is not after start (${start})` });
      continue;
    }
    if (width <= 0 || height <= 0) {
      problems.push({ module: label, problem: `rect has no area (${width}x${height})` });
      continue;
    }
    if (canvasKnown) {
      const outside = x < 0 || y < 0 || x + width > canvasWidth || y + height > canvasHeight;
      if (outside) {
        const entry = {
          module: label,
          problem: 'rect is not fully inside the canvas',
          rect: { x, y, width, height },
          canvas: { width: canvasWidth, height: canvasHeight },
        };
        (args.allowOutside ? warnings : problems).push(entry);
        if (!args.allowOutside) continue;
      }
    }
    normalised.push({ id: label, start, stop, rect: { x, y, width, height } });
  }

  const collisions = [];
  for (let i = 0; i < normalised.length; i += 1) {
    for (let j = i + 1; j < normalised.length; j += 1) {
      const a = normalised[i];
      const b = normalised[j];
      if (!overlap(a.start, a.stop, b.start, b.stop)) continue;
      if (!rectsOverlap(a.rect, b.rect)) continue;
      const timeOverlap = { from: Math.max(a.start, b.start), to: Math.min(a.stop, b.stop) };
      const areaOverlap = {
        width:
          Math.min(a.rect.x + a.rect.width, b.rect.x + b.rect.width) - Math.max(a.rect.x, b.rect.x),
        height:
          Math.min(a.rect.y + a.rect.height, b.rect.y + b.rect.height) -
          Math.max(a.rect.y, b.rect.y),
      };
      collisions.push({
        a: a.id,
        b: b.id,
        seconds: [timeOverlap.from, timeOverlap.to],
        overlapPixels: areaOverlap.width * areaOverlap.height,
      });
    }
  }

  // A composed show should account for the whole timeline: report the uncovered spans so a gap that
  // leaves the screen bare is visible, without calling it an error.
  const bounds = normalised.reduce(
    (acc, m) => ({ from: Math.min(acc.from, m.start), to: Math.max(acc.to, m.stop) }),
    { from: Infinity, to: -Infinity },
  );
  const coverage = [];
  if (normalised.length) {
    const edges = [...new Set(normalised.flatMap((m) => [m.start, m.stop]))].sort((x, y) => x - y);
    for (let i = 0; i < edges.length - 1; i += 1) {
      const from = edges[i];
      const to = edges[i + 1];
      const active = normalised.filter((m) => m.start <= from && m.stop >= to);
      if (!active.length) coverage.push({ from, to, covered: false });
    }
  }

  const status = problems.length || collisions.length ? 'INVALID' : 'VALID';
  const report = {
    status,
    scope:
      'Geometry and timeline validation of a declared plan. It proves the placement is consistent; ' +
      'it says nothing about whether the graphics themselves are correct or approved.',
    plan: planPath,
    canvas: canvasKnown ? { width: canvasWidth, height: canvasHeight } : null,
    moduleCount: normalised.length,
    timeline: normalised.length ? { from: bounds.from, to: bounds.to } : null,
    problems,
    warnings,
    collisions,
    uncoveredSpans: coverage,
    modules: normalised,
    method: 'pairwise time-overlap then rect-overlap over declared module rects',
  };

  if (args.report) {
    const reportPath = path.resolve(args.report);
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
    report.reportPath = reportPath;
  }

  if (status === 'INVALID') {
    for (const p of problems) console.error(`[showcase-plan] PROBLEM ${JSON.stringify(p)}`);
    for (const c of collisions)
      console.error(
        `[showcase-plan] COLLISION ${c.a} x ${c.b} at ${c.seconds.join('-')}s, ${c.overlapPixels}px`,
      );
  }
  console.log(JSON.stringify(report, null, 2));
  process.exit(status === 'VALID' ? 0 : 1);
}

main();
