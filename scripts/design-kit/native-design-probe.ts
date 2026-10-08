import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';
import { buildPackage, call, connection, inspectPackage, repo, sourceIdentity } from './kit';
import { parseDesignPackage } from './schema';
import {
  computeKeyframeFrames,
  getTotalFrames,
} from '../../packages/scene-model/src/keyframeTiming';
import { parseNativeProbeArgs } from './native-probe-args';
import { runRuntimeRoundTripProbe } from './runtime-roundtrip-probe';
import { aggregateRuntimeGates, outerRuntimeGate } from './runtime-gate-aggregation';
import { retainDesignInput } from './design-input-archive';
import { assertCanonicalChildDirectory, getProjectsRoot } from './project-root';

const argv = process.argv.slice(2);
const sha = (bytes: Buffer | string) => createHash('sha256').update(bytes).digest('hex');
function safeName(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'capture'
  );
}
function localUrl(raw: string, label: string): URL {
  const url = new URL(raw);
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new Error(`${label} must use a loopback host.`);
  if ((label === 'MCP' && url.port === '4318') || (label === 'Editor' && url.port === '5173'))
    throw new Error(`The user's ${label.toLowerCase()} port is excluded.`);
  return url;
}
function lifecycleFrames(composition: any, pack: any, requested?: number[]): number[] {
  const keyframeFrames = computeKeyframeFrames(composition);
  const framesById = new Map(keyframeFrames.map((item) => [item.keyframeId, item.frame] as const));
  const total = getTotalFrames(composition);
  const candidates = new Set<number>([0, total]);
  for (const item of keyframeFrames) {
    candidates.add(item.frame);
    if (item.frame > 0) candidates.add(item.frame - 1);
  }
  for (const transition of composition.transitions ?? []) {
    const start = framesById.get(transition.fromKeyframeId);
    if (start !== undefined && transition.durationFrames > 0)
      candidates.add(start + Math.floor(transition.durationFrames / 2));
  }
  for (const check of pack.checks ?? []) for (const frame of check.frames) candidates.add(frame);
  if (requested !== undefined) {
    candidates.clear();
    for (const frame of requested) candidates.add(frame);
  }
  const allFrames = [...candidates];
  const invalid = allFrames.find((frame) => !Number.isInteger(frame) || frame < 0 || frame > total);
  if (invalid !== undefined)
    throw new Error(`Lifecycle frame ${invalid} exceeds native duration ${total}.`);
  return allFrames.sort((a, b) => a - b);
}
async function collectBrowserReference(
  page: any,
  project: any,
  directory: string,
  report: any,
  evidence: { domHtml?: string; svgText?: string },
) {
  const dom = evidence.domHtml
    ? { html: evidence.domHtml, metrics: report.holdCaptureDomMetrics }
    : undefined;
  const svg = evidence.svgText;
  if (dom) report.captureDomMetrics = dom.metrics;
  if (svg) {
    const filename = 'hold-native-capture.svg';
    await fs.writeFile(path.join(directory, filename), svg, { flag: 'wx' });
    report.artifacts.push({
      path: filename,
      sha256: sha(svg),
      bytes: Buffer.byteLength(svg),
      scope: 'Serialized native capture SVG diagnostic.',
    });
  }
  if (!dom?.html) {
    report.domReference = {
      status: 'unavailable',
      reason: 'The editor build did not expose capture DOM evidence through the canvas hook.',
    };
    return;
  }
  const fonts = (project.compositions ?? [])
    .flatMap((composition: any) => composition.assets ?? [])
    .filter((asset: any) => asset.kind === 'font');
  const controlFontStart = await page.evaluate(() => (window as any).__nativeProbeFontLoads.length);
  await page.evaluate(
    async ({ html, fonts }: any) => {
      const faces: FontFace[] = [];
      for (const asset of fonts) {
        const face = new FontFace(asset.fontFamily, `url("${asset.dataUri}")`, {
          weight: asset.fontWeight,
          style: asset.fontStyle,
        });
        await face.load();
        document.fonts.add(face);
        faces.push(face);
      }
      const holder = document.createElement('div');
      holder.innerHTML = html;
      const root = holder.firstElementChild as HTMLElement;
      if (!root) throw new Error('Captured DOM evidence has no root element.');
      root.dataset.nativeProbeReference = 'true';
      root.style.zIndex = '2147483647';
      document.body.append(root);
      (window as any).__nativeProbeReference = { root, faces };
      await document.fonts.ready;
    },
    { html: dom.html, fonts },
  );
  const filename = 'hold-independent-dom-reference.png';
  try {
    await page
      .locator('[data-native-probe-reference]')
      .screenshot({ path: path.join(directory, filename) });
    const bytes = await fs.readFile(path.join(directory, filename));
    report.artifacts.push({
      path: filename,
      sha256: sha(bytes),
      bytes: bytes.length,
      scope:
        'Independent DOM screenshot using captured native styles and embedded font bytes; compare against the native raster.',
    });
    report.domReference = { status: 'captured-for-comparison', metrics: dom.metrics };
  } finally {
    report.domControlFontLoads = await page.evaluate(
      (start: number) => (window as any).__nativeProbeFontLoads.slice(start),
      controlFontStart,
    );
    await page.evaluate(() => {
      const state = (window as any).__nativeProbeReference;
      if (!state) return;
      state.root.remove();
      state.faces.forEach((face: FontFace) => document.fonts.delete(face));
      delete (window as any).__nativeProbeReference;
    });
  }
}
async function saveCapture(
  client: any,
  mcpUrl: URL,
  sessionId: string,
  frame: number,
  directory: string,
  label: string,
  page: any,
  dataOverrides?: Record<string, unknown>,
  retainMarkup = false,
) {
  const domCount = await page.evaluate(() => (window as any).__nativeProbeDom.length);
  const svgCount = await page.evaluate(() => (window as any).__nativeProbeSvg.length);
  const capture = await call(client, 'capture', {
    sessionId,
    target: 'composition',
    frame,
    matte: 'checker',
    maxDimension: 1920,
    ...(dataOverrides ? { dataOverrides } : {}),
  });
  const url = new URL(capture.url);
  if (url.origin !== mcpUrl.origin)
    throw new Error('MCP capture URL escaped the owned local server.');
  const response = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (!response.ok) throw new Error(`Capture fetch returned HTTP ${response.status}.`);
  const bytes = Buffer.from(await response.arrayBuffer());
  const filename = `${safeName(label)}-frame-${frame}.png`;
  await fs.writeFile(path.join(directory, filename), bytes, { flag: 'wx' });
  const domEvents = await page.evaluate(
    (start: number) => (window as any).__nativeProbeDom.slice(start),
    domCount,
  );
  const svgEvents = await page.evaluate(
    (start: number) => (window as any).__nativeProbeSvg.slice(start),
    svgCount,
  );
  const domEvidence = domEvents.at(-1);
  const svgEvidence = svgEvents.at(-1);
  return {
    path: filename,
    sha256: sha(bytes),
    bytes: bytes.length,
    frame,
    label,
    capture,
    domMetrics: domEvidence?.metrics ?? null,
    domLayerMetrics: domEvidence?.layerMetrics ?? null,
    svgObserved: Boolean(svgEvidence),
    ...(retainMarkup ? { domHtml: domEvidence?.html, svgText: svgEvidence } : {}),
  };
}

