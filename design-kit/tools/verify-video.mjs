#!/usr/bin/env node
/**
 * Verify a rendered video deliverable against declared expectations, with a real decoder.
 *
 * File size proves nothing: a blank encode and a finished one can be the same size. This reads the
 * container with ffprobe, counts actual decoded frames, checks resolution, frame rate, duration and
 * audio presence, records a SHA-256, and builds a contact sheet so a frame can be looked at.
 *
 * Usage:
 *   node verify-video.mjs --video <file.mp4>
 *        [--expect-width W] [--expect-height H] [--expect-fps F] [--expect-frames N]
 *        [--expect-duration S] [--expect-audio none|present]
 *        [--scene-seconds 4,12,20] [--contact-sheet <jpg>] [--report <json>]
 *
 * Exit codes: 0 all declared checks hold, 1 one failed, 2 usage error.
 *
 * Note: this host's ffmpeg has no drawtext filter, so the contact sheet carries no burned-in
 * timestamps; the report records which tile is which second instead of pretending otherwise.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';

function fail(msg, code = 1) {
  console.error(`[verify-video] ${msg}`);
  process.exit(code);
}

function parseArgs(argv) {
  const out = {
    video: null,
    width: null,
    height: null,
    fps: null,
    frames: null,
    duration: null,
    audio: null,
    sceneSeconds: null,
    contactSheet: null,
    report: null,
  };
  const take = (name, value) => {
    out[name] = value;
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--video') take('video', argv[++i]);
    else if (arg === '--expect-width') take('width', Number(argv[++i]));
    else if (arg === '--expect-height') take('height', Number(argv[++i]));
    else if (arg === '--expect-fps') take('fps', Number(argv[++i]));
    else if (arg === '--expect-frames') take('frames', Number(argv[++i]));
    else if (arg === '--expect-duration') take('duration', Number(argv[++i]));
    else if (arg === '--expect-audio') take('audio', argv[++i]);
    else if (arg === '--scene-seconds') take('sceneSeconds', argv[++i]);
    else if (arg === '--contact-sheet') take('contactSheet', argv[++i]);
    else if (arg === '--report') take('report', argv[++i]);
    else if (arg === '--help' || arg === '-h') out.help = true;
    else fail(`unknown option ${arg}`, 2);
  }
  if (out.audio && !['none', 'present'].includes(out.audio))
    fail('--expect-audio must be none or present', 2);
  return out;
}

const usage = () =>
  console.log(
    'Usage: node verify-video.mjs --video <file> [--expect-width W] [--expect-height H] ' +
      '[--expect-fps F] [--expect-frames N] [--expect-duration S] [--expect-audio none|present] ' +
      '[--scene-seconds a,b,c] [--contact-sheet <jpg>] [--report <json>]',
  );

function run(command, args, { capture = true } = {}) {
  const result = spawnSync(command, args, {
    maxBuffer: 1 << 30,
    encoding: capture ? 'utf8' : undefined,
    stdio: capture ? undefined : 'inherit',
  });
  if (result.error) fail(`${command} could not start: ${result.error.message}`);
  return result;
}

/** "25/1" -> 25, "30000/1001" -> 29.97 */
function parseRate(rate) {
  if (!rate) return null;
  const [numerator, denominator] = String(rate).split('/').map(Number);
  if (!Number.isFinite(numerator)) return null;
  if (!denominator) return numerator;
  return numerator / denominator;
}

