import { realpathSync } from 'node:fs';
import { attachBrowserLayoutAudit } from './imported-render-roundtrip';
import { describe, expect, it } from 'vitest';
import { mkdtemp, mkdir, rm, writeFile, readFile, symlink } from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { createHash } from 'node:crypto';
import {
  prepareRunnerBrowserLayoutChecks,
  assertCanonicalInputsUnchanged,
  parseCanonicalRunnerArgs,
  prepareCanonicalRunnerInput,
} from './canonical-runner-inputs';
import { retainDesignInput } from './design-input-archive';
const sha = (value: string) => createHash('sha256').update(value).digest('hex');

async function fixture(externalProjects = false) {
  const root = await mkdtemp(
    path.join(realpathSync.native(os.tmpdir()), 'ograf-canonical-runner-test-'),
  );
  const sourceRoot = path.join(root, 'dev');
  const projectRoot = externalProjects ? path.join(root, 'projects') : sourceRoot;
  const workspace = path.join(projectRoot, 'design-workspaces', 'lower-third');
  const nativeDir = path.join(
    projectRoot,
    'design-kit',
    'reports',
    'native-design-probe',
    'retained-run',
  );
  const runtimeText = 'report-pinned old runtime bytes';
  const runtimeSha = sha(runtimeText);
  const runtimePath = path.join(
    projectRoot,
    'design-kit',
    'reports',
    'retained-runtime',
    runtimeSha,
    'graphic-runtime.js',
  );
  const designPath = path.join(workspace, 'design.json');
  const reportPath = path.join(nativeDir, 'report.json');
  const zipPath = path.join(nativeDir, 'actual-export.zip');
  const masterPath = path.join(nativeDir, 'actual-master.ogs');
  const playwrightModule = path.join(root, 'playwright.mjs');
  const executable = path.join(root, 'chrome.exe');
  for (const folder of [
    workspace,
    nativeDir,
    path.dirname(runtimePath),
    path.join(sourceRoot, 'packages/validation/src'),
    path.join(sourceRoot, 'packages/codegen/src'),
    path.join(sourceRoot, 'scripts/design-kit'),
  ])
    await mkdir(folder, { recursive: true });
  for (const file of [
    'scripts/design-kit/imported-render-roundtrip.ts',
    'packages/validation/src/index.ts',
    'packages/codegen/src/buildExportArtifacts.ts',
  ])
    await writeFile(path.join(sourceRoot, file), 'source marker');
  const target = { studioVersion: '0.22.0', sourceDigest: 'a'.repeat(64) };
  const designText = JSON.stringify({
    target,
    brief: { name: 'pilot' },
    dataCases: [{ name: 'default', expectedSchema: 'valid', payload: { title: 'A' } }],
  });
  const zipText = 'exact ZIP';
  const masterText = 'exact native master';
  await writeFile(designPath, designText);
  await writeFile(zipPath, zipText);
  await writeFile(masterPath, masterText);
  const retainedDesign = await retainDesignInput(nativeDir, designPath, Buffer.from(designText));
  await writeFile(runtimePath, runtimeText);
  await writeFile(playwrightModule, 'export const chromium = {};');
  await writeFile(executable, 'browser');
  const native = {
    status: 'PROBE_PARTIAL',
    gates: { certification: 'project-certified', numeric: 'pass', data: 'pass' },
    source: target,
    design: {
      path: designPath,
      sha256: sha(designText),
      bytes: Buffer.byteLength(designText),
      target,
      inputArtifact: {
        path: retainedDesign.path,
        sha256: retainedDesign.sha256,
        bytes: retainedDesign.bytes,
      },
    },
    runtimeBundle: {
      path: 'packages/ograf-runtime/dist/graphic-runtime.js',
      sha256: runtimeSha,
      bytes: runtimeText.length,
    },
    holdFrame: 28,
    lifecycleFrames: [0, 14, 28, 46],
    artifacts: [
      retainedDesign,
      {
        path: 'actual-master.ogs',
        sha256: sha(masterText),
        bytes: masterText.length,
        kind: 'editable-master',
      },
      {
        path: 'actual-export.zip',
        sha256: sha(zipText),
        bytes: zipText.length,
        kind: 'Studio-exported-package',
      },
    ],
  };
  const nativeText = JSON.stringify(native);
  await writeFile(reportPath, nativeText);
  const args = {
    sourceRoot,
    designPath,
    nativeReportPath: reportPath,
    nativeReportSha256: sha(nativeText),
    retainedRuntimePath: runtimePath,
    playwrightModule,
    executable,
    replayDesignInput: false,
    dryCheck: false,
  };
  return {
    root,
    sourceRoot,
    projectRoot,
    args,
    nativeText,
    runtimeSha,
    zipPath,
    runtimePath,
    designPath,
    designText,
    retainedDesignPath: path.join(nativeDir, retainedDesign.path),
    target,
  };
}
const argv = (value: Awaited<ReturnType<typeof fixture>>['args']) => [
  '--source-root',
  value.sourceRoot,
  '--design',
  value.designPath,
  '--native-report',
  value.nativeReportPath,
  '--native-report-sha256',
  value.nativeReportSha256,
  '--retained-runtime',
  value.retainedRuntimePath,
  '--playwright-module',
  value.playwrightModule,
  '--executable',
  value.executable,
];