const initialArgs = parseNativeProbeArgs(argv);
const projectRoot = await getProjectsRoot(repo);
const designRoot = await assertCanonicalChildDirectory(
  projectRoot,
  path.join(projectRoot, 'design-workspaces'),
  'Project design-workspaces',
);
const designPath = await fs.realpath(initialArgs.design);
const designRelative = path.relative(designRoot, designPath);
if (designRelative.startsWith('..') || path.isAbsolute(designRelative))
  throw new Error('--design must resolve inside OGRAF_PROJECTS_ROOT/design-workspaces.');
const mcpUrl = localUrl(initialArgs.mcp, 'MCP');
const editorUrl = localUrl(initialArgs.editor, 'Editor');
const source = await sourceIdentity();
const designBytes = await fs.readFile(designPath);
const pack = parseDesignPackage(JSON.parse(designBytes.toString('utf8')));
if (
  pack.target.studioVersion !== source.studioVersion ||
  pack.target.sourceDigest !== source.sourceDigest
)
  throw new Error(
    'Design target differs from current Studio source identity; explicitly review and retarget the package.',
  );
const declaredTotal = pack.lifecycle.transitions.reduce(
  (sum, transition) => sum + transition.durationFrames,
  0,
);
const options = parseNativeProbeArgs(argv, declaredTotal);
if (options.certify && !/^[a-f0-9]{64}$/.test(process.env.OGRAF_PROBE_RUNTIME_BUILD_SHA256 ?? ''))
  throw new Error(
    '--certify requires the owned launcher fresh-build provenance; use probe-launcher.ts.',
  );
