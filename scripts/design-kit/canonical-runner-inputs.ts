import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';

import { browserLayoutChecksSchema } from './browser-layout-audit';
import { assertCanonicalChildDirectory, getProjectsRoot } from './project-root';

export function prepareRunnerBrowserLayoutChecks(
  input: Pick<PreparedRunnerInput, 'design' | 'payloadAliases'>,
) {
  const declared =
    input.design.browserLayoutChecks === undefined
      ? undefined
      : browserLayoutChecksSchema.parse(input.design.browserLayoutChecks);
  const aliases = (declared ?? []).map((check) => {
    const alias = input.payloadAliases.find((item) => item.original === check.dataCase);
    if (!alias)
      throw new Error(
        'Browser layout check does not identify a valid original data case: ' + check.dataCase,
      );
    return { id: check.id, original: check.dataCase, diagnostic: alias.diagnostic };
  });
  return {
    checks: declared?.map((check, index) => ({ ...check, dataCase: aliases[index]!.diagnostic })),
    aliases,
  };
}

const DIGEST = /^[a-f0-9]{64}$/;
const REQUIRED = [
  '--source-root',
  '--design',
  '--native-report',
  '--native-report-sha256',
  '--retained-runtime',
  '--playwright-module',
  '--executable',
];
export type RunnerArgs = {
  sourceRoot: string;
  designPath: string;
  nativeReportPath: string;
  nativeReportSha256: string;
  retainedRuntimePath: string;
  playwrightModule: string;
  executable: string;
  replayDesignInput: boolean;
  uiAdoptionReportPath?: string;
  uiAdoptionReportSha256?: string;
  dryCheck: boolean;
};
export type PreparedRunnerInput = RunnerArgs & {
  projectRoot: string;
  design: any;
  nativeReport: any;
  dataCases: any[];
  payloadAliases: Array<{ original: string; diagnostic: string }>;
  masterPath: string;
  masterSha256: string;
  zipPath: string;
  zipSha256: string;
  holdFrame: number;
  frames: { start: number; preHold: number; hold: number; midOut: number; end: number };
  outputParent: string;
  uiAdoptedProject?: {
    snapshotPath: string;
    snapshotSha256: string;
    adoptionReportPath: string;
    adoptionReportSha256: string;
  };
  currentDistPath: string;
  designInputPath: string;
};
const sha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
function uniqueOption(argv: string[], name: string, required = true): string | undefined {
  const indexes = argv
    .map((item, index) => (item === name ? index : -1))
    .filter((index) => index >= 0);
  if (indexes.length > 1) throw new Error(`Option ${name} may appear only once.`);
  const index = indexes[0];
  if (index === undefined) {
    if (required) throw new Error(`Required option ${name}.`);
    return undefined;
  }
  const value = argv[index + 1];
  if (!value || value.startsWith('--')) throw new Error(`Option ${name} requires a value.`);
  return value;
}
function absolute(value: string, label: string): string {
  if (!path.isAbsolute(value)) throw new Error(`${label} must be an absolute path.`);
  return path.resolve(value);
}
export function parseCanonicalRunnerArgs(argv: string[]): RunnerArgs {
  const known = new Set([
    ...REQUIRED,
    '--ui-adoption-report',
    '--ui-adoption-report-sha256',
    '--dry-check',
    '--replay-design-input',
  ]);
  for (let i = 0; i < argv.length; i++) {
    const name = argv[i]!;
    if (!known.has(name)) throw new Error(`Unknown runner option ${name}.`);
    if (name === '--dry-check' || name === '--replay-design-input') continue;
    if (!argv[i + 1] || argv[i + 1]!.startsWith('--')) throw new Error(`${name} requires a value.`);
    i++;
  }
  if (argv.filter((value) => value === '--dry-check').length > 1)
    throw new Error('Option --dry-check may appear only once.');
  if (argv.filter((value) => value === '--replay-design-input').length > 1)
    throw new Error('Option --replay-design-input may appear only once.');
  const nativeReportSha256 = uniqueOption(argv, '--native-report-sha256')!.toLowerCase();
  if (!DIGEST.test(nativeReportSha256)) throw new Error('Invalid native report SHA-256.');
  const uiReport = uniqueOption(argv, '--ui-adoption-report', false);
  const uiReportSha = uniqueOption(argv, '--ui-adoption-report-sha256', false)?.toLowerCase();
  if (Boolean(uiReport) !== Boolean(uiReportSha))
    throw new Error('UI adoption report path and SHA-256 must be supplied together.');
  if (uiReportSha && !DIGEST.test(uiReportSha))
    throw new Error('Invalid UI adoption report SHA-256.');
  return {
    sourceRoot: absolute(uniqueOption(argv, '--source-root')!, '--source-root'),
    designPath: absolute(uniqueOption(argv, '--design')!, '--design'),
    nativeReportPath: absolute(uniqueOption(argv, '--native-report')!, '--native-report'),
    nativeReportSha256,
    retainedRuntimePath: absolute(uniqueOption(argv, '--retained-runtime')!, '--retained-runtime'),
    playwrightModule: absolute(uniqueOption(argv, '--playwright-module')!, '--playwright-module'),
    executable: absolute(uniqueOption(argv, '--executable')!, '--executable'),
    replayDesignInput: argv.includes('--replay-design-input'),
    dryCheck: argv.includes('--dry-check'),
    ...(uiReport
      ? {
          uiAdoptionReportPath: absolute(uiReport, '--ui-adoption-report'),
          uiAdoptionReportSha256: uiReportSha,
        }
      : {}),
  };
}
async function confinedFile(root: string, candidate: string, label: string): Promise<string> {
  const realRoot = await fs.realpath(root);
  const realFile = await fs.realpath(candidate);
  const relative = path.relative(realRoot, realFile);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative))
    throw new Error(`${label} escaped its required directory.`);
  const stat = await fs.stat(realFile);
  if (!stat.isFile()) throw new Error(`${label} is not a file.`);
  return realFile;
}
async function verifyArtifact(
  reportPath: string,
  item: any,
  expectedKind: string,
): Promise<{ path: string; sha256: string }> {
  if (
    item?.kind !== expectedKind ||
    typeof item.path !== 'string' ||
    !DIGEST.test(String(item.sha256 ?? ''))
  )
    throw new Error(`Native report has a malformed ${expectedKind} artifact entry.`);
  if (
    path.isAbsolute(item.path) ||
    path.win32.isAbsolute(item.path) ||
    item.path.split(/[\\/]/).includes('..')
  )
    throw new Error(`Native ${expectedKind} artifact path must be a confined relative path.`);
  const artifactPath = await confinedFile(
    path.dirname(reportPath),
    path.resolve(path.dirname(reportPath), item.path),
    `Native ${expectedKind} artifact`,
  );
  const bytes = await fs.readFile(artifactPath);
  if (sha(bytes) !== item.sha256)
    throw new Error(`Native ${expectedKind} artifact SHA-256 mismatch.`);
  if (item.bytes !== undefined && item.bytes !== bytes.length)
    throw new Error(`Native ${expectedKind} artifact byte count mismatch.`);
  return { path: artifactPath, sha256: item.sha256 };
}
export async function prepareCanonicalRunnerInput(args: RunnerArgs): Promise<PreparedRunnerInput> {
  const sourceRoot = await fs.realpath(args.sourceRoot);
  const projectRoot = await getProjectsRoot(sourceRoot);
  const expectedFiles = [
    'scripts/design-kit/imported-render-roundtrip.ts',
    'packages/validation/src/index.ts',
    'packages/codegen/src/buildExportArtifacts.ts',
  ];
  for (const file of expectedFiles) await fs.access(path.join(sourceRoot, file));
  await Promise.all([fs.access(args.playwrightModule), fs.access(args.executable)]);
  const designRoot = await assertCanonicalChildDirectory(
    projectRoot,
    path.join(projectRoot, 'design-workspaces'),
    'Project design-workspaces',
  );
  if (!args.designPath.toLowerCase().endsWith('.json'))
    throw new Error('Design package must be JSON.');
  const requestedDesignPath = path.resolve(args.designPath);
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
  const nativeReportRoot = await assertCanonicalChildDirectory(
    reportsRoot,
    path.join(reportsRoot, 'native-design-probe'),
    'Native probe reports',
  );
  const nativeReportPath = await confinedFile(
    nativeReportRoot,
    args.nativeReportPath,
    'Native probe report',
  );
  const nativeBytes = await fs.readFile(nativeReportPath);
  if (sha(nativeBytes) !== args.nativeReportSha256)
    throw new Error('Native probe report SHA-256 mismatch.');
  const nativeReport = JSON.parse(nativeBytes.toString('utf8'));
  if (
    nativeReport.status !== 'PROBE_PARTIAL' ||
    nativeReport.gates?.certification !== 'project-certified' ||
    nativeReport.gates?.numeric !== 'pass' ||
    nativeReport.gates?.data !== 'pass'
  )
    throw new Error(
      'Native report must be a completed, certified probe with passing native numeric/data gates.',
    );
  if (
    args.replayDesignInput &&
    path.resolve(String(nativeReport.design?.path ?? '')) !== requestedDesignPath
  )
    throw new Error('Native report does not identify the exact explicit design path.');
  if (args.replayDesignInput) {
    const originalRelative = path.relative(designRoot, requestedDesignPath);
    const originalParts = originalRelative.split(path.sep);
    if (
      originalRelative.startsWith('..') ||
      path.isAbsolute(originalRelative) ||
      originalParts.length < 2 ||
      !/^[a-z0-9][a-z0-9-]*$/.test(originalParts[0]!)
    )
      throw new Error('Original design path must remain inside design-workspaces/<slug>.');
  }
  const reportTarget = nativeReport.design?.target;
  const designInputPath = args.replayDesignInput
    ? await (async () => {
        const archived = (nativeReport.artifacts ?? []).filter(
          (item: any) => item?.kind === 'design-input',
        );
        if (archived.length !== 1)
          throw new Error('Replay requires exactly one report-listed design-input artifact.');
        const retained = await verifyArtifact(nativeReportPath, archived[0], 'design-input');
        if (
          retained.sha256 !== nativeReport.design?.sha256 ||
          archived[0].bytes !== nativeReport.design?.bytes
        )
          throw new Error(
            'Retained design-input artifact does not match the original design hash/byte count.',
          );
        if (
          nativeReport.design?.inputArtifact?.path !== archived[0].path ||
          nativeReport.design?.inputArtifact?.sha256 !== archived[0].sha256 ||
          nativeReport.design?.inputArtifact?.bytes !== archived[0].bytes
        )
          throw new Error(
            'Native report design input metadata does not match its listed artifact.',
          );
        return retained.path;
      })()
    : await confinedFile(designRoot, requestedDesignPath, 'Design package');
  const designPath = args.replayDesignInput ? requestedDesignPath : designInputPath;
  if (
    !args.replayDesignInput &&
    (await fs.realpath(String(nativeReport.design?.path ?? ''))) !== designInputPath
  )
    throw new Error('Native report does not identify the exact explicit design path.');
  const designBytes = await fs.readFile(designInputPath);
  if (
    !DIGEST.test(String(nativeReport.design?.sha256 ?? '')) ||
    nativeReport.design.sha256 !== sha(designBytes)
  )
    throw new Error('Native report design hash does not match the explicit design package.');
  const design = JSON.parse(designBytes.toString('utf8'));
  const relativeDesign = path
    .relative(designRoot, args.replayDesignInput ? requestedDesignPath : designInputPath)
    .split(path.sep);
  if (relativeDesign.length < 2 || !/^[a-z0-9][a-z0-9-]*$/.test(relativeDesign[0]!))
    throw new Error('Design package must be inside design-workspaces/<slug>.');
  const workspacePath = path.join(designRoot, relativeDesign[0]!);
  const workspaceRealPath = await fs.realpath(workspacePath);
  const workspaceStat = await fs.stat(workspaceRealPath);
  const workspaceRelative = path.relative(designRoot, workspaceRealPath);
  if (
    !workspaceStat.isDirectory() ||
    !workspaceRelative ||
    workspaceRelative.startsWith('..') ||
    path.isAbsolute(workspaceRelative)
  )
    throw new Error('Design workspace must resolve to a directory inside design-workspaces.');
  const importedReportsPath = path.join(reportsRoot, 'imported-render-roundtrip');
  try {
    await fs.lstat(importedReportsPath);
  } catch (error: any) {
    if (error?.code !== 'ENOENT') throw error;
    await fs.mkdir(importedReportsPath);
  }
  const outputParent = await assertCanonicalChildDirectory(
    reportsRoot,
    importedReportsPath,
    'Imported render reports',
  );
  const designTarget = design?.target;
  const nativeSource = nativeReport.source;
  if (args.replayDesignInput) {
    const identities: Array<[string, any]> = [
      ['selected design target', designTarget],
      ['native report design target', reportTarget],
      ['native report source identity', nativeSource],
    ];
    for (const [label, identity] of identities) {
      if (!identity || typeof identity.studioVersion !== 'string' || !identity.studioVersion.trim())
        throw new Error(`Replay requires a non-empty studioVersion on ${label}.`);
      if (typeof identity.sourceDigest !== 'string' || !DIGEST.test(identity.sourceDigest))
        throw new Error(`Replay requires a valid SHA-256 sourceDigest on ${label}.`);
    }
    for (const key of ['studioVersion', 'sourceDigest']) {
      if (reportTarget[key] !== designTarget[key])
        throw new Error(
          `Native report design target ${key} does not match the selected design input.`,
        );
      if (nativeSource[key] !== designTarget[key])
        throw new Error(`Native report source ${key} does not match the selected design target.`);
    }
  }
  for (const key of ['studioVersion', 'sourceDigest']) {
    if (
      !args.replayDesignInput &&
      reportTarget?.[key] &&
      designTarget?.[key] &&
      reportTarget[key] !== designTarget[key]
    )
      throw new Error(
        `Native report design target ${key} does not match the selected design input.`,
      );
    if (
      !args.replayDesignInput &&
      nativeSource?.[key] &&
      designTarget?.[key] &&
      nativeSource[key] !== designTarget[key]
    )
      throw new Error(`Native report source ${key} does not match the selected design target.`);
  }
  const artifactEntries = nativeReport.artifacts ?? [];
  const masters = artifactEntries.filter((item: any) => item.kind === 'editable-master');
  const zips = artifactEntries.filter((item: any) => item.kind === 'Studio-exported-package');
  if (masters.length !== 1 || zips.length !== 1)
    throw new Error(
      'Native report must identify exactly one editable master and one Studio-exported ZIP.',
    );
  const master = await verifyArtifact(nativeReportPath, masters[0], 'editable-master');
  const zip = await verifyArtifact(nativeReportPath, zips[0], 'Studio-exported-package');
  const expectedRuntimeSha = String(nativeReport.runtimeBundle?.sha256 ?? '').toLowerCase();
  if (!DIGEST.test(expectedRuntimeSha))
    throw new Error('Native report lacks its expected runtime bundle SHA-256.');
  const retainedRuntimeRoot = await assertCanonicalChildDirectory(
    reportsRoot,
    path.join(reportsRoot, 'retained-runtime'),
    'Retained runtime reports',
  );
  const runtimePath = await confinedFile(
    retainedRuntimeRoot,
    args.retainedRuntimePath,
    'Retained runtime',
  );
  const currentDistPath = path.join(sourceRoot, 'packages/ograf-runtime/dist/graphic-runtime.js');
  if (runtimePath === (await fs.realpath(currentDistPath).catch(() => currentDistPath)))
    throw new Error(
      'Pass the retained report-pinned runtime file, not the mutable current dist bundle.',
    );
  if (
    path.basename(runtimePath) !== 'graphic-runtime.js' ||
    path.basename(path.dirname(runtimePath)) !== expectedRuntimeSha
  )
    throw new Error(
      'Retained runtime must be graphic-runtime.js in a directory named for the native report SHA-256.',
    );
  const runtimeBytes = await fs.readFile(runtimePath);
  if (sha(runtimeBytes) !== expectedRuntimeSha)
    throw new Error(
      'Retained runtime bytes do not match the native artifact report runtime SHA-256.',
    );
  const validCases = Array.isArray(design.dataCases)
    ? design.dataCases.filter((item: any) => item.expectedSchema === 'valid')
    : [];
  if (
    !validCases.length ||
    validCases.some(
      (item: any) =>
        !item.payload || typeof item.payload !== 'object' || Array.isArray(item.payload),
    )
  )
    throw new Error('Design must provide valid dataCases with complete root-object payloads.');
  const dataCases = validCases.map((item: any) => ({ ...item }));
  if (!dataCases.some((item: any) => item.name === 'default'))
    dataCases[0] = { ...dataCases[0], name: 'default' };
  const payloadAliases = validCases.map((item: any, index: number) => ({
    original: item.name,
    diagnostic: dataCases[index]!.name,
  }));
  const holdFrame = nativeReport.holdFrame;
  const lifecycleFrames = nativeReport.lifecycleFrames;
  if (
    !Number.isSafeInteger(holdFrame) ||
    holdFrame < 0 ||
    !Array.isArray(lifecycleFrames) ||
    !lifecycleFrames.length ||
    lifecycleFrames.some((frame: any) => !Number.isSafeInteger(frame) || frame < 0)
  )
    throw new Error('Native report lacks valid holdFrame/lifecycleFrames.');
  const end = lifecycleFrames.at(-1);
  if (end < holdFrame) throw new Error('Native final lifecycle frame precedes its HOLD frame.');
  const uiAdoptedProject = args.uiAdoptionReportPath
    ? await (async () => {
        const reportPath = await confinedFile(
          reportsRoot,
          args.uiAdoptionReportPath!,
          'UI adoption report',
        );
        const reportBytes = await fs.readFile(reportPath);
        if (sha(reportBytes) !== args.uiAdoptionReportSha256)
          throw new Error('UI adoption report SHA-256 mismatch.');
        const report = JSON.parse(reportBytes.toString('utf8'));
        const snapshot = report.uiAdoptedProjectSnapshot;
        if (
          !snapshot ||
          typeof snapshot.path !== 'string' ||
          !DIGEST.test(String(snapshot.sha256 ?? ''))
        )
          throw new Error(
            'UI adoption report does not identify its retained native project snapshot.',
          );
        const helperInputs = await import(
          pathToFileURL(path.join(sourceRoot, 'scripts/design-kit/ui-adopted-project-inputs.ts'))
            .href
        );
        await helperInputs.loadVerifiedUiAdoptedProject(
          {
            snapshotPath: snapshot.path,
            snapshotSha256: snapshot.sha256,
            adoptionReportPath: reportPath,
            adoptionReportSha256: args.uiAdoptionReportSha256!,
          },
          zip.path,
          zip.sha256,
          reportsRoot,
        );
        return {
          snapshotPath: snapshot.path,
          snapshotSha256: snapshot.sha256,
          adoptionReportPath: reportPath,
          adoptionReportSha256: args.uiAdoptionReportSha256!,
        };
      })()
    : undefined;
  return {
    ...args,
    sourceRoot,
    projectRoot,
    designPath,
    designInputPath,
    nativeReportPath,
    design,
    nativeReport,
    dataCases,
    payloadAliases,
    masterPath: master.path,
    masterSha256: master.sha256,
    zipPath: zip.path,
    zipSha256: zip.sha256,
    holdFrame,
    frames: {
      start: 0,
      preHold: Math.floor(holdFrame / 2),
      hold: holdFrame,
      midOut: Math.floor(holdFrame + ((end - holdFrame) * 2) / 3),
      end,
    },
    outputParent,
    ...(uiAdoptedProject ? { uiAdoptedProject } : {}),
    currentDistPath,
  };
}

/** Re-check every retained input after rendering so output evidence records an immutable source set. */
export async function assertCanonicalInputsUnchanged(input: PreparedRunnerInput): Promise<void> {
  const checks: Array<[string, string, string]> = [
    ['design package', input.designInputPath, input.nativeReport.design.sha256],
    ['native report', input.nativeReportPath, input.nativeReportSha256],
    ['editable master', input.masterPath, input.masterSha256],
    ['Studio-exported ZIP', input.zipPath, input.zipSha256],
    ['retained runtime', input.retainedRuntimePath, input.nativeReport.runtimeBundle.sha256],
  ];
  if (input.uiAdoptedProject) {
    checks.push([
      'UI adoption report',
      input.uiAdoptedProject.adoptionReportPath,
      input.uiAdoptedProject.adoptionReportSha256,
    ]);
    checks.push([
      'UI-adopted project snapshot',
      input.uiAdoptedProject.snapshotPath,
      input.uiAdoptedProject.snapshotSha256,
    ]);
  }
  for (const [label, file, expected] of checks) {
    const bytes = await fs.readFile(file);
    if (sha(bytes) !== expected)
      throw new Error(`Retained ${label} changed during the render probe.`);
  }
}
