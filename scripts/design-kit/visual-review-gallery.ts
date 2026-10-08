import { createHash, randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertCanonicalChildDirectory } from './project-root';

export const VISUAL_REVIEW_PHASES = [
  'IN-start',
  'IN-preHOLD',
  'update-midpoint',
  'updated-HOLD-settled',
  'OUT-midpoint',
  'OUT-end',
] as const;

type JsonObject = Record<string, any>;
type GalleryImage = {
  phase: string;
  requestedTimestampFrame: number;
  requestedTimestampMs: number;
  compositionFrame: number;
  label: string;
  sourcePath: string;
  sha256: string;
  bytes: number;
  width: number;
  height: number;
  dataUri: string;
};

const SHA256 = /^[a-f0-9]{64}$/i;
const sha256 = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const within = (parent: string, candidate: string) => {
  const relative = path.relative(parent, candidate);
  return (
    relative !== '' &&
    relative !== '..' &&
    !relative.startsWith(`..${path.sep}`) &&
    !path.isAbsolute(relative)
  );
};

function escapeHtml(value: unknown): string {
  return String(value).replace(/[&<>"']/g, (char) => {
    const entities: Record<string, string> = {
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;',
    };
    return entities[char]!;
  });
}

function renderHtml(images: GalleryImage[], provenance: JsonObject): string {
  const cards = images
    .map((image) => {
      const label = escapeHtml(image.label);
      const img = `<img src="${image.dataUri}" alt="${label} still capture">`;
      return `<article class="phase"><h2>${escapeHtml(image.phase)}</h2><p class="timing">Requested timestamp: frame ${escapeHtml(image.requestedTimestampFrame)} / ${escapeHtml(image.requestedTimestampMs)} ms · planned composition position: frame ${escapeHtml(image.compositionFrame)}</p><div class="views"><figure><div class="checker" style="--image-aspect:${image.width}/${image.height}">${img}</div><figcaption>Checker background</figcaption></figure><figure><div class="black" style="--image-aspect:${image.width}/${image.height}">${img}</div><figcaption>Black background</figcaption></figure><figure><div class="white" style="--image-aspect:${image.width}/${image.height}">${img}</div><figcaption>White background</figcaption></figure></div><details><summary>Capture provenance</summary><dl><dt>Raw report sample label</dt><dd>${label}</dd><dt>Image path in report</dt><dd>${escapeHtml(image.sourcePath)}</dd><dt>Image SHA-256</dt><dd><code>${escapeHtml(image.sha256)}</code></dd><dt>Image bytes</dt><dd>${image.bytes}</dd><dt>Image dimensions</dt><dd>${image.width} × ${image.height}</dd></dl></details></article>`;
    })
    .join('\n');
  const sourceSha = escapeHtml(provenance.sha256);
  const sourcePath = escapeHtml(provenance.path);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'; object-src 'none'"><title>OGraf static visual review</title><style>
:root{color-scheme:light dark;font:16px/1.45 system-ui,sans-serif}body{margin:0;padding:2rem;background:#16191e;color:#f2f4f7}header{max-width:1100px;margin:0 auto 2rem}h1{font-size:1.8rem;margin:.2rem 0}.notice{border-left:4px solid #f0ae43;padding:.7rem 1rem;background:#252a31}.provenance{overflow-wrap:anywhere;color:#ccd3dc;font-size:.9rem}.phase{max-width:1500px;margin:1.5rem auto;padding:1rem;border:1px solid #444c56;border-radius:10px;background:#20242a}.timing{font-variant-numeric:tabular-nums;color:#cbd1d9}.views{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,320px),1fr));gap:1rem}figure{margin:0}.views>figure>div{aspect-ratio:var(--image-aspect);display:grid;place-items:center;overflow:hidden}.views img{display:block;width:100%;height:100%;object-fit:contain}.checker{background-color:#bbb;background-image:linear-gradient(45deg,#777 25%,transparent 25%),linear-gradient(-45deg,#777 25%,transparent 25%),linear-gradient(45deg,transparent 75%,#777 75%),linear-gradient(-45deg,transparent 75%,#777 75%);background-size:24px 24px;background-position:0 0,0 12px,12px -12px,-12px 0}.black{background:#000}.white{background:#fff;color:#111}figcaption{font-size:.85rem;color:#cbd1d9;margin:.35rem 0}details{margin-top:.8rem}dl{display:grid;grid-template-columns:minmax(150px,220px) 1fr;gap:.3rem .8rem;overflow-wrap:anywhere}dt{font-weight:650}dd{margin:0}code{overflow-wrap:anywhere}.gate{max-width:1100px;margin:auto;padding:1rem;border:1px solid #826829;background:#312b1e}
</style></head><body><header><h1>OGraf static visual review gallery</h1><p class="notice">Still captures only. Opaque PNGs retain their baked background; checker, black and white views do not prove alpha transparency. This gallery does not grant visual approval, establish pixel parity, certify motion quality, or measure real-time playout. The representative moving-video input was not provided; motion review remains an open gate.</p><p class="provenance">Source report: <code>${sourcePath}</code><br>Source report SHA-256: <code>${sourceSha}</code></p></header>${cards}<p class="gate">Open gate: supply and review representative moving-video input separately. These six stills cannot establish motion continuity or frame-accurate timing.</p></body></html>\n`;
}

export async function createVisualReviewGallery(options: {
  repoRoot: string;
  reportPath: string;
  expectedReportSha256: string;
  /** Optional absolute destination, useful for callers that need to choose a new evidence directory. */
  outputDirectory?: string;
}) {
  if (
    !path.isAbsolute(options.reportPath) ||
    path.win32.isAbsolute(options.reportPath) !== (process.platform === 'win32')
  )
    throw new Error('Report path must be absolute for this host.');
  if (!SHA256.test(options.expectedReportSha256))
    throw new Error('Expected report SHA-256 is malformed.');

  const projectRoot = await fs.realpath(options.repoRoot);
  const designKitRoot = await assertCanonicalChildDirectory(
    projectRoot,
    path.join(projectRoot, 'design-kit'),
    'Project design-kit',
  );
  const reportsRoot = await assertCanonicalChildDirectory(
    designKitRoot,
    path.join(designKitRoot, 'reports'),
    'Project design-kit/reports',
  );
  const reportRealPath = await fs.realpath(options.reportPath);
  if (!within(reportsRoot, reportRealPath))
    throw new Error('Report must be inside project design-kit/reports.');
  const relativeReport = path.relative(reportsRoot, reportRealPath).split(path.sep);
  if (relativeReport.length < 2)
    throw new Error('Report must be retained beneath a categorized design-kit/reports directory.');
  const reportDirectory = path.dirname(reportRealPath);
  const reportBytes = await fs.readFile(reportRealPath);
  const reportDigest = sha256(reportBytes);
  if (reportDigest.toLowerCase() !== options.expectedReportSha256.toLowerCase())
    throw new Error('Source report SHA-256 mismatch.');

  let report: JsonObject;
  try {
    report = JSON.parse(reportBytes.toString('utf8'));
  } catch {
    throw new Error('Source report is not valid JSON.');
  }
  if (report.schemaVersion !== 'ograf-native-runtime-roundtrip/v1')
    throw new Error('Unsupported runtime-roundtrip report schema.');
  const samples: JsonObject[] = report.runtime?.nonRealtime?.samples;
  const artifacts: JsonObject[] = report.artifacts;
  if (!Array.isArray(samples) || !Array.isArray(artifacts))
    throw new Error('Report must contain runtime non-realtime samples and artifacts arrays.');
  const pngArtifacts = artifacts.filter(
    (item) => typeof item?.path === 'string' && item.path.toLowerCase().endsWith('.png'),
  );
  if (
    pngArtifacts.length !== artifacts.length ||
    new Set(pngArtifacts.map((item) => item.path)).size !== pngArtifacts.length
  )
    throw new Error('Report PNG artifact list is malformed or contains duplicate paths.');
  const verifiedArtifacts = new Map<
    string,
    { sha256: string; bytes: number; width: number; height: number; dataUri: string }
  >();
  for (const item of pngArtifacts) {
    if (
      !SHA256.test(String(item.sha256 ?? '')) ||
      !Number.isSafeInteger(item.bytes) ||
      item.bytes < 1
    )
      throw new Error(`PNG artifact metadata is malformed: ${String(item.path)}`);
    if (
      path.isAbsolute(item.path) ||
      path.win32.isAbsolute(item.path) ||
      item.path.split(/[\\/]/).includes('..')
    )
      throw new Error(`PNG artifact path must be report-relative and confined: ${item.path}`);
    const candidate = path.resolve(reportDirectory, item.path);
    const realFile = await fs.realpath(candidate);
    if (!within(reportDirectory, realFile))
      throw new Error(`PNG artifact escaped the report directory: ${item.path}`);
    const stat = await fs.stat(realFile);
    if (!stat.isFile()) throw new Error(`PNG artifact is not a file: ${item.path}`);
    const bytes = await fs.readFile(realFile);
    const digest = sha256(bytes);
    if (bytes.length !== item.bytes || digest.toLowerCase() !== String(item.sha256).toLowerCase())
      throw new Error(`PNG artifact byte count or SHA-256 mismatch: ${item.path}`);
    if (bytes.subarray(0, 8).toString('hex') !== '89504e470d0a1a0a')
      throw new Error(`Artifact is not a PNG image: ${item.path}`);
    if (bytes.length < 24 || bytes.subarray(12, 16).toString('ascii') !== 'IHDR')
      throw new Error(`PNG artifact has no complete IHDR header: ${item.path}`);
    const width = bytes.readUInt32BE(16);
    const height = bytes.readUInt32BE(20);
    if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1)
      throw new Error(`PNG artifact dimensions are invalid: ${item.path}`);
    verifiedArtifacts.set(item.path, {
      sha256: digest,
      bytes: bytes.length,
      width,
      height,
      dataUri: `data:image/png;base64,${bytes.toString('base64')}`,
    });
  }
  if (verifiedArtifacts.size !== pngArtifacts.length)
    throw new Error('PNG artifact count verification failed.');

  const selected: GalleryImage[] = [];
  for (const phase of VISUAL_REVIEW_PHASES) {
    const phaseArtifacts = pngArtifacts.filter(
      (item) => item.mode === 'non-realtime' && item.label === phase,
    );
    if (phaseArtifacts.length !== 1)
      throw new Error(
        `Expected exactly one non-realtime artifact labeled ${phase}; found ${phaseArtifacts.length}.`,
      );
    const artifactRecord = phaseArtifacts[0]!;
    const matchingSamples = samples.filter((sample) => sample?.path === artifactRecord.path);
    if (matchingSamples.length !== 1)
      throw new Error(
        `Expected exactly one sample correlated to ${phase} artifact path; found ${matchingSamples.length}.`,
      );
    const sample = matchingSamples[0]!;
    const artifact = verifiedArtifacts.get(artifactRecord.path);
    if (
      !artifact ||
      artifact.sha256.toLowerCase() !== String(artifactRecord.sha256 ?? '').toLowerCase() ||
      artifact.sha256.toLowerCase() !== String(sample.sha256 ?? '').toLowerCase()
    )
      throw new Error(`Sample ${phase} does not match its verified PNG artifact.`);
    for (const field of ['requestedTimestampFrame', 'requestedTimestampMs', 'compositionFrame']) {
      if (!Number.isFinite(sample[field]))
        throw new Error(`Sample phase ${phase} is missing finite ${field}.`);
    }
    selected.push({
      phase,
      requestedTimestampFrame: sample.requestedTimestampFrame,
      requestedTimestampMs: sample.requestedTimestampMs,
      compositionFrame: sample.compositionFrame,
      label: String(sample.label ?? artifactRecord.label),
      sourcePath: artifactRecord.path,
      sha256: artifact.sha256,
      bytes: artifact.bytes,
      width: artifact.width,
      height: artifact.height,
      dataUri: artifact.dataUri,
    });
  }

  const defaultParent = reportDirectory;
  const destination = options.outputDirectory
    ? path.resolve(options.outputDirectory)
    : path.join(defaultParent, `visual-review-gallery-${randomUUID()}`);
  const parent = path.dirname(destination);
  const parentReal = await fs.realpath(parent);
  if (!within(reportsRoot, parentReal) && parentReal !== reportsRoot)
    throw new Error('Gallery output parent must remain inside design-kit/reports.');
  if (parentReal !== parent) throw new Error('Gallery output parent must not be a symlink.');
  const relativeDestination = path.relative(reportsRoot, destination);
  if (
    !relativeDestination ||
    relativeDestination.startsWith('..') ||
    path.isAbsolute(relativeDestination)
  )
    throw new Error('Gallery output must be a new path inside design-kit/reports.');
  await fs.mkdir(destination); // Existing paths fail; never overwrite or merge.
  const destinationReal = await fs.realpath(destination);
  if (!within(reportsRoot, destinationReal)) {
    await fs.rmdir(destinationReal);
    throw new Error('Gallery output escaped design-kit/reports.');
  }

  const manifest = {
    schemaVersion: 'ograf-static-visual-review-gallery/v1',
    status: 'STATIC_STILLS_REVIEW_ONLY',
    generatedAt: new Date().toISOString(),
    sourceReport: { path: reportRealPath, sha256: reportDigest, bytes: reportBytes.length },
    verifiedPngArtifactCount: verifiedArtifacts.size,
    selectedPhaseCount: selected.length,
    representativeMovingVideo: { status: 'not-provided', gate: 'open' },
    limits: [
      'PNG byte count, SHA-256, signature and IHDR dimensions are checked; full image decoding is a separate browser review.',
      'Opaque PNGs retain their baked background; background views do not prove alpha transparency.',
      'No visual approval or pixel-parity claim.',
      'No real-time timing certification.',
      'Motion review requires representative moving-video input.',
    ],
    images: selected.map(({ dataUri: _dataUri, ...item }) => item),
  };
  await fs.writeFile(
    path.join(destinationReal, 'index.html'),
    renderHtml(selected, manifest.sourceReport),
    { flag: 'wx' },
  );
  await fs.writeFile(
    path.join(destinationReal, 'manifest.json'),
    `${JSON.stringify(manifest, null, 2)}\n`,
    { flag: 'wx' },
  );
  return {
    directory: destinationReal,
    htmlPath: path.join(destinationReal, 'index.html'),
    manifestPath: path.join(destinationReal, 'manifest.json'),
    manifest,
  };
}