const badCheckFrame = pack.checks
  .flatMap((check) => check.frames)
  .find((frame) => frame > declaredTotal);
if (badCheckFrame !== undefined)
  throw new Error(
    `Design check frame ${badCheckFrame} exceeds declared native duration ${declaredTotal}.`,
  );
const playwrightModule = path.resolve(options.playwrightModule);
const executablePath = path.resolve(options.executable);
// Raw report directories are ignored by Git and therefore absent from a fresh clone.
const designKitPath = path.join(projectRoot, 'design-kit');
try {
  await fs.lstat(designKitPath);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  await fs.mkdir(designKitPath);
}
const designKitRoot = await assertCanonicalChildDirectory(
  projectRoot,
  designKitPath,
  'Project design-kit',
);
const reportsPath = path.join(designKitRoot, 'reports');
try {
  await fs.lstat(reportsPath);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  await fs.mkdir(reportsPath);
}
const reportsRoot = await assertCanonicalChildDirectory(
  designKitRoot,
  reportsPath,
  'Project design-kit/reports',
);
const outputParent = path.join(reportsRoot, 'native-design-probe');
try {
  await fs.lstat(outputParent);
} catch (error) {
  if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
  await fs.mkdir(outputParent);
}
await assertCanonicalChildDirectory(reportsRoot, outputParent, 'Native probe reports');
const outputDirectory = path.join(
  outputParent,
  `${new Date().toISOString().replace(/[:.]/g, '-')}-${safeName(pack.brief.name)}-${randomUUID()}`,
);
await fs.mkdir(outputDirectory, { recursive: false });
const report: any = {
  startedAt: new Date().toISOString(),
  projectRoot,
  source,
  design: {
    path: designPath,
    sha256: sha(designBytes),
    bytes: designBytes.length,
    name: pack.brief.name,
    target: pack.target,
  },
  endpoints: { mcp: mcpUrl.href, editor: editorUrl.href },
  scope:
    'Generic native package evidence. Numeric/data checks are source-model checks; browser captures and loaded-font events require independent review; runtime execution and acceptance are recorded separately in the runtime gates.',
  gates: {
    numeric: 'pending',
    data: 'pending',
    browser: 'pending',
    runtime: 'not-tested',
    visual: 'pending-human-review',
    certification: options.certify ? 'pending' : 'not-requested',
  },
  captures: [],
  measurements: [],
  artifacts: [],
  browserErrors: [],
  status: 'RUNNING',
};
let browser: any;
let context: any;
let conn: Awaited<ReturnType<typeof connection>> | undefined;
let sessionId: string | undefined;
try {
  const retainedDesign = await retainDesignInput(outputDirectory, designPath, designBytes);
  report.design.inputArtifact = {
    path: retainedDesign.path,
    sha256: retainedDesign.sha256,
    bytes: retainedDesign.bytes,
  };
  report.artifacts.push(retainedDesign);
  const healthResponse = await fetch(new URL('/health', mcpUrl), {
    signal: AbortSignal.timeout(5000),
  });
  if (!healthResponse.ok) throw new Error(`MCP health returned HTTP ${healthResponse.status}.`);
  const health = (await healthResponse.json()) as { workspaceRoot?: string };
  if (!health.workspaceRoot || (await fs.realpath(health.workspaceRoot)) !== projectRoot)
    throw new Error(`MCP workspace identity mismatch (${health.workspaceRoot ?? 'missing root'}).`);
  report.health = health;
  const playwright = createRequire(import.meta.url)(playwrightModule);
  conn = await connection(mcpUrl.href);
  report.server = conn.client.getServerVersion();
  browser = await playwright.chromium.launch({ headless: true, executablePath });
  report.browserVersion = browser.version();
  context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  // tsx preserves callback-local names with an esbuild helper; serialized browser callbacks
  // must provide that helper in their own owned execution context.
  await context.addInitScript({ content: 'globalThis.__name = (target) => target;' });
  await context.addInitScript(() => {
    (window as any).__nativeProbeFontLoads = [];
    (window as any).__nativeProbeDom = [];
    (window as any).__nativeProbeSvg = [];
    const canvasEncode = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      const layer = document.querySelector('[data-agent-capture-layer]');
      const root = layer?.parentElement?.parentElement;
      if (root && root.parentElement === document.body) {
        const bounds = (rect: DOMRect) => ({
          x: rect.x,
          y: rect.y,
          width: rect.width,
          height: rect.height,
          left: rect.left,
          top: rect.top,
          right: rect.right,
          bottom: rect.bottom,
        });
        const layers = [...root.querySelectorAll<HTMLElement>('[data-agent-capture-layer]')];
        const layerMetrics = layers.map((node) => {
          const style = getComputedStyle(node);
          return {
            layerId: node.dataset.agentCaptureLayerId ?? null,
            layerName: node.dataset.agentCaptureLayerName ?? null,
            boundsScope: 'browser-client-rect',
            bounds: bounds(node.getBoundingClientRect()),
            cssWidth: style.width,
            cssHeight: style.height,
            transform: style.transform,
            opacity: style.opacity,
            display: style.display,
            visibility: style.visibility,
            text: node.textContent,
          };
        });
        const metrics = layers
          .filter((node) => node.firstElementChild?.textContent)
          .map((node) => {
            const content = node.firstElementChild as HTMLElement;
            const style = getComputedStyle(content);
            const range = document.createRange();
            range.selectNodeContents(content);
            const rect = range.getBoundingClientRect();
            range.detach();
            return {
              layerId: node.dataset.agentCaptureLayerId ?? null,
              layerName: node.dataset.agentCaptureLayerName ?? null,
              text: content.textContent,
              fontFamily: style.fontFamily,
              fontWeight: style.fontWeight,
              fontSize: style.fontSize,
              lineHeight: style.lineHeight,
              scrollHeight: content.scrollHeight,
              clientHeight: node.clientHeight,
              rangeHeight: rect.height,
              rangeWidth: rect.width,
              rangeBounds: bounds(rect),
              layerBounds: bounds(node.getBoundingClientRect()),
              display: getComputedStyle(node).display,
            };
          });
        (window as any).__nativeProbeDom.push({ html: root.outerHTML, metrics, layerMetrics });
      }
      return canvasEncode.apply(this, args);
    };
    const imageSrc = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      ...imageSrc,
      set(value: string) {
        if (value.startsWith('data:image/svg+xml')) {
          try {
            (window as any).__nativeProbeSvg.push(
              decodeURIComponent(value.slice(value.indexOf(',') + 1)),
            );
          } catch {
            /* diagnostic evidence only */
          }
        }
        imageSrc.set!.call(this, value);
      },
    });
    const nativeLoad = FontFace.prototype.load;
    FontFace.prototype.load = function () {
      const item: any = {
        family: this.family,
        weight: this.weight,
        style: this.style,
        before: this.status,
      };
      (window as any).__nativeProbeFontLoads.push(item);
      return nativeLoad.call(this).then(
        (face) => {
          item.after = face.status;
          return face;
        },
        (error) => {
          item.after = 'error';
          item.message = String(error);
          throw error;
        },
      );
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (error: Error) => report.browserErrors.push(error.message));
  await page.goto(editorUrl.href, { waitUntil: 'networkidle', timeout: 45000 });
  report.pageTitle = await page.title();
  const readyBy = Date.now() + 20000;
  while (true) {
    const capabilities = await call(conn.client, 'get_capabilities', { sections: ['editor'] });
    report.editor = capabilities.editor;
    if (
      capabilities.editor?.connected &&
      capabilities.editor?.responsive &&
      capabilities.editor?.certificationReady
    )
      break;
    if (Date.now() >= readyBy)
      throw new Error(`Owned editor did not become ready: ${JSON.stringify(capabilities.editor)}.`);
    await new Promise((resolve) => setTimeout(resolve, 250));
  }

  sessionId = `native-probe-${randomUUID()}`;
  const built = await buildPackage(conn.client, pack, sessionId);
  report.session = { id: sessionId, revision: built.revision };
  const native = await inspectPackage(conn.client, pack, built);
  report.native = native;
  report.gates.numeric =
    native.validation?.valid === true &&
    native.checks?.every((item: any) => item.pass) &&
    native.declarationErrors?.length === 0
      ? 'pass'
      : 'fail';
  report.gates.data =
    native.defaults?.valid === true && native.dataCases?.every((item: any) => item.pass)
      ? 'pass'
      : 'fail';

  const composition =
    built.project.compositions.find((item: any) => item.id === built.project.mainCompositionId) ??
    built.project.compositions[0];
  if (!composition) throw new Error('Built project has no main composition.');
  const firstStep = composition.keyframes.find((item: any) => item.role === 'step');
  if (!firstStep) throw new Error('The native composition has no Step/HOLD keyframe.');
  const holdFrame = computeKeyframeFrames(composition).find(
    (item) => item.keyframeId === firstStep.id,
  )?.frame;
  if (holdFrame === undefined) throw new Error('Could not locate the first Step/HOLD frame.');
  report.holdFrame = holdFrame;
  for (const layer of composition.layers.filter((item: any) => item.element.type === 'text')) {
    report.measurements.push({
      layer: layer.name,
      frame: holdFrame,
      requestedText: layer.element.content,
      result: await call(conn.client, 'measure_text', {
        sessionId,
        layerId: layer.id,
        frame: holdFrame,
      }),
    });
    for (const test of pack.dataCases.filter((item: any) => item.expectedSchema === 'valid')) {
      for (const binding of layer.bindings ?? []) {
        if (binding.targetProperty !== 'content') continue;
        const field = composition.dataFields.find((item: any) => item.id === binding.fieldId);
        if (!field) continue;
        let value: any = test.payload[field.key];
        for (const segment of binding.sourcePath ?? []) value = value?.[segment];
        if (typeof value === 'string')
          report.measurements.push({
            layer: layer.name,
            frame: holdFrame,
            dataCase: test.name,
            field: field.key,
            requestedText: value,
            result: await call(conn.client, 'measure_text', {
              sessionId,
              layerId: layer.id,
              frame: holdFrame,
              text: value,
            }),
          });
      }
    }
  }
  parseNativeProbeArgs(argv, getTotalFrames(composition));
  const frames = lifecycleFrames(composition, pack, options.frames);
  report.lifecycleFrames = frames;
  for (const frame of frames)
    report.captures.push(
      await saveCapture(conn.client, mcpUrl, sessionId, frame, outputDirectory, 'default', page),
    );
  const holdEvidence = await saveCapture(
    conn.client,
    mcpUrl,
    sessionId,
    holdFrame,
    outputDirectory,
    'hold-evidence',
    page,
    undefined,
    true,
  );
  const { domHtml, svgText, ...holdCaptureSummary } = holdEvidence;
  report.captures.push(holdCaptureSummary);
  report.holdCaptureDomMetrics = holdEvidence.domMetrics;
  report.holdCaptureLayerMetrics = holdEvidence.domLayerMetrics;
  report.editorFontLoads = await page.evaluate(() => [...(window as any).__nativeProbeFontLoads]);
  await collectBrowserReference(page, built.project, outputDirectory, report, { domHtml, svgText });
  report.dataCaseStates = [];
  for (const test of pack.dataCases) {
    if (test.expectedSchema !== 'valid') {
      report.dataCaseStates.push({
        name: test.name,
        expectedSchema: test.expectedSchema,
        status: 'schema-checked-not-rendered',
      });
      continue;
    }
    const capture = await saveCapture(
      conn.client,
      mcpUrl,
      sessionId,
      holdFrame,
      outputDirectory,
      `data-${test.name}`,
      page,
      test.payload,
    );
    report.captures.push(capture);
    report.dataCaseStates.push({
      name: test.name,
      expectedSchema: test.expectedSchema,
      status: 'captured',
      path: capture.path,
      sha256: capture.sha256,
      frame: holdFrame,
      domMetrics: capture.domMetrics,
      svgObserved: capture.svgObserved,
    });
  }
  report.browserTextMeasurementReview = report.measurements.filter(
    (item: any) => item.result?.degenerate || item.result?.clippedBy === 'own-box',
  );
  report.gates.browser =
    report.captures.length && report.browserErrors.length === 0
      ? 'capture-observed-review-required'
      : 'fail';
  report.browserMeasurementScope =
    'measure_text results are diagnostics only; authored fitting bounds can diverge from bound data rendering. Review HOLD/data-case capture DOM metrics and glyphs before deciding browser fit.';
  report.fontScope =
    'editorFontLoads are sampled before injecting the independent DOM control; domControlFontLoads records fonts loaded for that control. Neither proves selected glyphs or visual fidelity.';
  report.gates.runtime = 'not-tested';
  report.gates.visual = 'pending-human-review';

  if (options.certify) {
    const runtimeBundlePath = path.join(repo, 'packages/ograf-runtime/dist/graphic-runtime.js');
    const runtimeBundle = await fs.readFile(runtimeBundlePath);
    const runtimeBundleHash = sha(runtimeBundle);
    const launcherBuildHash = process.env.OGRAF_PROBE_RUNTIME_BUILD_SHA256;
    if (launcherBuildHash && launcherBuildHash !== runtimeBundleHash)
      throw new Error('Runtime bundle changed after the launcher build.');
    report.runtimeBundle = {
      path: 'packages/ograf-runtime/dist/graphic-runtime.js',
      sha256: runtimeBundleHash,
      bytes: runtimeBundle.length,
      launcherBuildRecorded: Boolean(launcherBuildHash),
      scope:
        'Built export runtime bytes. Build provenance is in the owned launcher record; a direct probe invocation alone does not prove freshness.',
    };
    if (report.gates.numeric !== 'pass' || report.gates.data !== 'pass') {
      report.gates.certification = 'not-run-native-gates-failed';
      throw new Error(
        'Studio certification is withheld because numeric or data acceptance failed.',
      );
    }
    report.certification = await call(conn.client, 'certify_project', {
      sessionId,
      profile: pack.delivery.profile,
      expectedRevision: built.revision,
    });
    const certificationReceipt = report.certification.deliveryReceipt;
    if (report.certification.certification?.valid !== true) {
      report.gates.certification = 'fail';
      throw new Error('Explicit Studio certification did not return certification.valid=true.');
    }
    report.gates.certification = 'project-certified';
    const relativeDirectory = path.relative(repo, outputDirectory);
    const base = safeName(pack.brief.name);
    report.save = await call(conn.client, 'save_project', {
      sessionId,
      path: path.join(relativeDirectory, `${base}.ogs`),
      confirm: true,
      thumbnailFrame: holdFrame,
      expectedRevision: built.revision,
    });
    report.export = await call(conn.client, 'export_package', {
      sessionId,
      path: path.join(relativeDirectory, `${base}.ograf.zip`),
      confirm: true,
      profile: pack.delivery.profile,
      thumbnailFrame: holdFrame,
      expectedRevision: built.revision,
    });
    const saveReceipt = report.save.deliveryReceipt;
    const exportReceipt = report.export.deliveryReceipt;
    const deliveryReceipts = [certificationReceipt, saveReceipt, exportReceipt];
    const receiptRevisionConsistent = deliveryReceipts.every(
      (receipt) => receipt?.revision === built.revision,
    );
    const sceneIdentities = new Set(
      deliveryReceipts.map((receipt) => receipt?.sceneIdentity?.sha256),
    );
    const receiptSceneConsistent = sceneIdentities.size === 1 && !sceneIdentities.has(undefined);
    if (!receiptRevisionConsistent || !receiptSceneConsistent)
      throw new Error(
        'Delivery receipts disagree on revision or scene identity; refusing to certify a different master/export pair.',
      );
    for (const filename of [`${base}.ogs`, `${base}.ograf.zip`]) {
      const bytes = await fs.readFile(path.join(outputDirectory, filename));
      report.artifacts.push({
        path: filename,
        sha256: sha(bytes),
        bytes: bytes.length,
        kind: filename.endsWith('.ogs') ? 'editable-master' : 'Studio-exported-package',
      });
    }
    const artifactByKind = (kind: string) =>
      report.artifacts.find((artifact: { kind?: string }) => artifact.kind === kind);
    const receiptArtifact = (
      receipt:
        | { artifacts?: Array<{ kind?: string; path?: string; sha256?: string; bytes?: number }> }
        | undefined,
      kind: string,
    ) => receipt?.artifacts?.find((artifact) => artifact.kind === kind);
    const masterArtifact = artifactByKind('editable-master');
    const exportArtifact = artifactByKind('Studio-exported-package');
    const receiptMaster = receiptArtifact(saveReceipt, 'editable-master');
    const receiptExport = receiptArtifact(exportReceipt, 'Studio-exported-package');
    const thumbnailReceipt = receiptArtifact(saveReceipt, 'thumbnail');
    const masterHashMatchesReceipt = Boolean(
      masterArtifact &&
      receiptMaster &&
      masterArtifact.sha256 === receiptMaster.sha256 &&
      masterArtifact.bytes === receiptMaster.bytes,
    );
    const exportHashMatchesReceipt = Boolean(
      exportArtifact &&
      receiptExport &&
      exportArtifact.sha256 === receiptExport.sha256 &&
      exportArtifact.bytes === receiptExport.bytes,
    );
    if (!masterHashMatchesReceipt || !exportHashMatchesReceipt)
      throw new Error(
        'Saved/exported bytes do not match the delivery receipt hashes for this revision.',
      );
    report.delivery = {
      designSourceDigest: pack.target.sourceDigest,
      studioVersion: pack.target.studioVersion,
      profile: pack.delivery.profile,
      revision: built.revision,
      sceneIdentitySha256: certificationReceipt.sceneIdentity.sha256,
      sceneIdentityScope: certificationReceipt.sceneIdentity.scope,
      masterPath: masterArtifact.path,
      masterSha256: masterArtifact.sha256,
      masterBytes: masterArtifact.bytes,
      exportPath: exportArtifact.path,
      exportSha256: exportArtifact.sha256,
      exportBytes: exportArtifact.bytes,
      thumbnailPath: thumbnailReceipt?.path ?? null,
      thumbnailSha256: thumbnailReceipt?.sha256 ?? null,
      thumbnailBytes: thumbnailReceipt?.bytes ?? null,
      runtimeBundleSha256: runtimeBundleHash,
      runtimeBundleBytes: runtimeBundle.length,
      masterHashMatchesReceipt,
      exportHashMatchesReceipt,
      identityConsistent: receiptRevisionConsistent && receiptSceneConsistent,
      scope:
        'designSourceDigest is the design package target source identity. sceneIdentitySha256 is the shared certified/saved/exported scene hash (thumbnailFrame delivery metadata excluded); masterSha256/exportSha256 are exact written bytes re-read from disk and matched to the tool receipts.',
    };
    try {
      report.runtimeRoundTrip = await runRuntimeRoundTripProbe({
        context,
        exportedZipPath: path.join(outputDirectory, `${base}.ograf.zip`),
        editableMasterPath: path.join(outputDirectory, `${base}.ogs`),
        nativeProject: built.project,
        expectedRuntimeBundlePath: runtimeBundlePath,
        expectedRuntimeBundleSha256: runtimeBundleHash,
        outputDirectory,
        dataCases: pack.dataCases,
        ...(pack.runtimeCases ? { runtimeCases: pack.runtimeCases } : {}),
        holdFrame,
        lifecycleFrames: frames,
        ...(options.expectTransparent
          ? { expectedTransparentPhases: options.expectTransparent }
          : {}),
      });
    } catch (error) {
      report.gates.runtime = 'fail';
      throw error;
    }
    const declaredRuntimeCaseResults = (
      report.runtimeRoundTrip.runtime?.realtime?.declaredCases?.results ?? []
    ).map((result: { audit?: { name?: string; status?: string }; row?: { name?: string } }) => ({
      name: result.audit?.name ?? result.row?.name ?? 'unnamed-runtime-case',
      status: result.audit?.status ?? 'not-tested',
    }));
    report.runtimeEvidence = aggregateRuntimeGates(report.runtimeRoundTrip.gates, {
      transparencyRequested: Boolean(options.expectTransparent),
      declaredRuntimeCases: declaredRuntimeCaseResults,
    });
    report.gates.runtime = outerRuntimeGate(report.runtimeEvidence);
    report.transparencyEvidence = report.runtimeRoundTrip.transparencyAcceptance;
    report.gates.transparency = report.runtimeRoundTrip.gates.wholeOutputTransparency;
    report.runtimeRoundTripScope =
      'Exact exported-runtime methods and native ZIP import/recompile were exercised; frame accuracy, render parity and visual approval require separate review.';
    report.certificationArtifactScope =
      'Studio certified the in-memory project before saving/export. Exact output bytes are identified by SHA-256; no claim is made that Studio signed those hashes.';
  }
  report.status =
    report.gates.numeric === 'pass' &&
    report.gates.data === 'pass' &&
    report.gates.browser !== 'fail' &&
    report.gates.certification !== 'fail' &&
    report.gates.runtime !== 'fail' &&
    (!options.expectTransparent || report.gates.transparency === 'pass')
      ? 'PROBE_PARTIAL'
      : 'PROBE_FAIL';
  if (report.status === 'PROBE_FAIL') process.exitCode = 1;
} catch (error) {
  report.status = 'PROBE_FAIL';
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  const cleanupErrors: string[] = [];
  if (conn && sessionId) {
    try {
      await call(conn.client, 'delete_session', { sessionId, confirm: true });
    } catch (error) {
      cleanupErrors.push(
        `Session ${sessionId}: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }
  try {
    await conn?.close();
  } catch (error) {
    cleanupErrors.push(`MCP client: ${String(error)}`);
  }
  try {
    await context?.close();
  } catch (error) {
    cleanupErrors.push(`Browser context: ${String(error)}`);
  }
  try {
    await browser?.close();
  } catch (error) {
    cleanupErrors.push(`Browser: ${String(error)}`);
  }
  report.cleanup = cleanupErrors.length ? cleanupErrors : 'SESSION_AND_OWNED_BROWSER_CLOSED';
  if (cleanupErrors.length) {
    report.status = 'PROBE_FAIL';
    report.cleanupError = cleanupErrors;
    process.exitCode = 1;
  }
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(
    path.join(outputDirectory, 'report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    { flag: 'wx' },
  );
  console.log(
    JSON.stringify({
      status: report.status,
      directory: outputDirectory,
      gates: report.gates,
      captures: report.captures.length,
      artifacts: report.artifacts.length,
      cleanup: report.cleanup,
    }),
  );
}
