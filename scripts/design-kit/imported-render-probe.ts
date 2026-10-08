import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  prepareRunnerBrowserLayoutChecks,
  assertCanonicalInputsUnchanged,
  parseCanonicalRunnerArgs,
  prepareCanonicalRunnerInput,
} from './canonical-runner-inputs';

const args = parseCanonicalRunnerArgs(process.argv.slice(2));
const prepared = await prepareCanonicalRunnerInput(args);
const { checks: browserLayoutChecks, aliases: layoutCaseAliases } =
  prepareRunnerBrowserLayoutChecks(prepared);
if (args.dryCheck) {
  console.log(
    JSON.stringify({
      status: 'INPUTS_VERIFIED_NO_BROWSER_LAUNCHED',
      projectRoot: prepared.projectRoot,
      designPath: prepared.designPath,
      actualDesignInputPath: prepared.designInputPath,
      replayDesignInput: prepared.replayDesignInput,
      browserLayoutCheckAliases: layoutCaseAliases,
      nativeReportPath: prepared.nativeReportPath,
      nativeReportSha256: prepared.nativeReportSha256,
      editableMasterPath: prepared.masterPath,
      editableMasterSha256: prepared.masterSha256,
      exportedZipPath: prepared.zipPath,
      exportedZipSha256: prepared.zipSha256,
      retainedRuntimePath: prepared.retainedRuntimePath,
      retainedRuntimeSha256: prepared.nativeReport.runtimeBundle.sha256,
      uiAdoptionReportPath: prepared.uiAdoptedProject?.adoptionReportPath ?? null,
      uiAdoptionReportSha256: prepared.uiAdoptedProject?.adoptionReportSha256 ?? null,
      uiAdoptedProjectSnapshotPath: prepared.uiAdoptedProject?.snapshotPath ?? null,
      uiAdoptedProjectSnapshotSha256: prepared.uiAdoptedProject?.snapshotSha256 ?? null,
      frames: prepared.frames,
      dataCases: prepared.dataCases.map((item: any) => item.name),
    }),
  );
  process.exit(0);
}
await fs.mkdir(prepared.outputParent, { recursive: true });
const outputDirectory = path.join(
  prepared.outputParent,
  `imported-render-${new Date().toISOString().replace(/[:.]/g, '-')}-${randomUUID()}`,
);
await fs.mkdir(outputDirectory, { recursive: false });
const helperModule = await import(
  pathToFileURL(path.join(prepared.sourceRoot, 'scripts/design-kit/imported-render-roundtrip.ts'))
    .href
);
const kitModule = await import(
  pathToFileURL(path.join(prepared.sourceRoot, 'scripts/design-kit/kit.ts')).href
);
const currentSource = await kitModule.sourceIdentity();
const playwrightNamespace = await import(pathToFileURL(prepared.playwrightModule).href);
const playwright = playwrightNamespace.chromium ? playwrightNamespace : playwrightNamespace.default;
if (typeof playwright?.chromium?.launch !== 'function')
  throw new Error('The supplied Playwright module does not expose chromium.launch().');
const browser = await playwright.chromium.launch({
  headless: true,
  executablePath: prepared.executable,
});
let context: any;
try {
  context = await browser.newContext({
    viewport: { width: 1920, height: 1080 },
    deviceScaleFactor: 1,
  });
  const report = await helperModule.runImportedRenderRoundTrip({
    context,
    sourceRoot: prepared.sourceRoot,
    projectRoot: prepared.projectRoot,
    exportedZipPath: prepared.zipPath,
    editableMasterPath: prepared.masterPath,
    runtimeBundlePath: prepared.retainedRuntimePath,
    expectedRuntimeBundleSha256: prepared.nativeReport.runtimeBundle.sha256,
    outputDirectory,
    dataCases: prepared.dataCases,
    sourceDesignSha256: prepared.nativeReport.design.sha256,
    ...(browserLayoutChecks ? { browserLayoutChecks } : {}),
    frames: prepared.frames,
    ...(prepared.uiAdoptedProject ? { uiAdoptedProject: prepared.uiAdoptedProject } : {}),
  });
  await assertCanonicalInputsUnchanged(prepared);
  const provenance = {
    status: 'RUNNER_COMPLETED',
    projectRoot: prepared.projectRoot,
    source: currentSource,
    inputDesign: {
      path: prepared.designPath,
      actualInputPath: prepared.designInputPath,
      replay: prepared.replayDesignInput,
      sha256: prepared.nativeReport.design.sha256,
      name: prepared.design.brief?.name ?? null,
    },
    nativeProbeReport: {
      path: prepared.nativeReportPath,
      sha256: prepared.nativeReportSha256,
      source: prepared.nativeReport.source ?? null,
    },
    studioArtifacts: {
      editableMaster: { path: prepared.masterPath, sha256: prepared.masterSha256 },
      exportedZip: { path: prepared.zipPath, sha256: prepared.zipSha256 },
      retainedRuntime: {
        path: prepared.retainedRuntimePath,
        sha256: prepared.nativeReport.runtimeBundle.sha256,
        reportExpectedSha256: prepared.nativeReport.runtimeBundle.sha256,
      },
    },
    uiAdoptionReport: prepared.uiAdoptedProject
      ? {
          path: prepared.uiAdoptedProject.adoptionReportPath,
          sha256: prepared.uiAdoptedProject.adoptionReportSha256,
          snapshotPath: prepared.uiAdoptedProject.snapshotPath,
          snapshotSha256: prepared.uiAdoptedProject.snapshotSha256,
          renderSource: 'actual UI-adopted native project snapshot',
        }
      : { status: 'not-supplied', renderSource: 'pure importOgrafData output' },
    dataCaseAliases: prepared.payloadAliases,
    browserLayoutCheckAliases: layoutCaseAliases,
    canonicalHelper: {
      path: report.provenance.diagnosticHelperPath,
      sha256: report.provenance.diagnosticHelperSha256,
    },
    output: { reportPath: report.reportPath, reportStatus: report.status, outputDirectory },
    acceptanceScope:
      'This runner proves only the retained package/runtime inputs, canonical helper execution, and whatever descriptor/resource/raster/alpha gates its report records. It does not certify a new Studio export or perform visual approval.',
  };
  const provenancePath = path.join(outputDirectory, 'run-provenance.json');
  await fs.writeFile(provenancePath, `${JSON.stringify(provenance, null, 2)}\n`, { flag: 'wx' });
  const summary = {
    status: report.status,
    reportPath: report.reportPath,
    provenancePath,
    helperSha256: report.provenance.diagnosticHelperSha256,
    runtimeSha256: prepared.nativeReport.runtimeBundle.sha256,
    uiAdoptedProject: Boolean(prepared.uiAdoptedProject),
    browserLayoutGate: report.gates.browserLayout,
    descriptorEqual: report.descriptor.studioPackageEqualsRebuiltModule,
    pairs: report.comparisons.length,
    exactPairs: report.comparisons.filter(
      (item: any) => item.pixelComparison.exactDecodedRgbaEquality,
    ).length,
    resourcesPreserved: report.resourceComparison.exactMimeAndByteHashMultisetPreserved,
    masterUnchanged: report.masterUnchangedAfter,
  };
  console.log(JSON.stringify(summary));
} finally {
  await context?.close();
  await browser.close();
}