function closeEnough(actual, expected, tolerance = 0.01) {
  return Math.abs(actual - expected) <= tolerance;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (args.help || !args.video) {
    usage();
    if (!args.video) process.exit(2);
    return;
  }

  const video = path.resolve(args.video);
  if (!fs.existsSync(video)) fail(`no video at ${video}`);

  const probe = run('ffprobe', [
    '-v',
    'error',
    '-count_frames',
    '-show_entries',
    'stream=codec_type,width,height,r_frame_rate,avg_frame_rate,nb_read_frames,nb_frames,codec_name',
    '-show_entries',
    'format=duration,format_name',
    '-of',
    'json',
    video,
  ]);
  if (probe.status !== 0) fail(`ffprobe could not read ${video}: ${probe.stderr?.trim()}`);
  const probed = JSON.parse(probe.stdout);
  const streams = probed.streams ?? [];
  const videoStream = streams.find((s) => s.codec_type === 'video');
  const audioStream = streams.find((s) => s.codec_type === 'audio');
  if (!videoStream) fail(`no video stream in ${video}`);

  const fps = parseRate(videoStream.avg_frame_rate) ?? parseRate(videoStream.r_frame_rate);
  const frameCount = Number(videoStream.nb_read_frames ?? videoStream.nb_frames ?? 0);
  const duration = Number(probed.format?.duration ?? 0);

  const checks = {};
  if (args.width !== null) checks.width = videoStream.width === args.width;
  if (args.height !== null) checks.height = videoStream.height === args.height;
  if (args.fps !== null) checks.fps = fps !== null && closeEnough(fps, args.fps, 0.05);
  if (args.frames !== null) checks.frames = frameCount === args.frames;
  if (args.duration !== null) checks.duration = closeEnough(duration, args.duration, 0.05);
  if (args.audio === 'none') checks.audioAbsent = !audioStream;
  if (args.audio === 'present') checks.audioPresent = Boolean(audioStream);
  // A declared frame count must also agree with the declared duration and rate, or one of the three
  // is wrong: catch that here rather than trusting the container's summary.
  if (args.frames !== null && args.duration !== null && fps !== null)
    checks.framesMatchDuration = closeEnough(
      frameCount,
      Math.round(fps * duration),
      Math.max(2, Math.round(fps * 0.2)),
    );

  const status = Object.values(checks).every(Boolean) ? 'PASS' : 'FAIL';

  // Contact sheet: 3 columns of scaled frames. No timestamps are burned in (this ffmpeg has no
  // drawtext), so the report maps each tile to its second.
  let contactSheet = null;
  let sceneSeconds = [];
  if (args.contactSheet) {
    const total = args.sceneSeconds
      ? args.sceneSeconds
          .split(',')
          .map((value) => Number(value.trim()))
          .filter(Number.isFinite)
      : (() => {
          const count = 9;
          const span = duration > 0 ? duration : 1;
          return Array.from({ length: count }, (_, index) =>
            Number(((span * (index + 1)) / (count + 1)).toFixed(3)),
          );
        })();
    sceneSeconds = total;
    const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'verify-video-'));
    const tiles = [];
    for (const [index, second] of total.entries()) {
      const tile = path.join(scratch, `tile-${String(index + 1).padStart(2, '0')}.png`);
      const grabbed = run('ffmpeg', [
        '-v',
        'error',
        '-y',
        '-ss',
        String(second),
        '-i',
        video,
        '-frames:v',
        '1',
        '-vf',
        'scale=640:360:force_original_aspect_ratio=decrease,pad=640:360:(ow-iw)/2:(oh-ih)/2',
        tile,
      ]);
      if (grabbed.status === 0) tiles.push(tile);
    }
    if (tiles.length) {
      const tileWidth = 640;
      const tileHeight = 360;
      const columns = Math.min(3, tiles.length);
      const layout = tiles
        .map(
          (_, index) =>
            `${(index % columns) * tileWidth}_${Math.floor(index / columns) * tileHeight}`,
        )
        .join('|');
      const sheetPath = path.resolve(args.contactSheet);
      fs.mkdirSync(path.dirname(sheetPath), { recursive: true });
      const inputs = tiles.flatMap((tile) => ['-i', tile]);
      const composed = run('ffmpeg', [
        '-v',
        'error',
        '-y',
        ...inputs,
        '-filter_complex',
        `xstack=inputs=${tiles.length}:layout=${layout}`,
        '-frames:v',
        '1',
        sheetPath,
      ]);
      if (composed.status === 0) contactSheet = sheetPath;
      else console.error(`[verify-video] contact sheet failed: ${composed.stderr?.trim()}`);
    }
    fs.rmSync(scratch, { recursive: true, force: true });
  }

  const report = {
    status,
    scope:
      'Container and decoded-frame checks with a contact sheet. Passing means the deliverable ' +
      'matches its declared shape; it is not a visual or editorial acceptance.',
    video,
    sha256: createHash('sha256').update(fs.readFileSync(video)).digest('hex'),
    bytes: fs.statSync(video).size,
    codec: videoStream.codec_name,
    width: videoStream.width,
    height: videoStream.height,
    fps,
    frames: frameCount,
    durationSeconds: duration,
    audio: audioStream ? audioStream.codec_name : 'none',
    expectations: {
      width: args.width,
      height: args.height,
      fps: args.fps,
      frames: args.frames,
      duration: args.duration,
      audio: args.audio,
    },
    checks,
    contactSheet,
    contactSheetSeconds: sceneSeconds,
    contactSheetLabels: 'none (this ffmpeg has no drawtext); tile order is contactSheetSeconds',
    method: 'ffprobe -count_frames for decoded frame count; ffmpeg seeks for the contact sheet',
  };

  if (status === 'PASS' && args.report) {
    const reportPath = path.resolve(args.report);
    fs.mkdirSync(path.dirname(reportPath), { recursive: true });
    fs.writeFileSync(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
    report.reportPath = reportPath;
  }
  if (status !== 'PASS') console.error(`[verify-video] FAIL ${JSON.stringify(checks)}`);

  console.log(JSON.stringify(report, null, 2));
  process.exit(status === 'PASS' ? 0 : 1);
}

main();
