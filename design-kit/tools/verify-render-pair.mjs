#!/usr/bin/env node
/**
 * Compare two rendered PNGs byte-for-byte after decoding, and report exactly where they differ.
 *
 * Both images are decoded to raw RGBA by ffmpeg and compared pixel by pixel: this counts pixels
 * whose colour differs, pixels whose alpha alone differs, and the largest channel delta. It answers
 * "are these two renders the same bytes", which is not the same question as "do they look the same".
 *
 * Usage:
 *   node verify-render-pair.mjs --a <png> --b <png> [--expect identical|different]
 *                               [--max-differing <pixels>] [--report <json>]
 *
 * Exit codes: 0 the expectation holds, 1 it does not, 2 usage error.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

function fail(msg, code = 1) {
  console.error(`[verify-render-pair] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { a: null, b: null, expect: null, maxDiffering: null, report: null };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--a') out.a = argv[++i];
    else if (arg === '--b') out.b = argv[++i];
    else if (arg === '--expect') out.expect = argv[++i];
    else if (arg === '--max-differing') out.maxDiffering = Number(argv[++i]);
    else if (arg === '--report') out.report = argv[++i];
    else if (arg === '--help' || arg === '-h') out.help = true;
    else fail(`unknown option ${arg}`, 2);
  }
  if (out.expect && !['identical', 'different'].includes(out.expect))
    fail('--expect must be identical or different', 2);
  return out;
}

function run(command, args) {
  const result = spawnSync(command, args, { maxBuffer: 1 << 30 });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  return result;
}

function geometry(image) {
  const probe = run('ffprobe', [
    '-v',
    'error',
    '-select_streams',
    'v:0',
    '-show_entries',
    'stream=width,height,pix_fmt',
    '-of',
    'json',
    image,
  ]);
  if (probe.status !== 0) fail(`ffprobe could not read ${image}`);
  const stream = JSON.parse(probe.stdout.toString()).streams?.[0];
  if (!stream) fail(`no image stream in ${image}`);
  return { width: stream.width, height: stream.height, pixFmt: stream.pix_fmt };
}

/** Decode to raw RGBA, so the comparison never depends on container or compression details. */
function decodeRgba(image, label) {
  const result = run('ffmpeg', [
    '-v',
    'error',
    '-i',
    image,
    '-f',
    'rawvideo',
    '-pix_fmt',
    'rgba',
    '-',
  ]);
  if (result.status !== 0) fail(`ffmpeg could not decode ${label} (${image})`);
  return result.stdout;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.a || !args.b) {
    console.log(
      'Usage: node verify-render-pair.mjs --a <png> --b <png> [--expect identical|different] ' +
        '[--max-differing <pixels>] [--report <json>]',
    );
    if (!args.a || !args.b) process.exit(2);
    return;
  }

  const aPath = path.resolve(args.a);
  const bPath = path.resolve(args.b);
  for (const p of [aPath, bPath]) if (!fs.existsSync(p)) fail(`no image at ${p}`);

  const aGeom = geometry(aPath);
  const bGeom = geometry(bPath);
  if (aGeom.width !== bGeom.width || aGeom.height !== bGeom.height)
    fail(
      `dimensions differ: ${aGeom.width}x${aGeom.height} vs ${bGeom.width}x${bGeom.height}; ` +
        'a size mismatch is itself a failed comparison',
    );

  const aBytes = decodeRgba(aPath, 'a');
  const bBytes = decodeRgba(bPath, 'b');
  const expected = aGeom.width * aGeom.height * 4;
  if (aBytes.length !== expected || bBytes.length !== expected)
    fail(`decoded sizes are ${aBytes.length}/${bBytes.length}, expected ${expected}`);

  let differingPixels = 0;
  let alphaOnlyPixels = 0;
  let maxDelta = 0;
  for (let i = 0; i < expected; i += 4) {
    const dr = Math.abs(aBytes[i] - bBytes[i]);
    const dg = Math.abs(aBytes[i + 1] - bBytes[i + 1]);
    const db = Math.abs(aBytes[i + 2] - bBytes[i + 2]);
    const da = Math.abs(aBytes[i + 3] - bBytes[i + 3]);
    if (dr || dg || db || da) differingPixels += 1;
    if (da && !dr && !dg && !db) alphaOnlyPixels += 1;
    const local = Math.max(dr, dg, db, da);
    if (local > maxDelta) maxDelta = local;
  }

  const checks = {};
  if (args.expect === 'identical') checks.expectation = differingPixels === 0;
  if (args.expect === 'different') checks.expectation = differingPixels > 0;
  if (args.maxDiffering !== null && Number.isFinite(args.maxDiffering))
    checks.maxDiffering = differingPixels <= args.maxDiffering;

  const status = Object.values(checks).every(Boolean) ? 'PASS' : 'FAIL';
  const report = {
    status,
    scope:
      'Exact comparison of decoded RGBA bytes. Identical bytes are not visual acceptance, and a ' +
      'difference count is not a fidelity score.',
    a: {
      path: aPath,
      sha256: createHash('sha256').update(fs.readFileSync(aPath)).digest('hex'),
      bytes: fs.statSync(aPath).size,
    },
    b: {
      path: bPath,
      sha256: createHash('sha256').update(fs.readFileSync(bPath)).digest('hex'),
      bytes: fs.statSync(bPath).size,
    },
    width: aGeom.width,
    height: aGeom.height,
    pixelCount: aGeom.width * aGeom.height,
    differingPixels,
    alphaOnlyPixels,
    maxDelta,
    identical: differingPixels === 0,
    expectation: args.expect ?? null,
    checks,
    method: 'ffmpeg decode to rawvideo rgba for both images; per-pixel channel comparison in node',
  };

  if (status === 'PASS' && args.report) {
    const reportPath = path.resolve(args.report);
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
    report.reportPath = reportPath;
  }
  if (status !== 'PASS') console.error(`[verify-render-pair] FAIL ${JSON.stringify(checks)}`);

  console.log(JSON.stringify(report, null, 2));
  process.exit(status === 'PASS' ? 0 : 1);
}

main();
