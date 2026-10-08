import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

type AnyRecord = Record<string, any>;
const digestPattern = /^[a-f0-9]{64}$/;
export type UiAdoptedProjectInput = {
  /** Retained exact MCP get_project JSON written by ui-import-adoption-probe. */
  snapshotPath: string;
  snapshotSha256: string;
  /** Completed UI adoption probe report that links this exact snapshot and ZIP. */
  adoptionReportPath: string;
  adoptionReportSha256: string;
};
export type VerifiedUiAdoptedProject = {
  project: AnyRecord;
  snapshotPath: string;
  snapshotSha256: string;
  snapshotBytes: number;
  adoptionReportPath: string;
  adoptionReportSha256: string;
  adoptionReport: AnyRecord;
};
const sha = (value: Uint8Array | string) => createHash('sha256').update(value).digest('hex');

/** Verify retained UI provenance before treating its snapshot as the render source. */
export async function loadVerifiedUiAdoptedProject(
  input: UiAdoptedProjectInput,
  expectedZipPath: string,
  expectedZipSha256: string,
  reportsRoot: string,
): Promise<VerifiedUiAdoptedProject> {
  if (!path.isAbsolute(input.snapshotPath) || !path.isAbsolute(input.adoptionReportPath))
    throw new Error('UI snapshot and adoption report paths must be explicit absolute paths.');
  if (
    !digestPattern.test(input.snapshotSha256) ||
    !digestPattern.test(input.adoptionReportSha256) ||
    !digestPattern.test(expectedZipSha256)
  )
    throw new Error(
      'UI snapshot, adoption report, and saved ZIP SHA-256 values must be lowercase 64-character digests.',
    );
  const [snapshotPath, adoptionReportPath, zipPath] = await Promise.all([
    fs.realpath(input.snapshotPath),
    fs.realpath(input.adoptionReportPath),
    fs.realpath(expectedZipPath),
  ]);
  const reportsReal = await fs.realpath(reportsRoot);
  for (const [label, file] of [
    ['UI snapshot', snapshotPath],
    ['UI adoption report', adoptionReportPath],
    ['saved ZIP', zipPath],
  ] as const) {
    const relative = path.relative(reportsReal, file);
    if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
      throw new Error(`${label} must be retained under project design-kit/reports.`);
  }
  if (
    snapshotPath === adoptionReportPath ||
    snapshotPath === zipPath ||
    adoptionReportPath === zipPath
  )
    throw new Error('UI snapshot, adoption report, and saved ZIP must be distinct retained files.');
  const [snapshotBytes, reportBytes] = await Promise.all([
    fs.readFile(snapshotPath),
    fs.readFile(adoptionReportPath),
  ]);
  const snapshotSha256 = sha(snapshotBytes);
  const adoptionReportSha256 = sha(reportBytes);
  if (snapshotSha256 !== input.snapshotSha256)
    throw new Error(`UI-adopted project snapshot SHA-256 mismatch: ${snapshotPath}`);
  if (adoptionReportSha256 !== input.adoptionReportSha256)
    throw new Error(`UI adoption report SHA-256 mismatch: ${adoptionReportPath}`);
  const snapshot = JSON.parse(snapshotBytes.toString('utf8')) as AnyRecord;
  const adoptionReport = JSON.parse(reportBytes.toString('utf8')) as AnyRecord;
  const project = snapshot?.project;
  if (
    !project ||
    typeof project.id !== 'string' ||
    !Array.isArray(project.compositions) ||
    !project.compositions.length
  )
    throw new Error(
      'Retained get_project snapshot does not contain a native project with compositions.',
    );
  const link = adoptionReport.uiAdoptedProjectSnapshot;
  if (!link || typeof link.path !== 'string' || link.sha256 !== input.snapshotSha256)
    throw new Error(
      'UI adoption report does not identify the supplied exact native project snapshot.',
    );
  if ((await fs.realpath(link.path)) !== snapshotPath)
    throw new Error('UI adoption report snapshot path does not resolve to the supplied snapshot.');
  if (
    !['PASS_WITH_HUMAN_REVIEW', 'UI_ADOPTED_WITH_CONVERSION_REVIEW_REQUIRED'].includes(
      adoptionReport.status,
    )
  )
    throw new Error(
      `UI adoption report status is not an accepted completed result: ${String(adoptionReport.status)}.`,
    );
  if (
    adoptionReport.gates?.uiImport !== 'PASS' ||
    adoptionReport.gates?.replacement !== 'PASS' ||
    adoptionReport.gates?.validation !== 'PASS'
  )
    throw new Error(
      'UI adoption report must show passing import, replacement, and editor validation gates.',
    );
  if (adoptionReport.gates?.editorNormalizationParity !== 'PASS')
    throw new Error(
      'UI adoption report must show actual editor migration parity before its snapshot can be used as the adopted render source.',
    );
  const reportPackagePath = adoptionReport.input?.savedPackage;
  if (
    typeof reportPackagePath !== 'string' ||
    (await fs.realpath(reportPackagePath)) !== zipPath ||
    adoptionReport.input?.savedPackageSha256 !== expectedZipSha256
  )
    throw new Error('UI adoption report is not bound to the exact saved ZIP being rendered.');
  return {
    project,
    snapshotPath,
    snapshotSha256,
    snapshotBytes: snapshotBytes.length,
    adoptionReportPath,
    adoptionReportSha256,
    adoptionReport,
  };
}