describe('canonical imported render runner inputs', () => {
  it('requires a report-pinned retained runtime and parses explicit inputs', async () => {
    const value = await fixture();
    try {
      const parsed = parseCanonicalRunnerArgs(argv(value.args));
      expect(parsed.replayDesignInput).toBe(false);
      expect(parseCanonicalRunnerArgs([...argv(value.args), '--dry-check']).dryCheck).toBe(true);
      expect(
        parseCanonicalRunnerArgs([...argv(value.args), '--replay-design-input']).replayDesignInput,
      ).toBe(true);
      expect(() =>
        parseCanonicalRunnerArgs([
          ...argv(value.args),
          '--replay-design-input',
          '--replay-design-input',
        ]),
      ).toThrow(/may appear only once/);
      const ready = await prepareCanonicalRunnerInput(parsed);
      expect(ready.nativeReport.runtimeBundle.sha256).toBe(value.runtimeSha);
      expect(ready.zipSha256).toBe(sha('exact ZIP'));
      expect(ready.masterSha256).toBe(sha('exact native master'));
      expect(ready.frames).toEqual({ start: 0, preHold: 14, hold: 28, midOut: 40, end: 46 });
    } finally {
      await rm(value.root, { recursive: true, force: true });
    }
  });
  it('uses a separate project root for designs, native evidence, retained runtime and replay output', async () => {
    const value = await fixture(true);
    const prior = process.env.OGRAF_PROJECTS_ROOT;
    process.env.OGRAF_PROJECTS_ROOT = value.projectRoot;
    try {
      const prepared = await prepareCanonicalRunnerInput(
        parseCanonicalRunnerArgs(argv(value.args)),
      );
      expect(prepared.sourceRoot).toBe(value.sourceRoot);
      expect(prepared.projectRoot).toBe(value.projectRoot);
      expect(prepared.nativeReportPath).toBe(value.args.nativeReportPath);
      expect(prepared.retainedRuntimePath).toBe(value.runtimePath);
      expect(prepared.outputParent).toBe(
        path.join(value.projectRoot, 'design-kit/reports/imported-render-roundtrip'),
      );
    } finally {
      if (prior === undefined) delete process.env.OGRAF_PROJECTS_ROOT;
      else process.env.OGRAF_PROJECTS_ROOT = prior;
      await rm(value.root, { recursive: true, force: true });
    }
  });
  it('retains exact source bytes and replays only the unique report-listed design artifact after original changes', async () => {
    const value = await fixture();
    try {
      const expected = await readFile(value.designPath);
      await writeFile(value.designPath, '{ changed original }');
      const parsed = parseCanonicalRunnerArgs([...argv(value.args), '--replay-design-input']);
      const prepared = await prepareCanonicalRunnerInput(parsed);
      expect(prepared.designPath).toBe(value.designPath);
      expect(prepared.designInputPath).toBe(value.retainedDesignPath);
      expect(await readFile(prepared.designInputPath)).toEqual(expected);
      expect(prepared.design.target).toEqual(value.target);
      await expect(assertCanonicalInputsUnchanged(prepared)).resolves.toBeUndefined();
      await writeFile(value.retainedDesignPath, 'tampered retained input');
      await expect(prepareCanonicalRunnerInput(parsed)).rejects.toThrow(
        /design-input artifact SHA-256 mismatch/,
      );
    } finally {
      await rm(value.root, { recursive: true, force: true });
    }
  });
  it('rejects replay with duplicate/outside artifacts and mismatched native target identity', async () => {
    const value = await fixture();
    const saveReport = async (report: any) => {
      const text = JSON.stringify(report);
      await writeFile(value.args.nativeReportPath, text);
      value.args.nativeReportSha256 = sha(text);
    };
    const saveArchivedDesign = async (design: any, report: any) => {
      const text = JSON.stringify(design);
      const digest = sha(text);
      await writeFile(value.retainedDesignPath, text);
      const entry = report.artifacts.find((item: any) => item.kind === 'design-input');
      entry.sha256 = digest;
      entry.bytes = Buffer.byteLength(text);
      report.design.sha256 = digest;
      report.design.bytes = Buffer.byteLength(text);
      report.design.inputArtifact = {
        path: entry.path,
        sha256: digest,
        bytes: Buffer.byteLength(text),
      };
      await saveReport(report);
    };
    try {
      const original = JSON.parse(value.nativeText);
      await saveReport({ ...original, artifacts: [...original.artifacts, original.artifacts[0]] });
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/exactly one report-listed design-input/);
      await saveReport({
        ...original,
        artifacts: original.artifacts.map((item: any) =>
          item.kind === 'design-input' ? { ...item, path: '../../escape.json' } : item,
        ),
      });
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/confined relative path/);
      await saveReport({
        ...original,
        source: { ...original.source, sourceDigest: 'b'.repeat(64) },
      });
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/source sourceDigest does not match/);
      const missingSelectedTarget = JSON.parse(value.designText);
      delete missingSelectedTarget.target;
      await saveArchivedDesign(missingSelectedTarget, JSON.parse(value.nativeText));
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/non-empty studioVersion on selected design target/);
      await saveArchivedDesign(
        {
          ...JSON.parse(value.designText),
          target: { ...value.target, sourceDigest: 'not-a-digest' },
        },
        JSON.parse(value.nativeText),
      );
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/valid SHA-256 sourceDigest on selected design target/);
      await writeFile(value.retainedDesignPath, value.designText);
      const missingReportTarget = JSON.parse(JSON.stringify(original));
      delete missingReportTarget.design.target;
      await saveReport(missingReportTarget);
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/non-empty studioVersion on native report design target/);
      const invalidReportTarget = JSON.parse(JSON.stringify(original));
      invalidReportTarget.design.target.sourceDigest = 'bad';
      await saveReport(invalidReportTarget);
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/valid SHA-256 sourceDigest on native report design target/);
      const invalidNativeSource = JSON.parse(JSON.stringify(original));
      invalidNativeSource.source.studioVersion = '';
      await saveReport(invalidNativeSource);
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/non-empty studioVersion on native report source identity/);
      await saveReport({
        ...original,
        design: {
          ...original.design,
          target: {
            studioVersion: value.target.studioVersion,
            sourceDigest: value.target.sourceDigest,
          },
        },
        source: undefined,
      });
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/non-empty studioVersion on native report source identity/);
      await saveReport({
        ...original,
        design: {
          ...original.design,
          path: path.join(path.dirname(value.designPath), 'other.json'),
        },
      });
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, replayDesignInput: true }),
      ).rejects.toThrow(/exact explicit design path/);
    } finally {
      await rm(value.root, { recursive: true, force: true });
    }
  });
  it('rejects missing or unpaired report digest options', async () => {
    const value = await fixture();
    try {
      expect(() =>
        parseCanonicalRunnerArgs(
          argv(value.args).filter(
            (item) => item !== '--native-report-sha256' && item !== value.args.nativeReportSha256,
          ),
        ),
      ).toThrow(/Required option/);
      expect(() =>
        parseCanonicalRunnerArgs([
          ...argv(value.args),
          '--ui-adoption-report',
          value.args.nativeReportPath,
        ]),
      ).toThrow(/supplied together/);
      expect(() => parseCanonicalRunnerArgs([...argv(value.args), '--other', 'x'])).toThrow(
        /Unknown runner option/,
      );
      expect(() =>
        parseCanonicalRunnerArgs([...argv(value.args), '--dry-check', '--dry-check']),
      ).toThrow(/may appear only once/);
    } finally {
      await rm(value.root, { recursive: true, force: true });
    }
  });
  it('rejects imported report directory junctions outside the central report tree', async () => {
    const value = await fixture();
    try {
      const parsed = parseCanonicalRunnerArgs([...argv(value.args), '--replay-design-input']);
      const evidence = path.join(
        value.projectRoot,
        'design-kit',
        'reports',
        'imported-render-roundtrip',
      );
      const outside = path.join(value.root, 'outside-evidence');
      await mkdir(outside);
      await symlink(outside, evidence, 'junction');
      await expect(prepareCanonicalRunnerInput(parsed)).rejects.toThrow(
        /linked directory or escape/,
      );
      await rm(evidence, { recursive: true, force: true });
      await rm(path.dirname(value.designPath), { recursive: true, force: true });
      await expect(prepareCanonicalRunnerInput(parsed)).rejects.toThrow();
    } finally {
      await rm(value.root, { recursive: true, force: true });
    }
  });
  it('rejects mutated native report bytes and changed saved artifact bytes', async () => {
    const value = await fixture();
    try {
      const changed = JSON.parse(value.nativeText);
      changed.gates.certification = 'not-certified';
      await writeFile(value.args.nativeReportPath, JSON.stringify(changed));
      await expect(prepareCanonicalRunnerInput(value.args)).rejects.toThrow(
        /report SHA-256 mismatch/,
      );
      await writeFile(value.args.nativeReportPath, value.nativeText);
      const prepared = await prepareCanonicalRunnerInput(value.args);
      await writeFile(value.zipPath, 'changed ZIP');
      await expect(assertCanonicalInputsUnchanged(prepared)).rejects.toThrow(
        /Studio-exported ZIP changed/,
      );
    } finally {
      await rm(value.root, { recursive: true, force: true });
    }
  });
  it('rejects a runtime bundle not in the expected digest directory', async () => {
    const value = await fixture();
    try {
      const wrongPath = path.join(
        path.dirname(value.args.retainedRuntimePath),
        'wrong',
        'graphic-runtime.js',
      );
      await mkdir(path.dirname(wrongPath), { recursive: true });
      await writeFile(wrongPath, 'other');
      await expect(
        prepareCanonicalRunnerInput({ ...value.args, retainedRuntimePath: wrongPath }),
      ).rejects.toThrow(/escaped its required directory|SHA-256/);
      const prepared = await prepareCanonicalRunnerInput(value.args);
      await writeFile(value.runtimePath, 'mutated pinned runtime');
      await expect(assertCanonicalInputsUnchanged(prepared)).rejects.toThrow(
        /retained runtime changed/,
      );
    } finally {
      await rm(value.root, { recursive: true, force: true });
    }
  });
});

