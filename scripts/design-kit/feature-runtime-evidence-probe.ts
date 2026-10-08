/**
 * Focused production-runtime smoke probe for a shader paint and one audio Media Cue.
 * Copy beside kit.ts and runtime-roundtrip-probe.ts in scripts/design-kit before running
 * through probe-launcher.ts. The ZIP and .ogs are created only by the real MCP export/save APIs.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID, createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { call, connection, repo, sourceIdentity } from './kit';
import { runRuntimeRoundTripProbe } from './runtime-roundtrip-probe';
import { computeKeyframeFrames } from '../../packages/scene-model/src/keyframeTiming';
import { assertShaderParameterPixelProof } from './shader-parameter-evidence-assertions';

const argv = process.argv.slice(2);
function value(name: string): string {
  const found = argv.map((arg, index) => (arg === name ? index : -1)).filter((index) => index >= 0);
  if (found.length !== 1 || !argv[found[0]! + 1] || argv[found[0]! + 1]!.startsWith('--'))
    throw new Error(`Required launcher argument ${name}.`);
  return argv[found[0]! + 1]!;
}
const hash = (bytes: Buffer | Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex');
const ownedPid = Number(process.env.OGRAF_PROBE_LAUNCHER_PID);
if (process.env.OGRAF_PROBE_LAUNCHER_OWNED !== 'true' || ownedPid !== process.ppid)
  throw new Error('Run this probe only as a child of the owned probe launcher.');
const mcpUrl = new URL(value('--mcp'));
const editorUrl = new URL(value('--editor'));
const playwrightModule = path.resolve(value('--playwright-module'));
const executablePath = path.resolve(value('--executable'));
if (!['127.0.0.1', 'localhost', '[::1]'].includes(mcpUrl.hostname) || mcpUrl.port !== '4319')
  throw new Error('MCP must be the owned loopback service on port 4319.');
if (!['127.0.0.1', 'localhost', '[::1]'].includes(editorUrl.hostname) || editorUrl.port !== '5174')
  throw new Error('Editor must be the owned loopback service on port 5174.');

const probeId = randomUUID();
const outputDirectory = path.join(repo, 'design-kit/reports/feature-runtime-evidence', probeId);
const fixturePath = path.join(repo, 'fixtures/mcp-import/diagnostic-tone.wav');
const runtimeBundlePath = path.join(repo, 'packages/ograf-runtime/dist/graphic-runtime.js');
const sourcePaths = [
  'packages/scene-model/src/types.ts',
  'packages/scene-model/src/boundPaint.ts',
  'packages/scene-model/src/shader.ts',
  'packages/scene-model/src/shaderAnimation.ts',
  'packages/agent-tools/src/schemas.ts',
  'packages/ograf-runtime/src/shaderPaintRendering.ts',
  'packages/ograf-runtime/src/shaderRendering.ts',
  'packages/ograf-runtime/src/mediaCueRuntime.ts',
  'packages/ograf-runtime/src/GraphicElement.ts',
  'packages/codegen/src/compileDescriptor.ts',
  'scripts/design-kit/runtime-roundtrip-probe.ts',
  'scripts/design-kit/feature-runtime-evidence-probe.ts',
  'scripts/design-kit/shader-parameter-evidence-assertions.ts',
  'scripts/design-kit/advanced-rendering.test.ts',
  'scripts/design-kit/assets-media.test.ts',
  'design-kit/templates/advanced-rendering-scenario.template.json',
  'design-kit/templates/assets-media-scenario.template.json',
  'design-kit/generated/evidence-matrix.json',
];
await fs.mkdir(path.dirname(outputDirectory), { recursive: true });
await fs.mkdir(outputDirectory, { recursive: false });
const sessionId = `feature-runtime-evidence-${probeId}`;
const report: any = {
  status: 'RUNNING',
  startedAt: new Date().toISOString(),
  scope:
    'Focused current Studio export runtime probe: shader explicit-parameter, data-bound update, and same-property key-over-data precedence are decoded from actual exported runtime rasters; WAV Media Cue HTMLMediaElement playback events are recorded separately. A browser play promise or playing event proves media execution only; physical acoustic output and a human hearing the tone are not tested.',
  sourceIdentity: await sourceIdentity(),
  baselineHashes: {},
  gates: {
    mcpAuthoring: 'pending',
    validation: 'pending',
    certifiedExport: 'pending',
    shaderDraw: 'pending',
    shaderParameterUpdate: 'pending',
    shaderKeyDataPrecedence: 'pending',
    mediaExecution: 'pending',
    acousticOutput: 'not-tested',
    humanVisualReview: 'required',
  },
  mediaEvents: [],
  shader: { drawCalls: 0, errors: [], canvasCount: 0 },
  artifacts: [],
};
let conn: any, browser: any, context: any, editorPage: any;
const browserEvents: any[] = [];
try {
  const healthResponse = await fetch(new URL('/health', mcpUrl), {
    signal: AbortSignal.timeout(5000),
  });
  if (!healthResponse.ok) throw new Error(`MCP health returned HTTP ${healthResponse.status}.`);
  const health = (await healthResponse.json()) as { workspaceRoot?: string };
  if (
    !health.workspaceRoot ||
    (await fs.realpath(health.workspaceRoot)) !== (await fs.realpath(repo))
  )
    throw new Error(`Owned MCP root mismatch (${health.workspaceRoot ?? 'missing'}).`);
  const sourceHashes: Record<string, string> = {};
  for (const sourcePath of sourcePaths)
    sourceHashes[sourcePath] = hash(await fs.readFile(path.join(repo, sourcePath)));
  const fixtureBytes = await fs.readFile(fixturePath);
  const runtimeBytes = await fs.readFile(runtimeBundlePath);
  const expectedRuntimeHash = process.env.OGRAF_PROBE_RUNTIME_BUILD_SHA256;
  if (!expectedRuntimeHash || hash(runtimeBytes) !== expectedRuntimeHash)
    throw new Error('Fresh launcher runtime bundle SHA-256 is absent or mismatched.');
  report.baselineHashes = {
    sourceFiles: sourceHashes,
    diagnosticToneWav: {
      path: path.relative(repo, fixturePath),
      sha256: hash(fixtureBytes),
      bytes: fixtureBytes.length,
    },
    runtimeBundle: {
      path: path.relative(repo, runtimeBundlePath),
      sha256: hash(runtimeBytes),
      bytes: runtimeBytes.length,
    },
    reportPath: path.relative(repo, path.join(outputDirectory, 'report.json')),
  };
  conn = await connection(new URL('/mcp', mcpUrl).href);
  report.server = conn.client.getServerVersion();
  const playwright = createRequire(import.meta.url)(playwrightModule);
  browser = await playwright.chromium.launch({
    headless: true,
    executablePath,
    args: ['--autoplay-policy=no-user-gesture-required'],
  });
  context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  editorPage = await context.newPage();
  editorPage.on('pageerror', (error: Error) =>
    browserEvents.push({ type: 'editor-page-error', message: error.message }),
  );
  await editorPage.goto(editorUrl.href, { waitUntil: 'networkidle', timeout: 45000 });
  const editorReadyBy = Date.now() + 20000;
  while (true) {
    const capabilities = await call(conn.client, 'get_capabilities', { sections: ['editor'] });
    report.editor = capabilities.editor;
    if (
      capabilities.editor?.connected &&
      capabilities.editor?.responsive &&
      capabilities.editor?.certificationReady
    )
      break;
    if (Date.now() >= editorReadyBy)
      throw new Error(
        `Owned editor did not become certification-ready: ${JSON.stringify(capabilities.editor)}.`,
      );
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const created = await call(conn.client, 'create_project', {
    sessionId,
    name: 'Shader and media runtime probe',
  });
  report.sessionCreated = true;
  let revision = created.revision;
  const imported = await call(conn.client, 'import_asset', {
    sessionId,
    expectedRevision: revision,
    path: fixturePath,
  });
  revision = imported.revision;
  const projectState = await call(conn.client, 'get_project', { sessionId });
  const project = projectState.project;
  const composition = project.compositions.find(
    (item: any) => item.id === project.mainCompositionId,
  );
  if (!composition) throw new Error('New native probe project has no main composition.');
  const step = composition.keyframes.find((item: any) => item.role === 'step');
  if (!step) throw new Error('New native probe composition has no Step keyframe.');
  // import_asset summarizes IDs; read authoritative kind/bytes from get_project.
  const importedIds = new Set((imported.assets ?? []).map((item: any) => item.id));
  const audioAsset = composition.assets.find(
    (item: any) => importedIds.has(item.id) && item.kind === 'audio',
  );
  if (!audioAsset?.id) throw new Error('MCP WAV import did not produce an audio asset.');

  const advancedTemplate = JSON.parse(
    await fs.readFile(
      path.join(repo, 'design-kit/templates/advanced-rendering-scenario.template.json'),
      'utf8',
    ),
  );
  const mediaTemplate = JSON.parse(
    await fs.readFile(
      path.join(repo, 'design-kit/templates/assets-media-scenario.template.json'),
      'utf8',
    ),
  );
  const shader = advancedTemplate.find(
    (operation: any) =>
      operation.type === 'update_element' && operation.patch?.fill?.type === 'shader',
  )?.patch.fill;
  const cueTemplate = mediaTemplate.applyOperations[0]?.cue;
  if (!shader || !cueTemplate)
    throw new Error(
      'Native advanced-rendering or media scenario template lacks its expected shader/cue example.',
    );
  const declaredGlowMatch =
    /\bconst\s+float\s+glow\s*=\s*([-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?)\s*;/.exec(
      shader.fragmentSource,
    );
  const declaredGlowDefault = declaredGlowMatch ? Number(declaredGlowMatch[1]) : NaN;
  if (!Number.isFinite(declaredGlowDefault) || Math.abs(declaredGlowDefault - 0.25) < 0.1)
    throw new Error(
      'Advanced-rendering template must expose a distinguishable numeric glow default for parameter-precedence evidence.',
    );
  // The template is white at glow=1, indistinguishable from the screenshot matte.
  // Use its declared control to retain visible gray output with the original shader source.
  shader.parameters = { ...shader.parameters, glow: 0.25 };
  const shaderLayerSpecs = [
    { name: 'Probe shader explicit parameter', x: 0, binding: false, keyed: false },
    { name: 'Probe shader data parameter', x: 220, binding: true, keyed: false },
    { name: 'Probe shader key over data', x: 440, binding: true, keyed: true },
  ];
  const cue = structuredClone(cueTemplate);
  cue.name = 'Diagnostic tone runtime cue';
  cue.sources = [
    {
      ...cue.sources[0],
      id: 'diagnostic-tone',
      name: 'Diagnostic tone',
      src: `asset:${audioAsset.id}`,
    },
  ];
  cue.activeSourceId = 'diagnostic-tone';
  cue.trigger = { type: 'lifecycle', keyframeId: step.id };
  cue.durationFrames = 5;
  cue.muted = false;
  const authored = await call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision: revision,
    mode: 'apply',
    operations: [
      { type: 'set_project_metadata', supportsRealTime: true, supportsNonRealTime: false },
      ...shaderLayerSpecs.map((item) => ({
        type: 'add_layer',
        compositionId: composition.id,
        kind: 'rectangle',
        name: item.name,
        transform: { x: item.x, y: 0, width: 200, height: 360 },
        element: {
          type: 'rectangle',
          fill: structuredClone(shader),
          strokeColor: 'transparent',
          strokeWidth: 0,
          borderRadius: 0,
        },
      })),
      { type: 'add_media_cue', compositionId: composition.id, cue },
    ],
  });
  revision = authored.revision;
  let actualSnapshot = await call(conn.client, 'get_project', { sessionId });
  let actualComposition = actualSnapshot.project.compositions.find(
    (item: any) => item.id === composition.id,
  );
  if (!actualComposition) throw new Error('Native shader authoring snapshot lost its composition.');
  const timelineFrames = computeKeyframeFrames(actualComposition);
  const holdFrame = timelineFrames.find((item) => item.keyframeId === step.id)?.frame;
  if (holdFrame === undefined)
    throw new Error('Could not resolve native Step frame through actual transition timing.');
  const nativeShaderLayers = Object.fromEntries(
    shaderLayerSpecs.map((item) => {
      const layer = actualComposition.layers.find((candidate: any) => candidate.name === item.name);
      if (!layer?.id || layer.element?.fill?.type !== 'shader')
        throw new Error(`Missing authored shader layer ${item.name}.`);
      return [item.name, layer];
    }),
  );
  const fieldAdded = await call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision: revision,
    mode: 'apply',
    operations: [
      {
        type: 'add_data_field',
        compositionId: composition.id,
        fieldType: 'number',
        key: 'shaderDrive',
        label: 'Shader drive',
        description: 'Runtime shader parameter evidence field.',
        defaultValue: 0.25,
        required: true,
      },
    ],
  });
  revision = fieldAdded.revision;
  actualSnapshot = await call(conn.client, 'get_project', { sessionId });
  actualComposition = actualSnapshot.project.compositions.find(
    (item: any) => item.id === composition.id,
  );
  const shaderDriveField = actualComposition?.dataFields.find(
    (field: any) => field.key === 'shaderDrive',
  );
  if (!shaderDriveField?.id || shaderDriveField.defaultValue !== 0.25)
    throw new Error('MCP did not retain the explicit shaderDrive data field default.');
  const dataLayer = nativeShaderLayers['Probe shader data parameter'];
  const keyedLayer = nativeShaderLayers['Probe shader key over data'];
  const parameterTrack = await call(conn.client, 'apply_operations', {
    sessionId,
    expectedRevision: revision,
    mode: 'apply',
    operations: [
      {
        type: 'set_layer_bindings',
        compositionId: composition.id,
        layerId: dataLayer.id,
        bindings: [{ fieldId: shaderDriveField.id, targetProperty: 'fill.parameters.glow' }],
      },
      {
        type: 'set_layer_bindings',
        compositionId: composition.id,
        layerId: keyedLayer.id,
        bindings: [{ fieldId: shaderDriveField.id, targetProperty: 'fill.parameters.glow' }],
      },
      {
        type: 'set_property_track',
        compositionId: composition.id,
        layerId: keyedLayer.id,
        property: 'fill.parameters.glow',
        replace: true,
        keys: [
          { frame: 0, value: 0.25, easing: 'linear' },
          { frame: holdFrame ?? 0, value: 0.5, easing: 'linear' },
        ],
      },
    ],
  });
  revision = parameterTrack.revision;
  actualSnapshot = await call(conn.client, 'get_project', { sessionId });
  authored.project = actualSnapshot.project;
  actualComposition = authored.project.compositions.find((item: any) => item.id === composition.id);
  if (!actualComposition) throw new Error('Final native shader snapshot lost its composition.');
  report.native = {
    sessionId,
    revision,
    projectId: authored.project.id,
    compositionId: composition.id,
    layerCount: actualComposition.layers.length,
    mediaCueCount: actualComposition.mediaCues.length,
    mediaAsset: {
      id: audioAsset.id,
      kind: audioAsset.kind,
      mimeType: audioAsset.mimeType,
      bytes: audioAsset.byteSize,
    },
    shaderLayers: shaderLayerSpecs.map((spec) => {
      const layer = actualComposition.layers.find((item: any) => item.name === spec.name);
      return (
        layer && {
          id: layer.id,
          name: layer.name,
          transform: layer.keyframes[0]?.transform,
          element: layer.element,
          bindings: layer.bindings,
          animationTracks: layer.animationTracks,
        }
      );
    }),
    shaderParameterPrecedence: {
      fragmentSourceDefault: declaredGlowDefault,
      explicitParameter: 0.25,
      dataFieldKey: shaderDriveField.key,
      dataFieldDefault: shaderDriveField.defaultValue,
      updateValue: 0.75,
      keyedHoldValue: 0.5,
      holdFrame,
      bindingTarget: 'fill.parameters.glow',
      precedenceCase:
        'animation track is applied over the same shader property after its data binding; data-only layer remains a control',
    },
    mediaCue: actualComposition.mediaCues[0],
  };
  if (
    report.native.layerCount !== 3 ||
    report.native.shaderLayers.length !== 3 ||
    report.native.mediaCueCount !== 1 ||
    report.native.mediaAsset.bytes !== fixtureBytes.length
  )
    throw new Error(
      'MCP native project does not contain exactly the expected shader layer, audio asset, and cue.',
    );
  const keyedNativeLayer = actualComposition.layers.find(
    (item: any) => item.name === 'Probe shader key over data',
  );
  if (
    !keyedNativeLayer?.animationTracks?.['fill.parameters.glow']?.some(
      (key: any) => key.frame === holdFrame && key.value === 0.5,
    )
  )
    throw new Error(
      'MCP did not retain the explicit shader property key used for precedence proof.',
    );
  report.gates.mcpAuthoring = 'PASS';
  const validation = await call(conn.client, 'validate_project', { sessionId, detail: 'full' });
  report.validation = validation.validation;
  if (validation.validation?.valid !== true)
    throw new Error(
      `Native project validation failed: ${JSON.stringify(validation.validation?.errors ?? [])}`,
    );
  report.gates.validation = 'PASS';
  const certified = await call(conn.client, 'certify_project', { sessionId, profile: 'realtime' });
  report.certification = certified.certification;
  if (certified.certification?.valid !== true)
    throw new Error('Production MCP certification did not return certification.valid=true.');
  const zipName = 'shader-media-runtime.ograf.zip';
  const masterName = 'shader-media-runtime.ogs';
  await call(conn.client, 'save_project', {
    sessionId,
    path: path.relative(repo, path.join(outputDirectory, masterName)),
    confirm: true,
    thumbnailFrame: holdFrame,
  });
  await call(conn.client, 'export_package', {
    sessionId,
    path: path.relative(repo, path.join(outputDirectory, zipName)),
    confirm: true,
    profile: 'realtime',
    thumbnailFrame: holdFrame,
  });
  const zipPath = path.join(outputDirectory, zipName);
  const masterPath = path.join(outputDirectory, masterName);
  const zipBytes = await fs.readFile(zipPath);
  const masterBytes = await fs.readFile(masterPath);
  report.export = {
    profile: 'realtime',
    zip: { path: zipName, sha256: hash(zipBytes), bytes: zipBytes.length },
    master: { path: masterName, sha256: hash(masterBytes), bytes: masterBytes.length },
  };
  report.gates.certifiedExport = 'PASS';

  await context.exposeBinding('__featureRuntimeEvidence', (_source: unknown, event: any) => {
    browserEvents.push(event);
  });
  const instrumentation = () => {
    const send = (event: any) => {
      try {
        void (window as any).__featureRuntimeEvidence(event);
      } catch {}
    };
    const mediaPlay = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      send({
        type: 'play-called',
        tag: this.tagName,
        cueId: this.dataset.ografMediaCueId ?? null,
        sourceId: this.dataset.ografMediaSourceId ?? null,
        src: this.currentSrc || this.src,
      });
      const result = mediaPlay.call(this);
      result.then(
        () =>
          send({
            type: 'play-fulfilled',
            cueId: this.dataset.ografMediaCueId ?? null,
            currentTime: this.currentTime,
          }),
        (error: any) =>
          send({
            type: 'play-rejected',
            cueId: this.dataset.ografMediaCueId ?? null,
            error: String(error),
          }),
      );
      this.addEventListener(
        'playing',
        () =>
          send({
            type: 'playing-event',
            cueId: this.dataset.ografMediaCueId ?? null,
            currentTime: this.currentTime,
          }),
        { once: true },
      );
      return result;
    };
    (window as any).__featureShaderDrawCalls = 0;
    (window as any).__featureShaderCanvasCount = 0;
    (window as any).__featureShaderErrors = [];
    if (typeof WebGL2RenderingContext !== 'undefined') {
      const draw = WebGL2RenderingContext.prototype.drawArrays;
      WebGL2RenderingContext.prototype.drawArrays = function (...args: any[]) {
        (window as any).__featureShaderDrawCalls += 1;
        send({ type: 'shader-draw' });
        return draw.apply(this, args as any);
      };
    } else send({ type: 'shader-instrumentation-unavailable' });
    const originalAttachShadow = Element.prototype.attachShadow;
    Element.prototype.attachShadow = function (init: ShadowRootInit) {
      const root = originalAttachShadow.call(this, init);
      const inspect = () => {
        (window as any).__featureShaderCanvasCount =
          document.querySelectorAll('[data-ograf-shader-canvas]').length +
          root.querySelectorAll('[data-ograf-shader-canvas]').length;
        send({
          type: 'shader-observation',
          canvasCount: root.querySelectorAll('[data-ograf-shader-canvas]').length,
        });
        for (const node of root.querySelectorAll('[data-ograf-shader-fill-error]')) {
          const item = { message: node.textContent ?? '' };
          if (
            !(window as any).__featureShaderErrors.some(
              (entry: any) => entry.message === item.message,
            )
          )
            (window as any).__featureShaderErrors.push(item);
          send({ type: 'shader-error', ...item });
        }
      };
      new MutationObserver(inspect).observe(root, {
        childList: true,
        subtree: true,
        attributes: true,
      });
      queueMicrotask(inspect);
      return root;
    };
    send({ type: 'instrumentation-ready' });
  };
  // tsx may add __name calls to nested functions. Keep the helper local to this
  // serialized instrumentation rather than adding a global to the package page.
  await context.addInitScript({
    content: `(() => { const __name = (value) => value; (${instrumentation.toString()})(); })();`,
  });
  context.on('page', (page: any) => {
    page.on('console', (message: any) => {
      if (message.type() === 'error')
        browserEvents.push({ type: 'console-error', text: message.text() });
    });
    page.on('pageerror', (error: Error) =>
      browserEvents.push({ type: 'page-error', message: error.message }),
    );
  });
  const runtimeRoundTrip = await runRuntimeRoundTripProbe({
    context,
    exportedZipPath: zipPath,
    editableMasterPath: masterPath,
    nativeProject: authored.project,
    expectedRuntimeBundlePath: runtimeBundlePath,
    expectedRuntimeBundleSha256: expectedRuntimeHash,
    outputDirectory,
    holdFrame,
    lifecycleFrames: [...new Set([0, holdFrame, ...timelineFrames.map((item) => item.frame)])],
    updatePayload: { shaderDrive: 0.75 },
    updateName: 'shaderDrive-0.75',
  });
  await new Promise((resolve) => setTimeout(resolve, 200));
  const zipHashAfterRuntime = hash(await fs.readFile(zipPath));
  const masterHashAfterRuntime = hash(await fs.readFile(masterPath));
  report.export.zip.sha256AfterRuntime = zipHashAfterRuntime;
  report.export.master.sha256AfterRuntime = masterHashAfterRuntime;
  report.export.inputsUnchanged =
    zipHashAfterRuntime === report.export.zip.sha256 &&
    masterHashAfterRuntime === report.export.master.sha256;
  if (!report.export.inputsUnchanged)
    throw new Error('Runtime/import probe modified its retained master or ZIP input.');
  report.runtimeRoundTrip = runtimeRoundTrip;
  report.mediaEvents = browserEvents.filter((event) =>
    ['play-called', 'play-fulfilled', 'play-rejected', 'playing-event'].includes(event.type),
  );
  report.browserErrors = browserEvents.filter(
    (event) => event.type === 'console-error' || event.type === 'page-error',
  );
  const draws = browserEvents.filter((event) => event.type === 'shader-draw').length;
  const canvasCount = Math.max(
    0,
    ...browserEvents
      .filter((event) => event.type === 'shader-observation')
      .map((event: any) => Number(event.canvasCount) || 0),
  );
  const shaderErrors = browserEvents.filter((event) => event.type === 'shader-error');
  report.shader = { drawCalls: draws, canvasCount, errors: shaderErrors };
  if (!browserEvents.some((event) => event.type === 'instrumentation-ready'))
    throw new Error(
      'Browser feature instrumentation did not initialize; feature execution remains unobserved.',
    );
  const expectedCueId = authored.project.compositions[0].mediaCues[0].id;
  const expectedSourceId = cue.activeSourceId;
  const mediaStarted = report.mediaEvents.some(
    (event: any) =>
      event.cueId === expectedCueId &&
      (event.type === 'playing-event' || event.type === 'play-fulfilled'),
  );
  if (
    !mediaStarted ||
    !report.mediaEvents.some(
      (event: any) =>
        event.cueId === expectedCueId &&
        event.sourceId === expectedSourceId &&
        event.type === 'play-called',
    )
  )
    throw new Error(
      `The exported package did not execute the expected cue/source (${expectedCueId}/${expectedSourceId}) and produce a fulfilled HTMLMediaElement.play() or playing event.`,
    );
  if (report.browserErrors.length)
    throw new Error(`Browser reported runtime errors: ${JSON.stringify(report.browserErrors)}`);
  if (draws < 3 || canvasCount < 3 || shaderErrors.length)
    throw new Error(
      `Shader browser evidence incomplete: draws=${draws}, canvases=${canvasCount}, errors=${shaderErrors.length}.`,
    );
  const shaderLayers = shaderLayerSpecs.map((spec) =>
    authored.project.compositions[0].layers.find((item: any) => item.name === spec.name),
  );
  if (
    shaderLayers.length !== 3 ||
    shaderLayers.some((layer: any) => !layer?.element || layer.element.fill?.type !== 'shader')
  )
    throw new Error('All three native shader parameter cases were not preserved.');
  report.shader.layerIds = shaderLayers.map((layer: any) => ({ name: layer.name, id: layer.id }));
  report.shader.fragmentSourceSha256 = hash(shader.fragmentSource);
  report.shader.screenshotArtifactCount = runtimeRoundTrip.artifacts.filter((artifact: any) =>
    artifact.path.endsWith('.png'),
  ).length;
  const visibleHold = runtimeRoundTrip.artifacts.find(
    (artifact: any) => artifact.mode === 'non-realtime' && artifact.frame === holdFrame,
  );
  if (!visibleHold) throw new Error('Missing settled shader HOLD raster.');
  const visibleBytes = await fs.readFile(path.join(outputDirectory, visibleHold.path));
  if (hash(visibleBytes) !== visibleHold.sha256)
    throw new Error('Shader HOLD raster digest changed.');
  const decodePage = await context.newPage();
  let visibleShaderPixelProof: any;
  try {
    await decodePage.goto('about:blank');
    const decode = async (bytes: Buffer, points: Record<string, { x: number; y: number }>) =>
      decodePage.evaluate(
        async ({ base64, samplePoints }: any) => {
          const raw = atob(base64);
          const bytes = new Uint8Array(raw.length);
          for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
          const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
          const canvas = document.createElement('canvas');
          canvas.width = bitmap.width;
          canvas.height = bitmap.height;
          const ctx = canvas.getContext('2d', { willReadFrequently: true });
          if (!ctx) throw new Error('Cannot decode shader raster.');
          ctx.drawImage(bitmap, 0, 0);
          bitmap.close();
          return {
            width: canvas.width,
            height: canvas.height,
            pixels: Object.fromEntries(
              Object.entries(samplePoints).map(([name, point]: any) => [
                name,
                [...ctx.getImageData(point.x, point.y, 1, 1).data],
              ]),
            ),
          };
        },
        { base64: bytes.toString('base64'), samplePoints: points },
      );
    const points = {
      explicitParameter: { x: 100, y: 180 },
      dataParameter: { x: 320, y: 180 },
      keyOverData: { x: 540, y: 180 },
      outside: { x: 800, y: 500 },
    };
    visibleShaderPixelProof = await decode(visibleBytes, points);
    const realtimeArtifact = (label: string) =>
      runtimeRoundTrip.artifacts.find(
        (artifact: any) => artifact.mode === 'realtime' && artifact.label === label,
      );
    const beforeArtifact = realtimeArtifact('default-hold-before-update');
    const afterArtifact = realtimeArtifact('updated-hold');
    if (!beforeArtifact || !afterArtifact)
      throw new Error('Missing actual realtime shader rasters before/after updateAction.');
    const readArtifact = async (artifact: any) => {
      const bytes = await fs.readFile(path.join(outputDirectory, artifact.path));
      if (hash(bytes) !== artifact.sha256)
        throw new Error(`Shader raster digest changed: ${artifact.path}`);
      return { artifact, decoded: await decode(bytes, points) };
    };
    const before = await readArtifact(beforeArtifact);
    const after = await readArtifact(afterArtifact);
    report.shader.parameterPixelProof = {
      source:
        'Decoded PNG samples from the actual exported runtime in the owned browser. The realtime before/after pair brackets public Graphic.playAction/updateAction at the native HOLD frame; the separate settled non-realtime raster checks the explicit parameter case.',
      expected: { explicitParameter: 64, dataDefault: 64, dataUpdate: 191, keyedHold: 128 },
      rgbTolerance: 2,
      points,
      settled: { artifact: visibleHold, ...visibleShaderPixelProof },
      beforeUpdate: before,
      afterUpdate: after,
      mediaExecutionIsSeparate: true,
    };
    assertShaderParameterPixelProof({
      explicitParameter: visibleShaderPixelProof.pixels.explicitParameter,
      dataBefore: before.decoded.pixels.dataParameter,
      dataAfter: after.decoded.pixels.dataParameter,
      keyedBefore: before.decoded.pixels.keyOverData,
      keyedAfter: after.decoded.pixels.keyOverData,
      outside: visibleShaderPixelProof.pixels.outside,
    });
  } finally {
    await decodePage.close();
  }
  report.shader.visibleShaderPixelProof = {
    artifact: visibleHold,
    ...visibleShaderPixelProof,
    sample: 'explicitParameter',
    expectedRgba: [64, 64, 64, 255],
    rgbTolerance: 2,
    scope:
      'Decoded settled raster sample on the shader with explicit parameters and no data binding; outside point samples the browser matte.',
  };
  report.gates.shaderDraw = 'webgl2-draw-and-decoded-output-observed';
  report.gates.shaderParameterUpdate =
    'public-updateAction-and-decoded-data-bound-pixel-change-observed';
  report.gates.shaderKeyDataPrecedence = 'same-property-key-over-data-pixel-observed';
  report.gates.mediaExecution = 'browser-playback-event-observed';
  report.gates.acousticOutput = 'not-tested';
  report.artifacts = runtimeRoundTrip.artifacts;
  report.status = 'FEATURE_RUNTIME_PROBE_PARTIAL';
} catch (error) {
  report.status = 'FEATURE_RUNTIME_PROBE_FAIL';
  report.error = error instanceof Error ? error.stack : String(error);
  process.exitCode = 1;
} finally {
  try {
    await context?.close();
  } catch (error) {
    report.cleanupError = String(error);
    process.exitCode = 1;
  }
  try {
    await browser?.close();
  } catch (error) {
    report.cleanupError = String(error);
    process.exitCode = 1;
  }
  try {
    if (conn && report.sessionCreated)
      await call(conn.client, 'delete_session', { sessionId, confirm: true });
  } catch (error) {
    report.sessionCleanupError = String(error);
    process.exitCode = 1;
  }
  try {
    await conn?.close();
  } catch (error) {
    report.mcpCleanupError = String(error);
    process.exitCode = 1;
  }
  if (report.cleanupError || report.sessionCleanupError || report.mcpCleanupError)
    report.status = 'FEATURE_RUNTIME_CLEANUP_FAIL';
  else report.cleanup = 'OWNED_SESSION_BROWSER_AND_MCP_CLOSED';
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(
    path.join(outputDirectory, 'report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    { flag: 'wx' },
  );
  console.log(
    JSON.stringify({
      status: report.status,
      report: path.join(outputDirectory, 'report.json'),
      gates: report.gates,
    }),
  );
}
