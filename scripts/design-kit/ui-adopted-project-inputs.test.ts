import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import {
  loadVerifiedUiAdoptedProject,
  type UiAdoptedProjectInput,
} from './ui-adopted-project-inputs';
const sha = (value: string) => createHash('sha256').update(value).digest('hex');

async function fixture() {
  // Keep transient snapshots outside sourceIdentity's canonical source roots.
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ograf-ui-adopted-input-test-'));
  const reportsRoot = path.join(dir, 'design-kit/reports');
  await mkdir(reportsRoot, { recursive: true });
  const zipPath = path.join(reportsRoot, 'saved.zip');
  const snapshotPath = path.join(reportsRoot, 'ui-adopted-native-project.json');
  const adoptionReportPath = path.join(reportsRoot, 'ui-adoption-report.json');
  const zipText = 'real retained ZIP bytes';
  const snapshotText = JSON.stringify({
    revision: 8,
    project: { id: 'project-ui', compositions: [{ id: 'comp-ui' }] },
  });
  await writeFile(zipPath, zipText);
  await writeFile(snapshotPath, snapshotText);
  const report = {
    status: 'UI_ADOPTED_WITH_CONVERSION_REVIEW_REQUIRED',
    input: { savedPackage: zipPath, savedPackageSha256: sha(zipText) },
    uiAdoptedProjectSnapshot: { path: snapshotPath, sha256: sha(snapshotText) },
    gates: {
      uiImport: 'PASS',
      replacement: 'PASS',
      validation: 'PASS',
      editorNormalizationParity: 'PASS',
    },
  };
  const reportText = JSON.stringify(report);
  await writeFile(adoptionReportPath, reportText);
  const input: UiAdoptedProjectInput = {
    snapshotPath,
    snapshotSha256: sha(snapshotText),
    adoptionReportPath,
    adoptionReportSha256: sha(reportText),
  };
  return { dir, reportsRoot, zipPath, input, zipSha256: sha(zipText), snapshotText, reportText };
}

describe('retained UI-adopted project inputs', () => {
  it('accepts only the linked native snapshot/report and ZIP provenance', async () => {
    const value = await fixture();
    try {
      const verified = await loadVerifiedUiAdoptedProject(
        value.input,
        value.zipPath,
        value.zipSha256,
        value.reportsRoot,
      );
      expect(verified.project.id).toBe('project-ui');
      expect(verified.snapshotSha256).toBe(value.input.snapshotSha256);
      expect(verified.adoptionReportSha256).toBe(value.input.adoptionReportSha256);
    } finally {
      await rm(value.dir, { recursive: true, force: true });
    }
  });
  it('rejects snapshot/report digests that do not match their retained bytes', async () => {
    const value = await fixture();
    try {
      await expect(
        loadVerifiedUiAdoptedProject(
          { ...value.input, snapshotSha256: sha('wrong') },
          value.zipPath,
          value.zipSha256,
          value.reportsRoot,
        ),
      ).rejects.toThrow(/snapshot SHA-256 mismatch/);
      await expect(
        loadVerifiedUiAdoptedProject(
          { ...value.input, adoptionReportSha256: sha('wrong') },
          value.zipPath,
          value.zipSha256,
          value.reportsRoot,
        ),
      ).rejects.toThrow(/report SHA-256 mismatch/);
    } finally {
      await rm(value.dir, { recursive: true, force: true });
    }
  });
  it('rejects unlinked or failed UI gates and a different saved ZIP', async () => {
    const value = await fixture();
    try {
      const report = JSON.parse(value.reportText);
      report.gates.replacement = 'FAIL';
      const failed = JSON.stringify(report);
      await writeFile(value.input.adoptionReportPath, failed);
      await expect(
        loadVerifiedUiAdoptedProject(
          { ...value.input, adoptionReportSha256: sha(failed) },
          value.zipPath,
          value.zipSha256,
          value.reportsRoot,
        ),
      ).rejects.toThrow(/passing import, replacement, and editor validation/);
      report.gates.replacement = 'PASS';
      report.gates.editorNormalizationParity = 'PASS';
      report.uiAdoptedProjectSnapshot.sha256 = sha('other snapshot');
      const unlinked = JSON.stringify(report);
      await writeFile(value.input.adoptionReportPath, unlinked);
      await expect(
        loadVerifiedUiAdoptedProject(
          { ...value.input, adoptionReportSha256: sha(unlinked) },
          value.zipPath,
          value.zipSha256,
          value.reportsRoot,
        ),
      ).rejects.toThrow(/does not identify/);
      await writeFile(value.input.adoptionReportPath, value.reportText);
      await expect(
        loadVerifiedUiAdoptedProject(
          value.input,
          value.zipPath,
          sha('different ZIP'),
          value.reportsRoot,
        ),
      ).rejects.toThrow(/exact saved ZIP/);
    } finally {
      await rm(value.dir, { recursive: true, force: true });
    }
  });
  it('requires explicit absolute retained input paths', async () => {
    const value = await fixture();
    try {
      await expect(
        loadVerifiedUiAdoptedProject(
          { ...value.input, snapshotPath: 'relative.json' },
          value.zipPath,
          value.zipSha256,
          value.reportsRoot,
        ),
      ).rejects.toThrow(/absolute paths/);
    } finally {
      await rm(value.dir, { recursive: true, force: true });
    }
  });
  it('rejects path aliasing between snapshot, report, and ZIP', async () => {
    const value = await fixture();
    try {
      await expect(
        loadVerifiedUiAdoptedProject(
          { ...value.input, adoptionReportPath: value.zipPath },
          value.zipPath,
          value.zipSha256,
          value.reportsRoot,
        ),
      ).rejects.toThrow(/must be distinct/);
    } finally {
      await rm(value.dir, { recursive: true, force: true });
    }
  });
  it('rejects retained UI evidence outside the central reports tree', async () => {
    const value = await fixture();
    try {
      const outside = path.join(value.dir, 'elsewhere');
      await writeFile(outside, value.snapshotText);
      await expect(
        loadVerifiedUiAdoptedProject(
          { ...value.input, snapshotPath: outside },
          value.zipPath,
          value.zipSha256,
          value.reportsRoot,
        ),
      ).rejects.toThrow(/under project design-kit\/reports/);
    } finally {
      await rm(value.dir, { recursive: true, force: true });
    }
  });
});
