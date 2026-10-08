import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { connection, call, repo, sourceIdentity } from './kit';
import { assertCanonicalChildDirectory, getProjectsRoot } from './project-root';
import { compileDescriptor, compileDataSchema } from '../../packages/codegen/src/index';
import { normalizeDescriptorResources } from './semantic-resource-normalizer';
import { migrateProject } from '../../packages/scene-model/src/index';
import {
  parseUiImportProbeArgs,
  verifyFileDigest,
  confinedArtifactPath,
  assertSavedPackageMembership,
  assertEvidenceOutput,
} from './ui-import-adoption-inputs';

const argv = process.argv.slice(2);
const sha = (bytes: Buffer | Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex');
const options = parseUiImportProbeArgs(argv);
const projectRoot = await getProjectsRoot(repo);
const packagePath = options.savedPackage.path;
const packageSha = options.savedPackage.sha256;
const outputPath = options.output;
if (
  (process.env.OGRAF_PROBE_LAUNCHER_OWNED ?? '') !== 'true' ||
  Number(process.env.OGRAF_PROBE_LAUNCHER_PID) !== process.ppid
)
  throw new Error('Run only through the owned probe launcher.');

const packageBytes = await verifyFileDigest(options.savedPackage);
const retainedReports = [];
for (const reportInput of options.retainedReports) {
  const reportFile = reportInput.path;
  const reportBytes = await verifyFileDigest(reportInput);
  const report = JSON.parse(reportBytes.toString('utf8'));
  if (!Array.isArray(report.artifacts))
    throw new Error(`Retained report has no artifacts list: ${reportFile}`);
  const checkedArtifacts = [];
  for (const artifact of report.artifacts) {
    if (typeof artifact.path !== 'string' || !/^[a-f0-9]{64}$/.test(String(artifact.sha256 ?? '')))
      throw new Error(`Malformed artifact entry in ${reportFile}`);
    const artifactPath = await confinedArtifactPath(reportFile, artifact.path);
    const bytes = await fs.readFile(artifactPath);
    if (sha(bytes) !== artifact.sha256)
      throw new Error(`Retained artifact SHA-256 mismatch: ${artifactPath}`);
    checkedArtifacts.push({ path: artifactPath, sha256: artifact.sha256, bytes: bytes.length });
  }
  retainedReports.push({
    path: reportFile,
    sha256: sha(reportBytes),
    artifacts: checkedArtifacts,
    status: report.status ?? null,
    source: report.source ?? null,
  });
}
assertSavedPackageMembership(
  await fs.realpath(packagePath),
  packageSha,
  retainedReports.flatMap((item) => item.artifacts),
);
const projectDesignKit = await assertCanonicalChildDirectory(
  projectRoot,
  path.join(projectRoot, 'design-kit'),
  'Project design-kit',
);
const reportsPath = path.join(projectDesignKit, 'reports');
try {
  await fs.lstat(reportsPath);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  await fs.mkdir(reportsPath);
}
await assertCanonicalChildDirectory(projectDesignKit, reportsPath, 'Project design-kit/reports');
await assertEvidenceOutput(projectRoot, outputPath);

const editorUrl = options.editor;
const mcpUrl = options.mcp;
const playwrightModule = options.playwrightModule;
const executablePath = options.executable;
const outputDir = path.dirname(outputPath);
await fs.mkdir(outputDir, { recursive: true });
const evidenceDir = `${outputPath}.evidence`;
try {
  await fs.access(outputPath);
  throw new Error(`Output report already exists: ${outputPath}`);
} catch (error) {
  if (error instanceof Error && error.message.startsWith('Output report already exists:'))
    throw error;
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
}
if ([packagePath, ...options.retainedReports.map((item) => item.path)].includes(outputPath))
  throw new Error('Output report cannot replace an input artifact.');
await fs.mkdir(evidenceDir, { recursive: false });
const report: any = {
  startedAt: new Date().toISOString(),
  status: 'RUNNING',
  projectRoot,
  scope:
    'Owned-headless UI Import OGraf adoption evidence. MCP snapshots prove native editor model state; screenshots retain visible application state. This does not certify target playout, external rendering, or visual quality.',
  input: {
    savedPackage: packagePath,
    savedPackageSha256: packageSha,
    bytes: packageBytes.length,
    retainedReports,
  },
  gates: {
    inputProvenance: 'PASS',
    uiImport: 'pending',
    replacement: 'pending',
    pureParity: 'pending',
    editorNormalizationParity: 'pending',
    validation: 'pending',
    visual: 'human-review-required',
    runtime: 'not-tested',
    certification: 'not-requested',
  },
  screenshots: [],
  warnings: [],
};
let browser: any, context: any, page: any, conn: any;
const acceptedDialogs: string[] = [];
try {
  const health = await fetch(new URL('/health', mcpUrl), { signal: AbortSignal.timeout(5000) });
  if (!health.ok) throw new Error(`MCP health returned HTTP ${health.status}.`);
  const healthJson = (await health.json()) as { workspaceRoot?: string };
  if (!healthJson.workspaceRoot || (await fs.realpath(healthJson.workspaceRoot)) !== projectRoot)
    throw new Error(`MCP workspace identity mismatch (${healthJson.workspaceRoot ?? 'missing'}).`);
  report.health = healthJson;
  report.currentSource = await sourceIdentity();
  report.probeSha256 = sha(await fs.readFile(new URL(import.meta.url)));
  const require = createRequire(import.meta.url);
  const playwright = require(playwrightModule);
  conn = await connection(new URL('/mcp', mcpUrl).href);
  browser = await playwright.chromium.launch({ headless: true, executablePath });
  context = await browser.newContext({
    acceptDownloads: false,
    viewport: { width: 1600, height: 1000 },
  });
  page = await context.newPage();
  report.browserEvents = [];
  const diagnostic = (type: string, message: string) => {
    if (report.browserEvents.length < 80)
      report.browserEvents.push({
        type,
        message: message.slice(0, 4000),
        at: new Date().toISOString(),
      });
  };
  page.on('pageerror', (error: Error) => diagnostic('pageerror', error.stack ?? error.message));
  page.on('console', (message: any) => {
    if (message.type() === 'error' || message.type() === 'warning')
      diagnostic(message.type(), message.text());
  });
  page.on('crash', () => diagnostic('crash', 'Owned editor page crashed'));

  page.on('dialog', async (dialog: any) => {
    const expected =
      'Import an OGraf package as an editable project? Unsaved changes in the current project will be lost after a package is selected.';
    if (
      dialog.type() !== 'confirm' ||
      dialog.message() !== expected ||
      acceptedDialogs.length >= 2
    ) {
      await dialog.dismiss();
      throw new Error(`Unexpected browser dialog: ${dialog.type()} ${dialog.message()}`);
    }
    acceptedDialogs.push(dialog.message());
    await dialog.accept();
  });
  await page.goto(editorUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
  await page
    .getByRole('button', { name: 'Import OGraf', exact: true })
    .waitFor({ state: 'visible', timeout: 30000 });
  const snapshot = async () => call(conn.client, 'get_project', { sessionId: 'editor' });
  const summarize = (result: any) => {
    const project = result.project;
    const compositions = project?.compositions ?? [];
    const layers = compositions.flatMap((c: any) => c.layers ?? []);
    const fields = compositions.flatMap((c: any) => c.dataFields ?? []);
    const fonts = compositions
      .flatMap((c: any) => c.assets ?? [])
      .filter((a: any) => a.kind === 'font');
    const semantics = compositions.map((c: any) => {
      return {
        descriptor: normalizeDescriptorResources(compileDescriptor(c), c.assets ?? [], sha),
        dataSchema: normalizeDescriptorResources(compileDataSchema(c), c.assets ?? [], sha),
        assets: (c.assets ?? []).map((a: any) => ({
          kind: a.kind,
          name: a.name,
          mimeType: a.mimeType,
          originalFileName: a.originalFileName,
          packagePath: a.packagePath,
          fontFamily: a.fontFamily,
          fontWeight: a.fontWeight,
          fontStyle: a.fontStyle,
          licenseName: a.licenseName,
          licenseSha256: a.licenseText ? sha(a.licenseText) : null,
          contentSha256: a.dataUri ? sha(a.dataUri) : null,
        })),
      };
    });
    return {
      revision: result.revision ?? null,
      project: {
        id: project?.id ?? null,
        name: project?.name ?? null,
        documentVersion: project?.documentVersion ?? null,
      },
      compositions: compositions.map((c: any) => ({ id: c.id, name: c.name })),
      counts: {
        compositions: compositions.length,
        layers: layers.length,
        fields: fields.length,
        fonts: fonts.length,
      },
      // Import regenerates composition/field/asset IDs by design. Compile native references
      // through production codegen, preserving stable layer IDs and full descriptor semantics.
      semanticSha256: sha(JSON.stringify(semantics)),
      semantics,
      layers: layers.map((l: any) => ({
        id: l.id,
        name: l.name,
        kind: l.element?.type,
        text: l.element?.type === 'text' ? l.element.content : undefined,
        fontFamily: l.element?.type === 'text' ? l.element.fontFamily : undefined,
      })),
      fields: fields.map((f: any) => ({
        id: f.id,
        key: f.key,
        type: f.type,
        defaultValue: f.defaultValue,
      })),
      fonts: fonts.map((f: any) => ({
        id: f.id,
        name: f.name,
        fontFamily: f.fontFamily,
        fontWeight: f.fontWeight,
        fontStyle: f.fontStyle,
        bytes: f.dataUri?.length ?? null,
        contentSha256: f.dataUri ? sha(f.dataUri) : null,
      })),
    };
  };
  const before = summarize(await snapshot());
  report.before = before;
  const capture = async (name: string) => {
    const file = path.join(evidenceDir, name);
    await page.screenshot({ path: file, fullPage: true });
    const bytes = await fs.readFile(file);
    report.screenshots.push({ path: file, sha256: sha(bytes), bytes: bytes.length });
  };
  await capture('before.png');
  const importOnce = async (name: string) => {
    const chooserPromise = page.waitForEvent('filechooser', { timeout: 15000 });
    await page.getByRole('button', { name: 'Import OGraf', exact: true }).click();
    const chooser = await chooserPromise;
    await chooser.setFiles({
      name: path.basename(packagePath),
      mimeType: 'application/zip',
      buffer: packageBytes,
    });
    const selectedFile = await chooser.element().evaluate(async (input: any) => {
      const file = input.files?.[0];
      if (!file || input.files.length !== 1) throw new Error('Expected exactly one selected ZIP.');
      const digest = new Uint8Array(
        await crypto.subtle.digest('SHA-256', await file.arrayBuffer()),
      );
      return {
        name: file.name,
        bytes: file.size,
        mimeType: file.type,
        sha256: Array.from(digest)
          .map((byte) => byte.toString(16).padStart(2, '0'))
          .join(''),
      };
    });
    if (
      selectedFile.name !== path.basename(packagePath) ||
      selectedFile.bytes !== packageBytes.length ||
      selectedFile.sha256 !== packageSha
    )
      throw new Error('Browser-selected ZIP bytes differ from the retained Studio package.');
    report.browserSelectedFiles ??= [];
    report.browserSelectedFiles.push({
      ...selectedFile,
      selection:
        'actual browser file chooser with exact retained ZIP bytes supplied in memory; avoids Windows long-path file-handle limits',
    });
    await page
      .getByRole('button', { name: 'Continue editing', exact: true })
      .waitFor({ timeout: 30000 });
    await page.waitForTimeout(500);
    report.importFontObservations ??= [];
    report.importFontObservations.push({
      phase: name,
      faces: await page.evaluate(async () => {
        await document.fonts.ready;
        return [...document.fonts].map((font) => ({
          family: font.family,
          weight: font.weight,
          style: font.style,
          status: font.status,
        }));
      }),
    });
    const state = summarize(await snapshot());
    await capture(name);
    const warningItems = await page.locator('.ograf-import-report li').allTextContents();
    report.warnings.push(...warningItems.map((text: string) => text.trim()).filter(Boolean));
    await page.getByRole('button', { name: 'Continue editing', exact: true }).click();
    return state;
  };
  const first = await importOnce('after-first-import.png');
  report.afterFirstImport = first;
  const second = await importOnce('after-repeat-import.png');
  report.afterRepeatImport = second;
  const adoptedNativeProject = await snapshot();
  const snapshotBytes = Buffer.from(`${JSON.stringify(adoptedNativeProject, null, 2)}\n`, 'utf8');
  const snapshotPath = path.join(evidenceDir, 'ui-adopted-native-project.json');
  await fs.writeFile(snapshotPath, snapshotBytes, { flag: 'wx' });
  report.uiAdoptedProjectSnapshot = {
    path: snapshotPath,
    sha256: sha(snapshotBytes),
    bytes: snapshotBytes.length,
    source:
      'exact MCP get_project result captured after the second actual UI Import OGraf; project state was not reconstructed or normalized by this probe',
    projectId: adoptedNativeProject.project?.id ?? null,
    revision: adoptedNativeProject.revision ?? null,
    semanticSha256: second.semanticSha256,
  };
  report.dialogsAccepted = acceptedDialogs.length;
  if (acceptedDialogs.length !== 2)
    throw new Error(`Expected two known import confirmations, observed ${acceptedDialogs.length}.`);
  const stable =
    JSON.stringify(first.counts) === JSON.stringify(second.counts) &&
    first.project.id === second.project.id &&
    first.project.name === second.project.name &&
    first.semanticSha256 === second.semanticSha256;
  report.replacementIdentityScope =
    'Composition, field and asset IDs regenerate in the actual importer. Their raw identities are recorded; replacement compares production-resolved descriptors, complete data schemas and content-addressed asset metadata, plus validation of the resulting references.';
  report.gates.replacement =
    stable && second.counts.layers === first.counts.layers ? 'PASS' : 'FAIL';
  if (!stable)
    throw new Error(
      'Repeated UI import changed project contents; replacement behavior was not established.',
    );

  // The pure parser result is a comparison reference only; the UI path above remains the adoption evidence.
  const pure = await import('../../apps/editor/src/state/importOgraf.ts');
  const pureResult = await pure.importOgrafData(path.basename(packagePath), packageBytes);
  const pureProject = pureResult.project;
  const pureSummary = summarize({ project: pureProject });
  const pureCompositions = pureProject.compositions ?? [];
  const pureLayers = pureCompositions.flatMap((c: any) => c.layers ?? []);
  const pureFields = pureCompositions.flatMap((c: any) => c.dataFields ?? []);
  const pureFonts = pureCompositions
    .flatMap((c: any) => c.assets ?? [])
    .filter((a: any) => a.kind === 'font');
  report.pureImport = {
    mode: pureResult.mode,
    manifestFileName: pureResult.manifestFileName,
    warnings: pureResult.warnings,
    counts: {
      compositions: pureCompositions.length,
      layers: pureLayers.length,
      fields: pureFields.length,
      fonts: pureFonts.length,
    },
    layerKinds: pureLayers.map((l: any) => l.element.type),
    fieldKeys: pureFields.map((f: any) => f.key),
    fontFamilies: pureFonts.map((f: any) => f.fontFamily),
    semanticSha256: pureSummary.semanticSha256,
    semantics: pureSummary.semantics,
  };
  const uiKinds = first.layers.map((layer: any) => layer.kind);
  const uiFieldKeys = first.fields.map((field: any) => field.key);
  const uiFontFamilies = first.fonts.map((font: any) => font.fontFamily);
  report.gates.pureParity =
    first.semanticSha256 === pureSummary.semanticSha256 &&
    JSON.stringify(first.counts) === JSON.stringify(report.pureImport.counts) &&
    JSON.stringify(uiKinds) === JSON.stringify(report.pureImport.layerKinds) &&
    JSON.stringify(uiFieldKeys) === JSON.stringify(report.pureImport.fieldKeys) &&
    JSON.stringify(uiFontFamilies) === JSON.stringify(report.pureImport.fontFamilies)
      ? 'PASS'
      : 'FAIL';
  // loadProject always invokes migrateProject; record its actual conversion separately
  // rather than silently broadening equality or dropping a descriptor property.
  const normalized = summarize({ project: migrateProject(structuredClone(pureProject)) });
  report.expectedEditorNormalization = {
    semanticSha256: normalized.semanticSha256,
    semantics: normalized.semantics,
    scope:
      'Actual projectStore.loadProject migration, distinct from pure import output. No numeric tolerance or projection hides differences.',
  };
  report.gates.editorNormalizationParity =
    first.semanticSha256 === normalized.semanticSha256 ? 'PASS' : 'FAIL';
  if (report.gates.editorNormalizationParity !== 'PASS')
    throw new Error(
      'UI project differs from actual editor loadProject migration of the pure import result.',
    );
  const validation = await call(conn.client, 'validate_project', {
    sessionId: 'editor',
    detail: 'summary',
  }).catch((error: any) => ({ unavailable: String(error) }));
  report.validation = validation;
  report.gates.validation = validation.unavailable
    ? 'UNAVAILABLE'
    : validation.validation?.valid === true
      ? 'PASS'
      : 'FAIL';
  if (report.gates.validation === 'FAIL')
    throw new Error('Imported editor project has validation errors.');
  if (report.gates.validation === 'UNAVAILABLE')
    throw new Error('Editor project validation tool was unavailable.');
  report.gates.uiImport = 'PASS';
  await verifyFileDigest(options.savedPackage);
  for (const input of options.retainedReports) await verifyFileDigest(input);
  report.inputsUnchangedAfter = true;
  report.status =
    report.gates.pureParity === 'PASS'
      ? 'PASS_WITH_HUMAN_REVIEW'
      : 'UI_ADOPTED_WITH_CONVERSION_REVIEW_REQUIRED';
} catch (error) {
  report.status = 'PROBE_FAIL';
  if (page) {
    try {
      report.failureVisibleText = (await page.locator('body').innerText()).slice(0, 8000);
      const failurePath = path.join(evidenceDir, 'failure.png');
      await page.screenshot({ path: failurePath, fullPage: true });
      const failureBytes = await fs.readFile(failurePath);
      report.screenshots.push({
        path: failurePath,
        sha256: sha(failureBytes),
        bytes: failureBytes.length,
      });
    } catch (captureError) {
      report.failureCaptureError = String(captureError);
    }
  }
  report.error = error instanceof Error ? error.stack : String(error);
  process.exitCode = 1;
} finally {
  const cleanupErrors: string[] = [];
  try {
    await page?.close();
  } catch (e) {
    cleanupErrors.push(`Page: ${String(e)}`);
  }
  try {
    await context?.close();
  } catch (e) {
    cleanupErrors.push(`Context: ${String(e)}`);
  }
  try {
    await browser?.close();
  } catch (e) {
    cleanupErrors.push(`Browser: ${String(e)}`);
  }
  try {
    await conn?.close();
  } catch (e) {
    cleanupErrors.push(`MCP: ${String(e)}`);
  }
  report.cleanup = cleanupErrors.length ? cleanupErrors : 'OWNED_BROWSER_AND_MCP_CLOSED';
  if (cleanupErrors.length) {
    report.status = 'CLEANUP_FAIL';
    report.cleanupErrors = cleanupErrors;
    process.exitCode = 1;
  }
  report.dialogsAccepted = acceptedDialogs.length;
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(outputPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
  console.log(
    JSON.stringify({
      status: report.status,
      report: outputPath,
      evidence: evidenceDir,
      cleanup: report.cleanup,
    }),
  );
}
