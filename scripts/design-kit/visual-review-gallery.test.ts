import { realpathSync } from 'node:fs';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createVisualReviewGallery, VISUAL_REVIEW_PHASES } from './visual-review-gallery';

const PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADUlEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
  'base64',
);
const digest = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const roots: string[] = [];

async function fixture() {
  const root = await fs.mkdtemp(path.join(realpathSync.native(os.tmpdir()), 'ograf-gallery-test-'));
  roots.push(root);
  const evidence = path.join(root, 'design-kit', 'reports', 'runtime-roundtrip', 'pilot');
  await fs.mkdir(evidence, { recursive: true });
  const artifacts = [] as Array<Record<string, unknown>>;
  const samples = VISUAL_REVIEW_PHASES.map((phase, index) => {
    const name = `${index}.png`;
    return fs.writeFile(path.join(evidence, name), PNG).then(() => {
      const item = {
        path: name,
        sha256: digest(PNG),
        bytes: PNG.length,
        mode: 'non-realtime',
        label: phase,
      };
      artifacts[index] = item;
      return {
        path: name,
        sha256: item.sha256,
        requestedTimestampFrame: index + 1,
        requestedTimestampMs: (index + 1) * 40,
        compositionFrame: index,
      };
    });
  });
  const resolvedSamples = await Promise.all(samples);
  const reportPath = path.join(evidence, 'runtime-roundtrip-report.json');
  const report: any = {
    schemaVersion: 'ograf-native-runtime-roundtrip/v1',
    runtime: { nonRealtime: { samples: resolvedSamples } },
    artifacts,
  };
  await fs.writeFile(reportPath, JSON.stringify(report));
  const reportBytes = await fs.readFile(reportPath);
  return { root, evidence, reportPath, report, reportSha256: digest(reportBytes) };
}

afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => fs.rm(root, { recursive: true, force: true })));
});

