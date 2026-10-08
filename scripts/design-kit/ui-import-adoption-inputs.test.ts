import { realpathSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { mkdtemp, readFile, rm, writeFile, mkdir, symlink } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import {
  parseUiImportProbeArgs,
  verifyFileDigest,
  confinedArtifactPath,
  assertSavedPackageMembership,
  assertEvidenceOutput,
} from './ui-import-adoption-inputs';
const sha = (value: string) => createHash('sha256').update(value).digest('hex');
const base = [
  '--saved-package',
  'pkg.zip',
  '--saved-package-sha256',
  'a'.repeat(64),
  '--retained-report',
  'report.json',
  '--retained-report-sha256',
  'b'.repeat(64),
  '--output',
  'out.json',
  '--mcp',
  'http://127.0.0.1:4319/mcp',
  '--editor',
  'http://127.0.0.1:5174',
  '--playwright-module',
  'pw.cjs',
  '--executable',
  'browser.exe',
];
describe('UI import adoption probe inputs', () => {
  it('requires matching explicit report and digest pairs', () => {
    expect(() =>
      parseUiImportProbeArgs(
        base.filter((x) => x !== '--retained-report-sha256' && x !== 'b'.repeat(64)),
      ),
    ).toThrow(/matching pairs/);
    expect(() => parseUiImportProbeArgs([...base, '--retained-report', 'second.json'])).toThrow(
      /matching pairs/,
    );
  });
  it('rejects the shared user editor and MCP ports', () => {
    expect(() =>
      parseUiImportProbeArgs(
        base.map((x, i) =>
          i === base.indexOf('http://127.0.0.1:4319/mcp') ? 'http://127.0.0.1:4318/mcp' : x,
        ),
      ),
    ).toThrow(/excluded/);
    expect(() =>
      parseUiImportProbeArgs(
        base.map((x, i) =>
          i === base.indexOf('http://127.0.0.1:5174') ? 'http://127.0.0.1:5173' : x,
        ),
      ),
    ).toThrow(/excluded/);
    expect(() =>
      parseUiImportProbeArgs(
        base.map((x, i) =>
          i === base.indexOf('http://127.0.0.1:4319/mcp') ? 'http://127.0.0.1:4320/mcp' : x,
        ),
      ),
    ).toThrow(/owned launcher port/);
  });
  it('verifies retained bytes against the supplied SHA-256', async () => {
    const dir = await mkdtemp(
      path.join(realpathSync.native(os.tmpdir()), 'ograf-ui-import-input-'),
    );
    try {
      const file = path.join(dir, 'report.json');
      await writeFile(file, 'retained evidence');
      const bytes = await verifyFileDigest({ path: file, sha256: sha('retained evidence') });
      expect(bytes.toString()).toBe(await readFile(file, 'utf8'));
      await expect(verifyFileDigest({ path: file, sha256: sha('wrong') })).rejects.toThrow(
        /SHA-256 mismatch/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it('confines retained report artifacts before reading and requires ZIP membership', async () => {
    const dir = await mkdtemp(path.join(realpathSync.native(os.tmpdir()), 'ograf-ui-artifact-'));
    try {
      const zip = path.join(dir, 'saved.zip');
      await writeFile(zip, 'exact saved bytes');
      const report = path.join(dir, 'report.json');
      expect(await confinedArtifactPath(report, 'saved.zip')).toBe(zip);
      await expect(confinedArtifactPath(report, '../saved.zip')).rejects.toThrow(
        /confined relative/,
      );
      await expect(confinedArtifactPath(report, '..\\saved.zip')).rejects.toThrow(
        /confined relative/,
      );
      await expect(confinedArtifactPath(report, zip)).rejects.toThrow(/confined relative/);
      await expect(confinedArtifactPath(report, 'C:\\outside.zip')).rejects.toThrow(
        /confined relative/,
      );
      const digest = sha('exact saved bytes');
      expect(() =>
        assertSavedPackageMembership(zip, digest, [{ path: zip, sha256: digest }]),
      ).not.toThrow();
      expect(() =>
        assertSavedPackageMembership(zip, digest, [{ path: zip, sha256: 'a'.repeat(64) }]),
      ).toThrow(/not an identified artifact/);
      expect(() =>
        assertSavedPackageMembership(zip, digest, [
          { path: path.join(dir, 'other.zip'), sha256: digest },
        ]),
      ).toThrow(/not an identified artifact/);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it('confines report writes to the external projects report tree', async () => {
    const dir = await mkdtemp(path.join(realpathSync.native(os.tmpdir()), 'ograf-ui-output-'));
    try {
      await mkdir(path.join(dir, 'design-kit/reports'), { recursive: true });
      await expect(
        assertEvidenceOutput(
          dir,
          path.join(dir, 'design-kit/reports/ui-import-adoption/import/report.json'),
        ),
      ).resolves.toBeUndefined();
      await expect(assertEvidenceOutput(dir, path.join(dir, '../outside.json'))).rejects.toThrow(
        /under design-kit\/reports/,
      );
      await expect(
        assertEvidenceOutput(dir, path.join(dir, 'design-workspaces/test/evidence/report.json')),
      ).rejects.toThrow(/under design-kit\/reports/);
      const external = path.join(dir, 'outside');
      await mkdir(external);
      const linked = path.join(dir, 'design-kit/reports/linked');
      await symlink(external, linked, 'junction');
      await expect(assertEvidenceOutput(dir, path.join(linked, 'report.json'))).rejects.toThrow(
        /linked directory/,
      );
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