it('maps original first-case layout checks through canonical input aliases without inventing default samples', async () => {
  const value = await fixture();
  try {
    const design = JSON.parse(value.designText);
    design.dataCases[0].name = 'original-first-case';
    design.dataCases.push({
      name: 'second-case',
      expectedSchema: 'valid',
      payload: { title: 'B' },
    });
    design.browserLayoutChecks = [
      {
        id: 'gap',
        dataCase: 'original-first-case',
        phase: 'updated-HOLD-settled',
        side: 'imported',
        from: { layer: 'a', box: 'host', edge: 'right' },
        to: { layer: 'b', box: 'host', edge: 'left' },
        minimumGapPx: 0,
      },
    ];
    const text = JSON.stringify(design);
    await writeFile(value.designPath, text);
    const native = JSON.parse(value.nativeText);
    native.design.sha256 = sha(text);
    const reportText = JSON.stringify(native);
    await writeFile(value.args.nativeReportPath, reportText);
    const prepared = await prepareCanonicalRunnerInput({
      ...value.args,
      nativeReportSha256: sha(reportText),
    });
    const mapped = prepareRunnerBrowserLayoutChecks(prepared);
    expect(mapped.aliases).toEqual([
      { id: 'gap', original: 'original-first-case', diagnostic: 'default' },
    ]);
    expect(mapped.checks?.[0]?.dataCase).toBe('default');
    expect(prepared.dataCases.some((item: any) => item.name === mapped.checks?.[0]?.dataCase)).toBe(
      true,
    );
    const retained: any = {
      status: 'PAIRED_RASTER_EQUAL_SAMPLED_FRAMES',
      gates: {},
      comparisons: [{ scenario: 'second-case', phase: 'updated-HOLD-settled' }],
    };
    const result = attachBrowserLayoutAudit(retained, mapped.checks);
    expect(result?.status).toBe('NOT_MEASURABLE');
    expect(result?.results[0]?.reason).toMatch(/sample is missing/);
    expect(retained.status).toBe('PAIRED_RASTER_EQUAL_SAMPLED_FRAMES');
    expect(() => prepareRunnerBrowserLayoutChecks({ ...prepared, payloadAliases: [] })).toThrow(
      /valid original data case/,
    );
  } finally {
    await rm(value.root, { recursive: true, force: true });
  }
});