describe('static visual review gallery', () => {
  it('verifies retained report and PNGs, then writes self-contained stills plus provenance', async () => {
    const f = await fixture();
    const result = await createVisualReviewGallery({
      repoRoot: f.root,
      reportPath: f.reportPath,
      expectedReportSha256: f.reportSha256,
    });
    const html = await fs.readFile(result.htmlPath, 'utf8');
    const manifest = JSON.parse(await fs.readFile(result.manifestPath, 'utf8'));
    expect(html).toContain('data:image/png;base64,');
    expect(html).toContain('Requested timestamp: frame 1 / 40 ms');
    expect(html).toContain('planned composition position: frame 0');
    expect(html).toContain('representative moving-video input was not provided');
    expect(html).toContain("default-src 'none'");
    expect(html).not.toContain('<script');
    expect(manifest.sourceReport.sha256).toBe(f.reportSha256);
    expect(manifest.verifiedPngArtifactCount).toBe(6);
    expect(manifest.images).toHaveLength(6);
    expect(manifest.images.every((item: any) => item.sha256 === digest(PNG))).toBe(true);
    expect(manifest.images[0]).toMatchObject({ width: 1, height: 1 });
    expect(html).toContain('style="--image-aspect:1/1"');
    expect(html).toContain(f.reportPath);
    expect(manifest.representativeMovingVideo.status).toBe('not-provided');
  });

  it('rejects report hash mismatch, byte/SHA mismatches, and artifact traversal', async () => {
    const f = await fixture();
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: '0'.repeat(64),
      }),
    ).rejects.toThrow(/report SHA-256 mismatch/);
    const originalArtifact = { ...f.report.artifacts[0] };
    f.report.artifacts[0]!.bytes = Number(f.report.artifacts[0]!.bytes) + 1;
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    let bytes = await fs.readFile(f.reportPath);
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
      }),
    ).rejects.toThrow(/byte count or SHA-256 mismatch/);
    f.report.artifacts[0] = { ...originalArtifact, sha256: '0'.repeat(64) };
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    bytes = await fs.readFile(f.reportPath);
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
      }),
    ).rejects.toThrow(/byte count or SHA-256 mismatch/);
    f.report.artifacts[0]!.path = '../outside.png';
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    bytes = await fs.readFile(f.reportPath);
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
      }),
    ).rejects.toThrow(/confined/);
  });

  it('rejects duplicate or missing non-realtime phase artifact labels and path correlations', async () => {
    const f = await fixture();
    const duplicate = { ...f.report.artifacts[0]!, path: 'duplicate.png' };
    await fs.writeFile(path.join(f.evidence, 'duplicate.png'), PNG);
    f.report.artifacts.push(duplicate);
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    let bytes = await fs.readFile(f.reportPath);
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
      }),
    ).rejects.toThrow(/exactly one/);
    f.report.artifacts = f.report.artifacts.filter((artifact: any) => artifact.label !== 'OUT-end');
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    bytes = await fs.readFile(f.reportPath);
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
      }),
    ).rejects.toThrow(/exactly one/);
  });

  it('HTML-escapes report-controlled labels and refuses an existing output directory', async () => {
    const f = await fixture();
    f.report.runtime.nonRealtime.samples[0]!.label = '<img src=x onerror=1>';
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    const output = path.join(f.evidence, 'gallery');
    const hostileBytes = await fs.readFile(f.reportPath);
    const result = await createVisualReviewGallery({
      repoRoot: f.root,
      reportPath: f.reportPath,
      expectedReportSha256: digest(hostileBytes),
      outputDirectory: output,
    });
    const html = await fs.readFile(result.htmlPath, 'utf8');
    expect(html).toContain('&lt;img src=x onerror=1&gt;');
    expect(html).not.toContain('<img src=x onerror=1>');
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(hostileBytes),
        outputDirectory: output,
      }),
    ).rejects.toThrow();
  });

  it('rejects output paths outside the central report tree', async () => {
    const f = await fixture();
    const siblingEvidence = path.join(f.root, 'design-workspaces', 'sibling', 'evidence');
    await fs.mkdir(siblingEvidence, { recursive: true });
    const bytes = await fs.readFile(f.reportPath);
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
        outputDirectory: path.join(siblingEvidence, 'gallery'),
      }),
    ).rejects.toThrow(/inside design-kit\/reports/);
  });

  it('rejects symlink escapes for PNG artifacts and output parents', async ({ skip }) => {
    const f = await fixture();
    const outside = path.join(f.root, 'outside.png');
    await fs.writeFile(outside, PNG);
    const artifactLink = path.join(f.evidence, 'linked.png');
    try {
      await fs.symlink(outside, artifactLink);
    } catch {
      skip('Symlink creation is unavailable under the current Windows policy.');
      return;
    }
    f.report.runtime.nonRealtime.samples[0]!.path = 'linked.png';
    f.report.artifacts[0]!.path = 'linked.png';
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    let bytes = await fs.readFile(f.reportPath);
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
      }),
    ).rejects.toThrow(/escaped/);

    f.report.runtime.nonRealtime.samples[0]!.path = '0.png';
    f.report.artifacts[0]!.path = '0.png';
    await fs.writeFile(f.reportPath, JSON.stringify(f.report));
    bytes = await fs.readFile(f.reportPath);
    const linkedOutput = path.join(f.root, 'design-kit', 'reports', 'evidence-link');
    try {
      await fs.symlink(f.evidence, linkedOutput, 'junction');
    } catch {
      skip('Junction creation is unavailable under the current Windows policy.');
      return;
    }
    await expect(
      createVisualReviewGallery({
        repoRoot: f.root,
        reportPath: f.reportPath,
        expectedReportSha256: digest(bytes),
        outputDirectory: path.join(linkedOutput, 'gallery'),
      }),
    ).rejects.toThrow(/symlink|inside/);
  });
});
