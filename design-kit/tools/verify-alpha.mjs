#!/usr/bin/env node
/**
 * Inspect the alpha channel of a rendered PNG and assert an expectation.
 *
 * A transparency claim is a measurement, not a property of the file name: this reads the decoded
 * alpha plane through a real decoder (ffmpeg), reports the histogram, and refuses to write a
 * passing sidecar when the expectation does not hold.
 *
 * Usage:
 *   node verify-alpha.mjs --image <png> [--expect all-transparent|any-transparent|all-opaque|any-opaque]
 *                         [--report <json>] [--allow-empty-alpha]
 *
 * Exit codes: 0 the expectation holds (or none was asked), 1 it does not, 2 usage error.
 *
 * Trap this tool exists to avoid: an image without an alpha channel yields ZERO bytes from
 * alphaextract, so a naive "count the transparent bytes" check reads an opaque image as an empty
 * or failed read. Channel presence is tested first, from the container's pix_fmt.
 */
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

const EXPECTATIONS = ['all-transparent', 'any-transparent', 'all-opaque', 'any-opaque'];

function fail(msg, code = 1) {
  console.error(`[verify-alpha] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = { image: null, expect: null, report: null, allowEmptyAlpha: false };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (a === '--image') out.image = argv[++i];
    else if (a === '--expect') out.expect = argv[++i];
    else if (a === '--report') out.report = argv[++i];
    else if (a === '--allow-empty-alpha') out.allowEmptyAlpha = true;
    else if (a === '--help' || a === '-h') out.help = true;
    else fail(`unknown option ${a}`, 2);
  }
  if (out.expect && !EXPECTATIONS.includes(out.expect))
    fail(`--expect must be one of ${EXPECTATIONS.join(', ')}`, 2);
  return out;
}

const usage = () =>
  console.log(
    'Usage: node verify-alpha.mjs --image <png> ' +
      `[--expect ${EXPECTATIONS.join('|')}] [--report <json>]`,
  );

/** Run a tool and return { status, stdout(Buffer), stderr }. */
function run(command, args) {
  const result = spawnSync(command, args, { maxBuffer: 1 << 30 });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  return result;
}

/** Decode the alpha plane to one byte per pixel. Returns null when the image has no alpha. */
function readAlphaPlane(image, width, height, pixFmt) {
  const hasAlpha = /a/i.test(pixFmt ?? '');
  if (!hasAlpha) return { hasAlpha: false, plane: null };
  const result = run('ffmpeg', [
    '-v',
    'error',
    '-i',
    image,
    '-vf',
    'alphaextract',
    '-f',
    'rawvideo',
    '-pix_fmt',
    'gray',
    '-',
  ]);
  if (result.status !== 0)
    fail(`ffmpeg could not decode ${image}: ${result.stderr?.toString().trim()}`);
  const plane = result.stdout;
  const expected = width * height;
  if (plane.length !== expected)
    fail(`alpha plane is ${plane.length} bytes, expected ${expected} (${width}x${height})`);
  return { hasAlpha: true, plane };
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.image) {
    usage();
    if (!args.image) process.exit(2);
    return;
  }
  const image = path.resolve(args.image);
  if (!fs.existsSync(image)) fail(`no image at ${image}`);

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
  if (probe.status !== 0)
    fail(`ffprobe could not read ${image}: ${probe.stderr?.toString().trim()}`);
  const stream = JSON.parse(probe.stdout.toString()).streams?.[0];
  if (!stream) fail(`no video/image stream in ${image}`);

  const { width, height, pix_fmt: pixFmt } = stream;
  const { hasAlpha, plane } = readAlphaPlane(image, width, height, pixFmt);

  let transparent = 0;
  let partial = 0;
  let opaque = 0;
  let maxAlpha = null;
  if (hasAlpha) {
    for (const value of plane) {
      if (value === 0) transparent += 1;
      else if (value === 255) opaque += 1;
      else partial += 1;
    }
    let highest = 0;
    for (const value of plane) if (value > highest) highest = value;
    maxAlpha = highest;
  }

  const pixelCount = width * height;
  const alpha = {
    // An image with no alpha channel is fully opaque by definition; say that instead of reporting
    // the empty plane as "transparent".
    hasAlphaChannel: hasAlpha,
    transparentPixels: transparent,
    partialAlphaPixels: partial,
    opaquePixels: opaque,
    maxAlpha,
    allTransparent: hasAlpha && transparent === pixelCount,
    // "Transparent" in the design sense means any pixel below fully opaque, which includes partial
    // alpha. anyFullyTransparent keeps the strict reading available separately.
    anyTransparent: hasAlpha && transparent + partial > 0,
    anyFullyTransparent: hasAlpha && transparent > 0,
    allOpaque: !hasAlpha || opaque === pixelCount,
  };

  const checks = {};
  if (args.expect === 'all-transparent') checks.expectation = alpha.allTransparent;
  if (args.expect === 'any-transparent') checks.expectation = alpha.anyTransparent;
  if (args.expect === 'all-opaque') checks.expectation = alpha.allOpaque;
  if (args.expect === 'any-opaque') checks.expectation = hasAlpha ? opaque > 0 : true;

  const status = Object.values(checks).every(Boolean) ? 'PASS' : 'FAIL';
  const report = {
    status,
    scope:
      'Alpha plane read from a decoded frame (ffmpeg alphaextract), one byte per pixel. Records ' +
      'what the bytes are, not whether the design is correct or production-accepted.',
    image,
    imageSha256: createHash('sha256').update(fs.readFileSync(image)).digest('hex'),
    bytes: fs.statSync(image).size,
    width,
    height,
    pixelCount,
    pixFmt,
    expectation: args.expect ?? null,
    checks,
    alpha,
    method:
      'ffprobe pix_fmt for channel presence; ffmpeg alphaextract to rawvideo gray; histogram in node',
  };

  if (status === 'PASS') {
    if (args.report) {
      const reportPath = path.resolve(args.report);
      fs.mkdirSync(path.dirname(reportPath), { recursive: true });
      // 'wx' so a second run cannot silently replace recorded evidence.
      fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
      report.reportPath = reportPath;
    }
  } else {
    console.error(`[verify-alpha] FAIL ${JSON.stringify(checks)}`);
    console.error(
      `[verify-alpha] no passing sidecar written; alpha=${JSON.stringify(alpha)} pixFmt=${pixFmt}`,
    );
  }

  console.log(JSON.stringify(report, null, 2));
  process.exit(status === 'PASS' ? 0 : 1);
}

main();
