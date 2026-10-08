/**
 * Native .ograf.zip runtime + editor-import round-trip probe.
 *
 * It executes the ZIP's own main.js (including its embedded built runtime), calls the public
 * Graphic methods, and runs the editor's actual pure ZIP importer before recompiling the imported
 * project with the real code generator. It does not synthesize a runtime descriptor or scene.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import JSZip from 'jszip';
import Ajv from 'ajv';
import addFormats from 'ajv-formats';
import { runDeclaredRuntimeCases, closeRuntimeProbePage, type RuntimeCases } from './runtime-cases';
import { importOgrafData } from '../../apps/editor/src/state/importOgraf';
import { compileDescriptor } from '../../packages/codegen/src/compileDescriptor';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';
import type { CompiledGraphicDescriptor } from '@ograf-editor/ograf-types';
import type { Composition } from '@ograf-editor/scene-model';
import {
  buildNonRealtimeProbePlan,
  buildBackwardRepeatPairs,
  normalizeIdentityTransformForSemanticComparison,
} from './non-realtime-probe-plan';
import { assertObserverMapping, normalizeObserverResult } from './realtime-style-observer-contract';
import { auditScheduledContentOpacity, scheduledOpacityLayerIds } from './scheduled-opacity-audit';
import {
  exportedManifestDefaults,
  findDistinctValidUpdateCase,
  mergeRuntimeUpdateRoots,
} from './runtime-update-payload-state';
import {
  auditBoundFills,
  boundFillExpectations,
  boundUpdateStatus,
  unsupportedChangedBindings,
} from './bound-fill-audit';
import {
  auditTransparentRuntimePngs,
  assertTransparentEndpointFrames,
  type TransparentPhase,
} from './transparent-runtime-audit';
import { getTotalFrames } from '../../packages/scene-model/src/keyframeTiming';

type AnyRecord = Record<string, any>;

export interface RuntimeRoundTripOptions {
  /** Browser context owned by the caller; this helper creates and closes only its own page. */
  context: { newPage(): Promise<any> };
  exportedZipPath: string;
  editableMasterPath: string;
  /** The same native project object held by the live buildPackage result. */
  nativeProject: AnyRecord;
  /** Exact runtime dist file whose hash the launcher recorded before starting MCP. */
  expectedRuntimeBundlePath: string;
  expectedRuntimeBundleSha256: string;
  outputDirectory: string;
  /** Valid package cases from the authored design package; complete root objects are required. */
  dataCases?: Array<{ name: string; expectedSchema?: string; payload: Record<string, unknown> }>;
  holdFrame: number;
  lifecycleFrames: number[];
  expectedTransparentPhases?: TransparentPhase[];
  /** Optional data payload to use for a transition update; otherwise first distinct valid case. */
  updatePayload?: Record<string, unknown>;
  updateName?: string;
  runtimeCases?: RuntimeCases;
}

function sha(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

function safeName(value: string): string {
  return (
    value
      .normalize('NFKD')
      .replace(/[^a-zA-Z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 60) || 'runtime'
  );
}

async function inspectPngAlpha(page: any, bytes: Buffer): Promise<AnyRecord> {
  return page.evaluate(async (base64: string) => {
    const binary = atob(base64);
    const pngBytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
    const bitmap = await createImageBitmap(new Blob([pngBytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Canvas 2D context is unavailable for PNG alpha verification.');
    context.drawImage(bitmap, 0, 0);
    const pixels = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let transparentPixelCount = 0;
    let opaquePixelCount = 0;
    for (let index = 3; index < pixels.length; index += 4) {
      if (pixels[index] === 0) transparentPixelCount += 1;
      if (pixels[index] === 255) opaquePixelCount += 1;
    }
    const outsideOffset = (bitmap.height - 1) * bitmap.width * 4 + (bitmap.width - 1) * 4;
    const paintOffset = bitmap.width * 4 + 4;
    const totalPixelCount = bitmap.width * bitmap.height;
    const result = {
      width: bitmap.width,
      height: bitmap.height,
      totalPixelCount,
      transparentPixelCount,
      opaquePixelCount,
      partialPixelCount: totalPixelCount - transparentPixelCount - opaquePixelCount,
      outsidePaintPixel: {
        r: pixels[outsideOffset],
        g: pixels[outsideOffset + 1],
        b: pixels[outsideOffset + 2],
        a: pixels[outsideOffset + 3],
      },
      opaquePaintPixel: {
        r: pixels[paintOffset],
        g: pixels[paintOffset + 1],
        b: pixels[paintOffset + 2],
        a: pixels[paintOffset + 3],
      },
    };
    bitmap.close();
    return result;
  }, bytes.toString('base64'));
}

/** Browser-level guard proving Playwright capture preserves transparent, unpainted host pixels. */
export async function verifyTransparentCaptureBrowserContract(context: {
  newPage(): Promise<any>;
}): Promise<AnyRecord> {
  const page = await context.newPage();
  try {
    // The 8x8 host defines the test raster; preserve the context viewport.
    // Resizing this sibling page to 8x8 throttles the already-created runtime
    // page to approximately 1Hz in Chromium headless, even while visible.
    await page.setContent(
      '<!doctype html><html><head><style>html,body{margin:0;background:transparent}#host{position:fixed;left:0;top:0;width:8px;height:8px;background:transparent}#paint{position:absolute;left:0;top:0;width:4px;height:4px;background:#e00000}</style></head><body><div id="host"><div id="paint"></div></div></body></html>',
    );
    const host = page.locator('#host');
    const oldDefaultBytes = await host.screenshot({ timeout: 20000 });
    const transparentBytes = await host.screenshot({ timeout: 20000, omitBackground: true });
    const defaultCapture = await inspectPngAlpha(page, oldDefaultBytes);
    const transparentCapture = await inspectPngAlpha(page, transparentBytes);
    if (
      defaultCapture.outsidePaintPixel.a !== 255 ||
      transparentCapture.outsidePaintPixel.a !== 0 ||
      transparentCapture.opaquePaintPixel.a !== 255 ||
      transparentCapture.transparentPixelCount < 1 ||
      transparentCapture.opaquePixelCount < 1
    )
      throw new Error(
        `Transparent screenshot capture contract failed: ${JSON.stringify({ defaultCapture, transparentCapture })}`,
      );
    return {
      status: 'pass',
      scope:
        'Known transparent 8x8 host with 4x4 opaque paint; decoded PNG alpha via browser Canvas.',
      oldDefaultCapture: defaultCapture,
      omitBackgroundCapture: transparentCapture,
      assertion:
        'Old default keeps unpainted host opaque; omitBackground preserves alpha 0 outside paint and alpha 255 on paint.',
    };
  } finally {
    await page.close();
  }
}

function mainComposition(project: AnyRecord): AnyRecord {
  const composition = project.compositions?.find(
    (item: AnyRecord) => item.id === project.mainCompositionId,
  );
  if (!composition)
    throw new Error('Native project mainCompositionId does not resolve to a composition.');
  return composition;
}

function descriptorSummary(descriptor: CompiledGraphicDescriptor) {
  const elementStyle = (element: AnyRecord) => structuredClone(element);
  return {
    width: descriptor.width,
    height: descriptor.height,
    frameRate: descriptor.frameRate,
    keyframes: descriptor.keyframes.map((item: any) => ({
      id: item.id,
      frame: item.frame,
      role: item.role,
    })),
    transitions: descriptor.transitions.map((item: any) => ({
      from: item.fromKeyframeId,
      to: item.toKeyframeId,
      durationFrames: item.durationFrames,
    })),
    layerCount: descriptor.layers.length,
    layers: descriptor.layers.map((item: any) => ({
      type: item.element?.type,
      keyframes: item.keyframes.map((key: any) => ({
        frame: key.frame,
        easing: key.easing,
        transform: key.transform,
      })),
      animationTracks: item.animationTracks,
      bindings: item.bindings,
      clipParentId: item.clipParentId ?? null,
      layoutParentId: item.layoutParentId ?? null,
      autoLayout: item.autoLayout ?? null,
      updateTransition: item.updateTransition ?? null,
      effects: item.effects,
      visualRules: item.visualRules,
      elementStyle: elementStyle(item.element),
    })),
    fontCount: descriptor.fonts?.length ?? 0,
    fonts: (descriptor.fonts ?? []).map((font: any) => ({
      family: font.family,
      mimeType: font.mimeType,
      weight: font.weight,
      style: font.style,
    })),
    updateTransitionFrames: descriptor.updateTransitionFrames ?? null,
    updateInterruption: descriptor.updateInterruption ?? null,
  };
}

function compareSummaries(
  before: ReturnType<typeof descriptorSummary>,
  after: ReturnType<typeof descriptorSummary>,
) {
  const checks = [
    [
      'canvas',
      before.width === after.width && before.height === after.height,
      { before: [before.width, before.height], after: [after.width, after.height] },
    ],
    [
      'frameRate',
      before.frameRate === after.frameRate,
      { before: before.frameRate, after: after.frameRate },
    ],
    [
      'keyframe count and roles/timing',
      JSON.stringify(before.keyframes.map(({ frame, role }) => [frame, role])) ===
        JSON.stringify(after.keyframes.map(({ frame, role }) => [frame, role])),
      { before: before.keyframes, after: after.keyframes },
    ],
    [
      'transition count and durations',
      JSON.stringify(before.transitions.map(({ durationFrames }) => durationFrames)) ===
        JSON.stringify(after.transitions.map(({ durationFrames }) => durationFrames)),
      { before: before.transitions, after: after.transitions },
    ],
    [
      'layer count and kind',
      before.layerCount === after.layerCount &&
        JSON.stringify(before.layers.map(({ type }) => type)) ===
          JSON.stringify(after.layers.map(({ type }) => type)),
      { before: before.layerCount, after: after.layerCount },
    ],
    [
      'per-layer numeric transforms and animation tracks',
      JSON.stringify(
        before.layers.map(({ keyframes, animationTracks }) => ({ keyframes, animationTracks })),
      ) ===
        JSON.stringify(
          after.layers.map(({ keyframes, animationTracks }) => ({ keyframes, animationTracks })),
        ),
      {
        before: before.layers.map(({ keyframes, animationTracks }) => ({
          keyframes,
          animationTracks,
        })),
        after: after.layers.map(({ keyframes, animationTracks }) => ({
          keyframes,
          animationTracks,
        })),
      },
    ],
    [
      'data bindings',
      JSON.stringify(before.layers.map(({ bindings }) => bindings)) ===
        JSON.stringify(after.layers.map(({ bindings }) => bindings)),
      {
        before: before.layers.map(({ bindings }) => bindings),
        after: after.layers.map(({ bindings }) => bindings),
      },
    ],
    [
      'clip parents, auto-layout parents and layout rules',
      JSON.stringify(
        before.layers.map(({ clipParentId, layoutParentId, autoLayout }) => ({
          clipParentId,
          layoutParentId,
          autoLayout,
        })),
      ) ===
        JSON.stringify(
          after.layers.map(({ clipParentId, layoutParentId, autoLayout }) => ({
            clipParentId,
            layoutParentId,
            autoLayout,
          })),
        ),
      {
        before: before.layers.map(({ clipParentId, layoutParentId, autoLayout }) => ({
          clipParentId,
          layoutParentId,
          autoLayout,
        })),
        after: after.layers.map(({ clipParentId, layoutParentId, autoLayout }) => ({
          clipParentId,
          layoutParentId,
          autoLayout,
        })),
      },
    ],
    [
      'visual rules, update transitions, effects and authored style',
      JSON.stringify(
        before.layers.map(({ visualRules, updateTransition, effects, elementStyle }) => ({
          visualRules,
          updateTransition,
          effects,
          elementStyle,
        })),
      ) ===
        JSON.stringify(
          after.layers.map(({ visualRules, updateTransition, effects, elementStyle }) => ({
            visualRules,
            updateTransition,
            effects,
            elementStyle,
          })),
        ),
      {
        before: before.layers.map(({ visualRules, updateTransition, effects, elementStyle }) => ({
          visualRules,
          updateTransition,
          effects,
          elementStyle,
        })),
        after: after.layers.map(({ visualRules, updateTransition, effects, elementStyle }) => ({
          visualRules,
          updateTransition,
          effects,
          elementStyle,
        })),
      },
    ],
    [
      'font resources',
      JSON.stringify(before.fonts) === JSON.stringify(after.fonts),
      { before: before.fonts, after: after.fonts },
    ],
    [
      'update transition duration and interruption policy',
      before.updateTransitionFrames === after.updateTransitionFrames &&
        before.updateInterruption === after.updateInterruption,
      {
        before: [before.updateTransitionFrames, before.updateInterruption],
        after: [after.updateTransitionFrames, after.updateInterruption],
      },
    ],
  ] as const;
  return checks.map(([name, pass, evidence]) => ({
    name,
    status: pass ? 'preserved' : 'changed-review-required',
    evidence,
  }));
}

function assertRuntimeStatus(value: any, method: string) {
  if (!value || value.statusCode !== 200)
    throw new Error(`${method} returned ${JSON.stringify(value)} instead of statusCode 200.`);
  return value;
}

function expectedBoundText(
  descriptor: CompiledGraphicDescriptor,
  payload: Record<string, unknown>,
): Array<{ layerId: string; text: string }> {
  return descriptor.layers.flatMap((layer) => {
    const bindings = layer.bindings ?? (layer.binding ? [layer.binding] : []);
    if (
      layer.element.type !== 'text' ||
      !bindings.some((binding) => binding.targetProperty === 'content')
    )
      return [];
    const element = resolveBoundElement(layer, payload);
    return element.type === 'text' ? [{ layerId: layer.id, text: element.content.trim() }] : [];
  });
}

export function semanticDomState(snapshot: AnyRecord): string {
  return JSON.stringify(
    (snapshot.metrics?.layers ?? []).map((layer: AnyRecord) => ({
      id: layer.id,
      text: layer.text,
      bounds: layer.bounds,
      opacity: layer.opacity,
      display: layer.display,
      visibility: layer.visibility,
      content: layer.content && {
        opacity: layer.content.opacity,
        display: layer.content.display,
        visibility: layer.content.visibility,
        transform: normalizeIdentityTransformForSemanticComparison(layer.content.transform),
        color: layer.content.color,
        backgroundColor: layer.content.backgroundColor,
        backgroundImage: layer.content.backgroundImage,
        svgPathFills: layer.content.svgPathFills,
        fontFamily: layer.content.fontFamily,
        fontSize: layer.content.fontSize,
        fontWeight: layer.content.fontWeight,
      },
    })),
  );
}

export function rawTransformDifferences(expectedSnapshot: AnyRecord, observedSnapshot: AnyRecord) {
  const observedLayers = new Map<string, AnyRecord>(
    (observedSnapshot.metrics?.layers ?? []).map((layer: AnyRecord) => [String(layer.id), layer]),
  );
  return (expectedSnapshot.metrics?.layers ?? []).flatMap((expected: AnyRecord) => {
    const observed = observedLayers.get(String(expected.id));
    const expectedTransform = expected.content?.transform;
    const observedTransform = observed?.content?.transform;
    if (!observed || expectedTransform === observedTransform) return [];
    return [
      {
        layerId: expected.id,
        layerName: expected.name,
        expectedTransform,
        observedTransform,
        identityNormalizedEquivalent:
          normalizeIdentityTransformForSemanticComparison(expectedTransform) ===
          normalizeIdentityTransformForSemanticComparison(observedTransform),
      },
    ];
  });
}

async function waitMs(ms: number) {
  await new Promise((resolve) => setTimeout(resolve, Math.max(0, ms)));
}

/**
 * Run runtime + import diagnostics for a freshly Studio-exported ordinary-layer graphic.
 * The report deliberately distinguishes API execution, runtime geometry, and human visual review.
 */
export async function runRuntimeRoundTripProbe(
  options: RuntimeRoundTripOptions,
): Promise<AnyRecord> {
  const startedAt = new Date().toISOString();
  const zipBytes = await fs.readFile(options.exportedZipPath);
  const runtimeBytes = await fs.readFile(options.expectedRuntimeBundlePath);
  const runtimeHash = sha(runtimeBytes);
  if (runtimeHash !== options.expectedRuntimeBundleSha256)
    throw new Error(
      `Expected runtime bundle hash ${options.expectedRuntimeBundleSha256}, found ${runtimeHash}.`,
    );
  const editableMasterBytes = await fs.readFile(options.editableMasterPath);
  const editableMasterHash = sha(editableMasterBytes);

  const archive = await JSZip.loadAsync(zipBytes, { checkCRC32: true });
  const fileEntries = Object.entries(archive.files).filter(([, entry]) => !entry.dir);
  const manifestEntries = fileEntries.filter(([name]) => /\.ograf\.json$/i.test(name));
  if (manifestEntries.length !== 1)
    throw new Error(`Expected exactly one *.ograf.json manifest, found ${manifestEntries.length}.`);
  const manifestEntry = manifestEntries[0]!;
  const [manifestPath, manifestFile] = manifestEntry;
  const manifest = JSON.parse(await manifestFile.async('string'));
  if (typeof manifest.main !== 'string' || !manifest.main)
    throw new Error('Exported manifest has no valid main entry path.');
  const manifestDirectory = path.posix.dirname(manifestPath.replaceAll('\\', '/'));
  const declaredMainPath = path.posix.normalize(
    path.posix.join(manifestDirectory, manifest.main.replaceAll('\\', '/')),
  );
  if (
    declaredMainPath === '..' ||
    declaredMainPath.startsWith('../') ||
    path.posix.isAbsolute(declaredMainPath)
  )
    throw new Error(`Manifest main path escapes the package root: ${manifest.main}`);
  const mainEntry = fileEntries.find(([name]) => name.replaceAll('\\', '/') === declaredMainPath);
  if (!mainEntry)
    throw new Error(`Exported ZIP is missing manifest main entry: ${declaredMainPath}`);
  const [mainPath, mainFile] = mainEntry;
  const mainText = await mainFile.async('string');
  const embeddedRuntimeText = new TextDecoder().decode(runtimeBytes);
  const runtimeEmbeddedExactly = mainText.startsWith(embeddedRuntimeText);
  if (!runtimeEmbeddedExactly)
    throw new Error(
      'The exported main.js does not begin with the exact fresh runtime bundle bytes.',
    );

  const resourceFiles: Array<{ path: string; mime: string; base64: string }> = [];
  const resourceHashes: Array<{ path: string; bytes: number; sha256: string }> = [];
  for (const [entryPath, entry] of fileEntries) {
    if (entryPath === mainPath || entryPath === manifestPath) continue;
    const bytes = await entry.async('uint8array');
    const mime = mimeForPath(entryPath);
    resourceFiles.push({
      path: entryPath.replaceAll('\\', '/'),
      mime,
      base64: Buffer.from(bytes).toString('base64'),
    });
    resourceHashes.push({ path: entryPath, bytes: bytes.byteLength, sha256: sha(bytes) });
  }

  const composition = mainComposition(options.nativeProject);
  const trueLifecycleEnd = getTotalFrames(composition as Composition);
  assertTransparentEndpointFrames(
    options.expectedTransparentPhases,
    options.lifecycleFrames,
    trueLifecycleEnd,
  );
  const originalDescriptor = compileDescriptor(
    structuredClone(composition) as unknown as Composition,
  );
  const sourcePayload = exportedManifestDefaults(manifest.schema, composition.dataFields?.length);
  const alternate =
    options.updatePayload ?? findDistinctValidUpdateCase(options.dataCases, sourcePayload)?.payload;
  const updatePayload = alternate ?? structuredClone(sourcePayload);
  const updateName =
    options.updateName ??
    options.dataCases?.find((item) => item.payload === alternate)?.name ??
    'complete-update-payload';
  // GraphicElement.#applyData shallow-merges update roots over #lastData. Keep the
  // raw patch for the real action and opacity target selection; derive expected
  // bound values from the state the runtime should hold after applying it.
  const expectedAfterUpdate = mergeRuntimeUpdateRoots(sourcePayload, updatePayload);
  const frameRate = originalDescriptor.frameRate;
  if (originalDescriptor.collections?.length) {
    throw new Error(
      'Runtime collection host mapping requires its focused probe; this artifact probe measures ordinary descriptor layers only.',
    );
  }
  const nativeLayerNames = Object.fromEntries(
    composition.layers.map((layer: AnyRecord) => [layer.id, layer.name]),
  );
  const frameToMs = (frame: number) => (frame / frameRate) * 1000;
  const captureFrames = [...new Set([0, ...options.lifecycleFrames, options.holdFrame])].sort(
    (a, b) => a - b,
  );
  const outputDirectory = await fs.realpath(options.outputDirectory);
  const artifacts: AnyRecord[] = [];
  const runtimeResults: AnyRecord = {
    realtime: { status: 'not-run', samples: [] },
    nonRealtime: { status: 'not-run', samples: [] },
  };
  const imported: AnyRecord = { status: 'not-run' };
  const page = await options.context.newPage();
  let forceClosePage = false;

  try {
    runtimeResults.captureTransparencySelfTest = await verifyTransparentCaptureBrowserContract(
      options.context,
    );
    await page.setViewportSize({
      width: Math.max(1920, originalDescriptor.width),
      height: Math.max(1080, originalDescriptor.height),
    });
    // Keep this page isolated from the editor and MCP bridge; runtime modules are self-contained.
    await page.addInitScript({ content: 'globalThis.__name = (target) => target;' });
    await page.goto('about:blank');
    const resourceTransfer = resourceFiles;
    const runtimePage = await page.evaluate(
      async ({
        mainText,
        resources,
        startData,
        frameRateValue,
        holdFrameValue,
        tagNameValue,
        nativeLayerNamesValue,
      }: any) => {
        document.body.style.margin = '0';
        document.body.style.overflow = 'hidden';
        const objectUrls: string[] = [];
        const resourceMap: Record<string, string> = {};
        for (const resource of resources) {
          const raw = atob(resource.base64);
          const bytes = new Uint8Array(raw.length);
          for (let index = 0; index < raw.length; index += 1) bytes[index] = raw.charCodeAt(index);
          const url = URL.createObjectURL(new Blob([bytes], { type: resource.mime }));
          objectUrls.push(url);
          resourceMap[resource.path] = url;
        }
        const mainBlob = new Blob([mainText], { type: 'text/javascript' });
        const mainUrl = URL.createObjectURL(mainBlob);
        objectUrls.push(mainUrl);
        (globalThis as any).__ografPackageResourceUrls = { [mainUrl]: resourceMap };
        const exported = await import(/* @vite-ignore */ mainUrl);
        const Graphic = exported.default;
        if (typeof Graphic !== 'function' || !Graphic.descriptor)
          throw new Error(
            'Package main.js did not default-export a descriptor-bound Graphic class.',
          );
        const tag = tagNameValue;
        customElements.define(tag, Graphic);
        const element = document.createElement(tag) as any;
        element.dataset.ografRoundtrip = 'true';
        element.style.position = 'absolute';
        element.style.left = '0';
        element.style.top = '0';
        document.body.append(element);
        await document.fonts.ready;
        const expectedResourcePaths = resources.map((item: any) => item.path);
        const descriptor = Graphic.descriptor;
        const layerHosts = [...(element.shadowRoot?.children ?? [])].filter(
          (child: any) => child instanceof HTMLElement && child.style.position === 'absolute',
        );
        if (layerHosts.length !== descriptor.layers.length) {
          throw new Error('Runtime DOM host count does not match ordinary descriptor layers.');
        }
        descriptor.layers.forEach((layer: any, index: number) => {
          const host = layerHosts[index] as HTMLElement | undefined;
          if (!host) return;
          host.dataset.ografProbeLayerId = String(layer.id);
          host.dataset.ografProbeLayerName = String(nativeLayerNamesValue[layer.id] ?? '');
        });
        const mappedLayerIds = layerHosts.map((host: any) => host.dataset.ografProbeLayerId);
        if (
          mappedLayerIds.length !== descriptor.layers.length ||
          descriptor.layers.some(
            (layer: any, index: number) => mappedLayerIds[index] !== String(layer.id),
          )
        )
          throw new Error('Runtime DOM host mapping does not match descriptor layer order.');
        const characteristics = {
          resolution: { width: descriptor.width, height: descriptor.height },
          frameRate: frameRateValue,
          accessToPublicInternet: false,
        };
        return {
          objectUrls,
          mainUrl,
          tag,
          descriptor,
          characteristics,
          expectedResourcePaths,
          startData,
          holdFrameValue,
          mappedLayerIds,
        };
      },
      {
        mainText,
        resources: resourceTransfer,
        startData: sourcePayload,
        frameRateValue: frameRate,
        holdFrameValue: options.holdFrame,
        tagNameValue: `ograf-roundtrip-${randomUUID().replaceAll('-', '')}`,
        nativeLayerNamesValue: nativeLayerNames,
      },
    );

    const captureRuntime = async (
      mode: 'realtime' | 'non-realtime',
      label: string,
      frame: number,
      extra: AnyRecord = {},
    ) => {
      const filename = `${safeName(mode)}-${safeName(label)}-frame-${frame}.png`;
      const locator = page.locator('[data-ograf-roundtrip="true"]');
      const readMetrics = () =>
        page.evaluate(() => {
          const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as HTMLElement & {
            shadowRoot?: ShadowRoot;
          };
          if (!graphic) return null;
          const rangeFor = (node: Node) => {
            const range = document.createRange();
            range.selectNodeContents(node);
            const rect = range.getBoundingClientRect();
            return {
              x: rect.x,
              y: rect.y,
              width: rect.width,
              height: rect.height,
              right: rect.right,
              bottom: rect.bottom,
            };
          };
          return {
            browserPerformanceMs: performance.now(),
            captureBackgrounds: {
              documentBody: getComputedStyle(document.body).backgroundColor,
              graphicHost: getComputedStyle(graphic).backgroundColor,
            },
            graphic: (() => {
              const r = graphic.getBoundingClientRect();
              return {
                x: r.x,
                y: r.y,
                width: r.width,
                height: r.height,
                right: r.right,
                bottom: r.bottom,
              };
            })(),
            layers: [
              ...(graphic.shadowRoot?.querySelectorAll('[data-ograf-probe-layer-id]') ?? []),
            ].map((element: any) => {
              const r = element.getBoundingClientRect();
              const content = [...element.children].find(
                (child: any) => child.getAttribute('data-ograf-runtime-auxiliary') !== 'true',
              ) as HTMLElement | undefined;
              const contentStyle = content ? getComputedStyle(content) : null;
              const textNodeRanges: any[] = [];
              if (content) {
                const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
                while (walker.nextNode()) {
                  const node = walker.currentNode;
                  if (node.textContent?.length) {
                    textNodeRanges.push({ text: node.textContent, bounds: rangeFor(node) });
                  }
                }
              }
              return {
                id: element.dataset.ografProbeLayerId,
                name: element.dataset.ografProbeLayerName,
                bounds: {
                  x: r.x,
                  y: r.y,
                  width: r.width,
                  height: r.height,
                  right: r.right,
                  bottom: r.bottom,
                },
                opacity: getComputedStyle(element).opacity,
                display: getComputedStyle(element).display,
                visibility: getComputedStyle(element).visibility,
                clipPath: getComputedStyle(element).clipPath,
                maskImage: getComputedStyle(element).maskImage,
                text: element.textContent?.trim() ?? '',
                textRange: rangeFor(element),
                content:
                  content && contentStyle
                    ? {
                        opacity: contentStyle.opacity,
                        inlineOpacity: content.style.opacity,
                        display: contentStyle.display,
                        visibility: contentStyle.visibility,
                        transform: contentStyle.transform,
                        clipPath: contentStyle.clipPath,
                        overflow: contentStyle.overflow,
                        color: contentStyle.color,
                        backgroundColor: contentStyle.backgroundColor,
                        backgroundImage: contentStyle.backgroundImage,
                        // Ordinary content only: exclude host mask-source auxiliary siblings.
                        svgPathFills: [...content.querySelectorAll('path')].map(
                          (pathElement) => getComputedStyle(pathElement).fill,
                        ),
                        fontFamily: contentStyle.fontFamily,
                        fontSize: contentStyle.fontSize,
                        fontWeight: contentStyle.fontWeight,
                        lineHeight: contentStyle.lineHeight,
                        appliedFontSize: content.dataset.ografAppliedFontSize ?? null,
                        fitRatio: content.dataset.ografFitRatio ?? null,
                        fitDegenerate: content.dataset.ografFitDegenerate ?? null,
                        textNodeRanges,
                      }
                    : null,
              };
            }),
          };
        });
      const metricsBeforeScreenshot = await readMetrics();
      const screenshotStartedAtHostMs = performance.now();
      const screenshotBytes = await locator.screenshot({ timeout: 20000, omitBackground: true });
      const screenshotFinishedAtHostMs = performance.now();
      const metrics = await readMetrics();
      const {
        width,
        height,
        totalPixelCount,
        transparentPixelCount,
        opaquePixelCount,
        partialPixelCount,
      } = await inspectPngAlpha(page, screenshotBytes);
      const pngAlpha = {
        width,
        height,
        totalPixelCount,
        transparentPixelCount,
        opaquePixelCount,
        partialPixelCount,
      };
      await fs.writeFile(path.join(outputDirectory, filename), screenshotBytes, { flag: 'wx' });
      const bytes = await fs.readFile(path.join(outputDirectory, filename));
      artifacts.push({
        path: filename,
        sha256: sha(bytes),
        bytes: bytes.length,
        mode,
        frame,
        requestedTimestampFrame: extra.requestedTimestampFrame ?? frame,
        requestedTimestampMs: extra.requestedTimestampMs ?? frameToMs(frame),
        compositionFrame: extra.compositionFrame ?? frame,
        label,
      });
      return {
        path: filename,
        sha256: sha(bytes),
        frame,
        requestedTimestampMs: frameToMs(frame),
        capturedAt: new Date().toISOString(),
        pngAlpha,
        mode,
        label,
        metrics,
        metricsBeforeScreenshot,
        screenshotTiming: {
          startedAtHostMs: screenshotStartedAtHostMs,
          finishedAtHostMs: screenshotFinishedAtHostMs,
          elapsedMs: screenshotFinishedAtHostMs - screenshotStartedAtHostMs,
          scope:
            'DOM states bracket raster capture; text ranges are layout bounds, not decoded ink.',
        },
        ...extra,
      };
    };

    // Realtime path: actual package entry module and actual load/play/update/stop methods.
    const realtime = await page.evaluate(
      async ({ startData, characteristics }: any) => {
        const element = document.querySelector('[data-ograf-roundtrip="true"]') as any;
        const load = await element.load({
          data: startData,
          renderType: 'realtime',
          renderCharacteristics: characteristics,
        });
        return { load };
      },
      { startData: sourcePayload, characteristics: runtimePage.characteristics },
    );
    assertRuntimeStatus(realtime.load, 'realtime load');
    runtimeResults.realtime.status = 'executed-review-required';
    runtimeResults.realtime.load = realtime.load;
    const observerArm = await page.evaluate(() => {
      const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as HTMLElement & {
        shadowRoot?: ShadowRoot;
      };
      const layers = [
        ...(graphic?.shadowRoot?.querySelectorAll('[data-ograf-probe-layer-id]') ?? []),
      ] as HTMLElement[];
      if (!graphic?.shadowRoot || layers.length === 0)
        throw new Error('Read-only style observer could not resolve mapped runtime layer hosts.');
      const cap = 512;
      const observer: any = {
        cap,
        records: [],
        droppedObservations: 0,
        phase: 'armed-before-playAction',
        events: [],
        droppedEvents: 0,
        startedAtPerformanceMs: performance.now(),
        stoppedAtPerformanceMs: null,
        rafId: null,
        running: true,
      };
      observer.mapping = layers.map((host) => ({
        id: host.dataset.ografProbeLayerId,
        name: host.dataset.ografProbeLayerName,
      }));
      observer.markPhase = (phase: string) => {
        observer.phase = phase;
        if (observer.events.length < 32)
          observer.events.push({ phase, browserPerformanceMs: performance.now() });
        else observer.droppedEvents += 1;
      };
      observer.stop = () => {
        if (!observer.running) return;
        observer.running = false;
        observer.stoppedAtPerformanceMs = performance.now();
        if (observer.rafId !== null) cancelAnimationFrame(observer.rafId);
        observer.rafId = null;
      };
      const sample = (now: number) => {
        if (!observer.running) return;
        if (observer.records.length >= cap) {
          observer.droppedObservations += 1;
          observer.rafId = requestAnimationFrame(sample);
          return;
        }
        const observedAtBrowserMs = performance.now();
        const layersState = layers.map((host) => {
          const content = [...host.children].find(
            (child: any) => child.getAttribute('data-ograf-runtime-auxiliary') !== 'true',
          ) as HTMLElement | undefined;
          const hostStyle = getComputedStyle(host);
          const contentStyle = content ? getComputedStyle(content) : null;
          const rect = host.getBoundingClientRect();
          return {
            id: host.dataset.ografProbeLayerId,
            name: host.dataset.ografProbeLayerName,
            host: {
              opacity: hostStyle.opacity,
              inlineOpacity: host.style.opacity,
              transform: hostStyle.transform,
              inlineTransform: host.style.transform,
              clipPath: hostStyle.clipPath,
              inlineClipPath: host.style.clipPath,
              display: hostStyle.display,
              visibility: hostStyle.visibility,
              bounds: { x: rect.x, y: rect.y, width: rect.width, height: rect.height },
            },
            content:
              content && contentStyle
                ? {
                    opacity: contentStyle.opacity,
                    inlineOpacity: content.style.opacity,
                    transform: contentStyle.transform,
                    inlineTransform: content.style.transform,
                    clipPath: contentStyle.clipPath,
                    inlineClipPath: content.style.clipPath,
                    display: contentStyle.display,
                    visibility: contentStyle.visibility,
                  }
                : null,
          };
        });
        const finishedSamplingAtBrowserMs = performance.now();
        observer.records.push({
          rafTimestampMs: now,
          browserPerformanceMs: observedAtBrowserMs,
          finishedSamplingAtBrowserMs,
          elapsedSinceObserverStartMs: observedAtBrowserMs - observer.startedAtPerformanceMs,
          phase: observer.phase,
          layers: layersState,
        });
        observer.rafId = requestAnimationFrame(sample);
      };
      (globalThis as any).__ografRealtimeStyleObserver = observer;
      observer.rafId = requestAnimationFrame(sample);
      return {
        cap,
        startedAtPerformanceMs: observer.startedAtPerformanceMs,
        mapping: layers.map((host) => ({
          id: host.dataset.ografProbeLayerId,
          name: host.dataset.ografProbeLayerName,
        })),
        mappedLayerIds: layers.map((host) => host.dataset.ografProbeLayerId),
      };
    });
    assertObserverMapping(runtimePage.mappedLayerIds, observerArm.mappedLayerIds);
    runtimeResults.realtime.styleObserver = {
      status: 'sampling',
      contract:
        'Each rendered DOM observation separately records the requestAnimationFrame callback timestamp, browser performance.now() at DOM-read start and finish; no runtime frame/step/loop clock is exposed or inferred.',
      publicRuntimeFrameClock: 'not-exposed',
      cap: observerArm.cap,
      startedAtPerformanceMs: observerArm.startedAtPerformanceMs,
      mapping: observerArm.mapping,
    };
    const realtimePlay = await page.evaluate(() => {
      const element = document.querySelector('[data-ograf-roundtrip="true"]') as any;
      const observer = (globalThis as any).__ografRealtimeStyleObserver;
      if (!observer?.running) throw new Error('Read-only style observer was not armed.');
      const playStartedAtPerformanceMs = performance.now();
      observer.markPhase('playAction-invoking');
      const issuedAtPerformanceMs = performance.now();
      const playPromise = element.playAction({}).then((result: any) => {
        observer.markPhase('playAction-completed');
        return { result, completedAtPerformanceMs: performance.now() };
      });
      (globalThis as any).__ografRealtimePlayPromise = playPromise;
      observer.markPhase('playAction-transition');
      return { playStartedAtPerformanceMs, issuedAtPerformanceMs };
    });
    const realtimePlayHostEpoch = performance.now();
    runtimeResults.realtime.playTiming = {
      browserPerformanceStartedAtMs: realtimePlay.playStartedAtPerformanceMs,
      issuedAtBrowserPerformanceMs: realtimePlay.issuedAtPerformanceMs,
      hostObservedAtMs: realtimePlayHostEpoch,
    };
    const inFrames = captureFrames
      .filter((frame) => frame <= options.holdFrame)
      .sort((a, b) => a - b);
    for (const frame of inFrames) {
      const targetMs = frameToMs(frame);
      await waitMs(targetMs - (performance.now() - realtimePlayHostEpoch));
      runtimeResults.realtime.samples.push(
        await captureRuntime(
          'realtime',
          frame === options.holdFrame ? 'default-hold-before-update' : 'in-lifecycle',
          frame,
          {
            elapsedSincePlayStartedMs: performance.now() - realtimePlayHostEpoch,
            targetTimestampMs: targetMs,
          },
        ),
      );
    }
    const play = await page.evaluate(
      async () => await (globalThis as any).__ografRealtimePlayPromise,
    );
    assertRuntimeStatus(play.result, 'realtime playAction');
    runtimeResults.realtime.play = play.result;
    runtimeResults.realtime.playTiming.completedAtBrowserPerformanceMs =
      play.completedAtPerformanceMs;
    runtimeResults.realtime.playTiming.completedAtHostMs = performance.now();
    if (options.runtimeCases) {
      const ajv = new Ajv({ allErrors: true, strict: false });
      addFormats(ajv);
      const validate = ajv.compile(manifest.schema);
      runtimeResults.realtime.declaredCases = await runDeclaredRuntimeCases(
        page,
        options.runtimeCases,
        sourcePayload,
        (data) => validate(data) === true,
      );
      forceClosePage = runtimeResults.realtime.declaredCases.unsafeToContinue;
      // Persist raw failed expectations before continuing legacy diagnostics.
      await fs.writeFile(
        path.join(outputDirectory, 'declared-runtime-cases-report.json'),
        `${JSON.stringify(runtimeResults.realtime.declaredCases, null, 2)}\n`,
        { flag: 'wx' },
      );
      if (runtimeResults.realtime.declaredCases.unsafeToContinue) {
        forceClosePage = true;
        throw new Error(
          'Declared runtime action timed out/rejected; trace retained; owned page will close without further diagnostics.',
        );
      }
      const reset = await page.evaluate(async (data: any) => {
        const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as any;
        return graphic.updateAction({ data, skipAnimation: true });
      }, sourcePayload);
      assertRuntimeStatus(reset, 'runtime matrix restore default roots');
    }
    const updated = await page.evaluate(
      async ({ data }: any) => {
        const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as any;
        const observer = (globalThis as any).__ografRealtimeStyleObserver;
        observer.markPhase('updateAction-invoking');
        const issuedAtPerformanceMs = performance.now();
        const pending = graphic.updateAction({ data, skipAnimation: false });
        observer.markPhase('updateAction-transition');
        const result = await pending;
        const completedAtPerformanceMs = performance.now();
        observer.markPhase('updateAction-completed');
        return { result, issuedAtPerformanceMs, completedAtPerformanceMs };
      },
      { data: updatePayload },
    );
    assertRuntimeStatus(updated.result, 'realtime updateAction');
    runtimeResults.realtime.update = {
      status: updated.result,
      issuedAtBrowserPerformanceMs: updated.issuedAtPerformanceMs,
      completedAtBrowserPerformanceMs: updated.completedAtPerformanceMs,
      payloadName: updateName,
      payload: updatePayload,
      payloadMerge:
        'omitted roots are retained from current runtime data; supplied roots replace prior roots',
      expectedAfterUpdate,
    };
    runtimeResults.realtime.samples.push(
      await captureRuntime('realtime', 'updated-hold', options.holdFrame, {
        elapsedSincePlayStartedMs: performance.now() - realtimePlayHostEpoch,
      }),
    );
    // Exercise concurrent updates with the actual supplied root packets; no GDD-validity claim is inferred.
    const overlapCases = (options.dataCases ?? [])
      .filter((item) => item.expectedSchema === 'valid' && item.payload !== updatePayload)
      .slice(0, 1);
    if (overlapCases.length) {
      const secondCase = overlapCases[0]!;
      const overlap = await page.evaluate(
        async ({ first, second }: any) => {
          const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as any;
          const observer = (globalThis as any).__ografRealtimeStyleObserver;
          observer.markPhase('rapid-overlap-updateAction-issuing');
          const issuedAt = performance.now();
          const one = graphic
            .updateAction({ data: first, skipAnimation: false })
            .then((result: any) => {
              observer.markPhase('rapid-overlap-first-completed');
              return { result, completedAt: performance.now() };
            });
          const two = graphic
            .updateAction({ data: second, skipAnimation: false })
            .then((result: any) => {
              observer.markPhase('rapid-overlap-second-completed');
              return { result, completedAt: performance.now() };
            });
          observer.markPhase('rapid-overlap-updateAction-in-flight');
          return {
            issuedAt,
            first: await one,
            second: await two,
            elapsedMs: performance.now() - issuedAt,
          };
        },
        { first: updatePayload, second: secondCase.payload },
      );
      assertRuntimeStatus(overlap.first.result, 'overlap updateAction first');
      assertRuntimeStatus(overlap.second.result, 'overlap updateAction second');
      runtimeResults.realtime.rapidOverlap = {
        firstPayload: updatePayload,
        secondPayloadName: secondCase.name,
        secondPayload: secondCase.payload,
        payloadMerge:
          'supplied roots replace prior roots; these action packets are not asserted GDD-valid',
        ...overlap,
      };
      runtimeResults.realtime.samples.push(
        await captureRuntime('realtime', 'rapid-overlap-settled', options.holdFrame, {
          overlap: true,
        }),
      );
    } else {
      runtimeResults.realtime.rapidOverlap = {
        status: 'not-exercised',
        reason: 'No second, distinct, schema-valid complete data case was supplied.',
      };
    }
    const stopHostEpoch = performance.now();
    const stopIssue = await page.evaluate(() => {
      const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as any;
      const observer = (globalThis as any).__ografRealtimeStyleObserver;
      observer.markPhase('stopAction-invoking');
      const issuedAtPerformanceMs = performance.now();
      (globalThis as any).__ografRealtimeStopPromise = graphic
        .stopAction({})
        .then((result: any) => {
          observer.markPhase('stopAction-completed');
          return { result, completedAtPerformanceMs: performance.now() };
        });
      observer.markPhase('stopAction-transition');
      return { issuedAtPerformanceMs };
    });
    const outFrames = captureFrames
      .filter((frame) => frame > options.holdFrame)
      .sort((a, b) => a - b);
    for (const frame of outFrames) {
      const targetMs = frameToMs(frame - options.holdFrame);
      await waitMs(targetMs - (performance.now() - stopHostEpoch));
      runtimeResults.realtime.samples.push(
        await captureRuntime('realtime', 'out-lifecycle', frame, {
          elapsedSinceStopStartedMs: performance.now() - stopHostEpoch,
          targetTimestampMs: targetMs,
        }),
      );
    }
    const stopped = await page.evaluate(
      async () => await (globalThis as any).__ografRealtimeStopPromise,
    );
    assertRuntimeStatus(stopped.result, 'realtime stopAction');
    runtimeResults.realtime.stop = stopped.result;
    runtimeResults.realtime.stopTiming = {
      issuedAtBrowserPerformanceMs: stopIssue.issuedAtPerformanceMs,
      completedAtBrowserPerformanceMs: stopped.completedAtPerformanceMs,
      elapsedWallMs: performance.now() - stopHostEpoch,
    };
    runtimeResults.realtime.samples.push(
      await captureRuntime('realtime', 'exit-settled', captureFrames.at(-1) ?? options.holdFrame),
    );
    const observerResult = await page.evaluate(() => {
      const observer = (globalThis as any).__ografRealtimeStyleObserver;
      if (!observer) throw new Error('Read-only style observer disappeared before cleanup.');
      observer.markPhase('exit-settled-screenshot-complete');
      observer.stop();
      return {
        status: observer.droppedObservations > 0 ? 'complete-truncated-at-cap' : 'complete',
        cap: observer.cap,
        count: observer.records.length,
        droppedObservations: observer.droppedObservations,
        droppedEvents: observer.droppedEvents,
        startedAtPerformanceMs: observer.startedAtPerformanceMs,
        stoppedAtPerformanceMs: observer.stoppedAtPerformanceMs,
        mapping: observer.mapping,
        events: observer.events,
        observations: observer.records,
      };
    });
    runtimeResults.realtime.styleObserver = {
      ...runtimeResults.realtime.styleObserver,
      ...normalizeObserverResult(observerResult),
    };

    // Non-realtime path: use the same exported graphic instance and public scheduling/seek API.
    // Stop only after the update transition settles; all frame labels remain requested timestamps,
    // not a claim that the runtime exposes its actual playout cursor.
    const lifecycleEndFrame = Math.max(options.holdFrame, ...options.lifecycleFrames);
    const preHoldFrame = Math.max(
      0,
      ...options.lifecycleFrames.filter((frame) => frame < options.holdFrame),
    );
    const outCandidates = options.lifecycleFrames.filter(
      (frame) => frame > options.holdFrame && frame < lifecycleEndFrame,
    );
    const desiredMidOut = options.holdFrame + (lifecycleEndFrame - options.holdFrame) * 0.75;
    const midOutFrame = outCandidates.length
      ? outCandidates.reduce((best, frame) =>
          Math.abs(frame - desiredMidOut) < Math.abs(best - desiredMidOut) ? frame : best,
        )
      : options.holdFrame;
    const updateTransitionFrames = originalDescriptor.updateTransitionFrames ?? 0;
    const nonRealtimePlan = buildNonRealtimeProbePlan(
      {
        start: Math.min(0, ...options.lifecycleFrames),
        preHold: preHoldFrame < options.holdFrame ? preHoldFrame : options.holdFrame - 1,
        hold: options.holdFrame,
        midOut: midOutFrame,
        end: lifecycleEndFrame,
      },
      updateTransitionFrames,
    );
    const scheduledActions = nonRealtimePlan.schedule.map((item) => ({
      timestamp: frameToMs(item.frame),
      action:
        item.action === 'playAction'
          ? { type: 'playAction', params: {} }
          : item.action === 'updateAction'
            ? { type: 'updateAction', params: { data: updatePayload, skipAnimation: false } }
            : { type: 'stopAction', params: {} },
    }));
    const nonRealtimeSetup = await page.evaluate(
      async ({ startData, characteristics, schedule }: any) => {
        const element = document.querySelector('[data-ograf-roundtrip="true"]') as any;
        const load = await element.load({
          data: startData,
          renderType: 'non-realtime',
          renderCharacteristics: characteristics,
        });
        if (!load || load.statusCode !== 200)
          throw new Error(`non-realtime load failed: ${JSON.stringify(load)}`);
        const scheduled = await element.setActionsSchedule({ schedule });
        if (!scheduled || scheduled.statusCode !== 200)
          throw new Error(`setActionsSchedule failed: ${JSON.stringify(scheduled)}`);
        return { load, scheduled };
      },
      {
        startData: sourcePayload,
        characteristics: runtimePage.characteristics,
        schedule: scheduledActions,
      },
    );
    runtimeResults.nonRealtime.status = 'executed-review-required';
    runtimeResults.nonRealtime.load = nonRealtimeSetup.load;
    runtimeResults.nonRealtime.scheduleStatus = nonRealtimeSetup.scheduled;
    runtimeResults.nonRealtime.plan = nonRealtimePlan;
    runtimeResults.nonRealtime.schedule = nonRealtimePlan.schedule.map((item) => ({
      ...item,
      timestampMs: frameToMs(item.frame),
      payloadMerge:
        item.action === 'updateAction'
          ? 'omitted roots are retained from current runtime data; supplied roots replace prior roots'
          : undefined,
      payloadName: item.action === 'updateAction' ? updateName : undefined,
    }));
    const initialExpectedText = expectedBoundText(originalDescriptor, sourcePayload);
    const updatedExpectedText = expectedBoundText(originalDescriptor, expectedAfterUpdate);
    const changedBoundTextCount = updatedExpectedText.filter((updated) =>
      initialExpectedText.some(
        (initial) => initial.layerId === updated.layerId && initial.text !== updated.text,
      ),
    ).length;
    const initialExpectedFills = boundFillExpectations(originalDescriptor, sourcePayload);
    const updatedExpectedFills = boundFillExpectations(originalDescriptor, expectedAfterUpdate);
    const changedSolidFillCount = updatedExpectedFills.filter(
      (updated) =>
        updated.measurable &&
        initialExpectedFills.some(
          (initial) =>
            initial.layerId === updated.layerId &&
            initial.measurable &&
            initial.expectedColor !== updated.expectedColor,
        ),
    ).length;
    const unsupportedBindings = unsupportedChangedBindings(
      originalDescriptor,
      sourcePayload,
      expectedAfterUpdate,
    );
    const nonRealtimePaintAssertions: AnyRecord[] = [];
    const nonRealtimeAssertions: AnyRecord[] = [];
    const scheduledOpacityAssertions: AnyRecord[] = [];
    const expectedOpacityLayerIds = scheduledOpacityLayerIds(originalDescriptor, updatePayload);
    const nonRealtimeSnapshots = new Map<string, AnyRecord>();
    const plannedSamples = [...nonRealtimePlan.samples, ...nonRealtimePlan.backwardRepeat];
    for (const sample of plannedSamples) {
      const result = await page.evaluate(
        async ({ timestamp }: any) => {
          const element = document.querySelector('[data-ograf-roundtrip="true"]') as any;
          const status = await element.goToTime({ timestamp });
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
          return status;
        },
        { timestamp: frameToMs(sample.timestampFrame) },
      );
      const seekStatusPassed = result?.statusCode === 200;
      if (!seekStatusPassed) {
        nonRealtimeAssertions.push({
          phase: sample.phase,
          timestampFrame: sample.timestampFrame,
          status: 'failed',
          failure: `goToTime returned ${JSON.stringify(result)} instead of statusCode 200.`,
        });
        continue;
      }
      const snapshot = await captureRuntime('non-realtime', sample.phase, sample.compositionFrame, {
        seekStatus: result,
        requestedTimestampFrame: sample.timestampFrame,
        requestedTimestampMs: frameToMs(sample.timestampFrame),
        compositionFrame: sample.compositionFrame,
        timestampSemantics:
          'requested deterministic seek timestamp; runtime frame cursor is not exposed',
        expectedData: sample.expectedData,
      });
      runtimeResults.nonRealtime.samples.push(snapshot);
      scheduledOpacityAssertions.push({
        phase: sample.phase,
        timestampFrame: sample.timestampFrame,
        ...auditScheduledContentOpacity(
          snapshot.metrics,
          sample.timestampFrame >= options.holdFrame &&
            sample.timestampFrame <
              options.holdFrame + (originalDescriptor.updateTransitionFrames ?? 0)
            ? expectedOpacityLayerIds
            : [],
        ),
      });
      nonRealtimeSnapshots.set(sample.phase, snapshot);
      const expected =
        sample.expectedData === 'updated' ? updatedExpectedText : initialExpectedText;
      const paintAudit = auditBoundFills(
        sample.expectedData === 'updated' ? updatedExpectedFills : initialExpectedFills,
        snapshot.metrics,
      );
      nonRealtimePaintAssertions.push({
        phase: sample.phase,
        expectedData: sample.expectedData,
        ...paintAudit,
      });
      const actualById = new Map(
        (snapshot.metrics?.layers ?? []).map((layer: AnyRecord) => [layer.id, layer.text]),
      );
      const mismatches = expected.flatMap(({ layerId, text }) =>
        actualById.get(layerId) === text
          ? []
          : [{ layerId, expectedText: text, actualText: actualById.get(layerId) ?? null }],
      );
      nonRealtimeAssertions.push({
        phase: sample.phase,
        timestampFrame: sample.timestampFrame,
        compositionFrame: sample.compositionFrame,
        expectedData: sample.expectedData,
        checkedBoundTextCount: expected.length,
        status: mismatches.length === 0 ? 'pass' : 'fail',
        mismatches,
      });
    }
    const opacityFailures = scheduledOpacityAssertions.filter(
      (check) => check.status === 'fail' || check.status === 'not-measurable',
    );
    runtimeResults.nonRealtime.scheduledOpacityAssertions = {
      status: opacityFailures.length ? 'fail' : 'pass',
      checks: scheduledOpacityAssertions,
      failures: opacityFailures,
      scope:
        'Native scheduled numeric inline opacity must agree with browser computed content opacity; no realtime timing or raster claim.',
    };
    const backwardPairs = buildBackwardRepeatPairs(nonRealtimePlan);
    const semanticRepeatChecks = backwardPairs.map(([expectedPhase, observedPhase]) => {
      const expectedSnapshot = nonRealtimeSnapshots.get(expectedPhase);
      const observedSnapshot = nonRealtimeSnapshots.get(observedPhase);
      return {
        expectedPhase,
        observedPhase,
        semanticDomEquality:
          expectedSnapshot !== undefined && observedSnapshot !== undefined
            ? semanticDomState(expectedSnapshot) === semanticDomState(observedSnapshot)
            : false,
        rawTransformDifferences:
          expectedSnapshot !== undefined && observedSnapshot !== undefined
            ? rawTransformDifferences(expectedSnapshot, observedSnapshot)
            : [],
      };
    });
    const assertionFailures = nonRealtimeAssertions.filter(
      (assertion) => assertion.status !== 'pass',
    );
    const repeatFailures = semanticRepeatChecks.filter((check) => !check.semanticDomEquality);
    runtimeResults.nonRealtime.backwardRepeat = {
      checks: semanticRepeatChecks,
      status: repeatFailures.length === 0 ? 'pass' : 'fail',
      equalityAsserted: true,
      comparisonScope:
        'semantic DOM layer state; transform normalization equates only none and exact numeric identity matrix/matrix3d values. Raw transform spellings remain in snapshots and rawTransformDifferences; no tolerance is applied. Screenshot byte identity is reported separately and not asserted',
    };
    runtimeResults.nonRealtime.boundDataAssertions = {
      status: boundUpdateStatus({
        changedTextCount: changedBoundTextCount,
        changedFillCount: changedSolidFillCount,
        textFailures: assertionFailures.length,
        paintFailures: nonRealtimePaintAssertions.flatMap((check) => check.failures).length,
        repeatFailures: repeatFailures.length,
        unsupportedCount: unsupportedBindings.length,
      }),
      changedSolidFillCount,
      unsupportedChangedBindings: unsupportedBindings,
      solidFillAssertions: nonRealtimePaintAssertions,
      paintScope:
        'Exact computed backgroundColor and backgroundImage=none on bound rectangle/ellipse six-digit solid fills, or every observed ordinary-content SVG path fill on solid path elements, across initial, updated and backward samples. Nonempty SVG observations are required; auxiliary mask-source siblings are excluded. This checks fill properties, not slice count, geometry, masks, effects or painted pixels. DOM paint does not establish raster/reference fidelity; other changed targets fail closed; no-op payloads do not prove a visual change.',
      initialBoundTextCount: initialExpectedText.length,
      updatedBoundTextCount: updatedExpectedText.length,
      changedBoundTextCount,
      assertionCount: nonRealtimeAssertions.length,
      failures: assertionFailures,
      repeatFailures,
      assertions: nonRealtimeAssertions,
      scope:
        'Initial bound text uses the complete initial payload. Updated bound text uses the state expected after the raw update packet is shallow-merged at the root level; this does not validate the raw packet as a complete GDD payload.',
    };

    // Exercise the editor's actual package importer against the exact archive bytes. This pure API
    // does not overwrite the live project; adopting it into a UI store remains a separately marked gate.
    const importedResult = await importOgrafData(path.basename(options.exportedZipPath), zipBytes);
    const editableMasterBytesAfter = await fs.readFile(options.editableMasterPath);
    const editableMasterHashAfter = sha(editableMasterBytesAfter);
    const importedComposition = mainComposition(importedResult.project as AnyRecord);
    const importedDescriptor = compileDescriptor(
      structuredClone(importedComposition) as unknown as Composition,
    );
    const originalSummary = descriptorSummary(originalDescriptor);
    const importedSummary = descriptorSummary(importedDescriptor);
    imported.status = importedResult.warnings.length
      ? 'imported-with-warnings-review-required'
      : 'imported-review-required';
    imported.mode = importedResult.mode;
    imported.manifestFileName = importedResult.manifestFileName;
    imported.warnings = importedResult.warnings;
    imported.descriptorBefore = originalSummary;
    imported.descriptorAfter = importedSummary;
    imported.comparison = compareSummaries(originalSummary, importedSummary);
    imported.authoringSourceLoss = {
      namesAndAuthoringGroupsGuidesConstraintsMayBeReconstructed: importedResult.warnings.some(
        (warning) => /Layer names and authoring-only groups/i.test(warning),
      ),
      notes:
        'Compiled-descriptor import is an editable reconstruction from playout output. The original .ogs remains the editable authority; import did not overwrite it.',
    };
    imported.liveEditorProjectAdoption = 'not-tested';

    const transparencyAcceptance = options.expectedTransparentPhases
      ? auditTransparentRuntimePngs({
          phases: options.expectedTransparentPhases,
          width: originalDescriptor.width,
          height: originalDescriptor.height,
          samples: [...runtimeResults.nonRealtime.samples, ...runtimeResults.realtime.samples],
        })
      : { status: 'not-requested' };
    const report = {
      schemaVersion: 'ograf-native-runtime-roundtrip/v1',
      status: 'ROUNDTRIP_PARTIAL',
      startedAt,
      finishedAt: new Date().toISOString(),
      package: {
        path: path.basename(options.exportedZipPath),
        sha256: sha(zipBytes),
        bytes: zipBytes.length,
        manifestName: manifest.name,
        manifestMain: manifest.main,
        archiveMainPath: mainPath,
        manifestPath,
        runtimeBundle: {
          path: path.basename(options.expectedRuntimeBundlePath),
          expectedSha256: options.expectedRuntimeBundleSha256,
          actualSha256: runtimeHash,
          bytes: runtimeBytes.length,
          embeddedAsExactPrefix: runtimeEmbeddedExactly,
        },
        resourceCount: resourceFiles.length,
        resources: resourceHashes,
      },
      editableMaster: {
        path: path.basename(options.editableMasterPath),
        bytes: editableMasterBytes.length,
        sha256Before: editableMasterHash,
        sha256After: editableMasterHashAfter,
        unchangedDuringProbe: editableMasterHash === editableMasterHashAfter,
      },
      timeline: {
        frameRate,
        holdFrame: options.holdFrame,
        lifecycleFrames: captureFrames,
        frameToTimestampMs: 'frame / frameRate * 1000',
      },
      payloads: {
        initial: sourcePayload,
        updateName,
        update: updatePayload,
        updateSemantics:
          'raw runtime update packet; the runtime replaces supplied root values and retains omitted roots',
        expectedAfterUpdate,
      },
      transparencyAcceptance,
      runtime: runtimeResults,
      editorImportRoundTrip: imported,
      gates: {
        declaredRuntimeCases: runtimeResults.realtime.declaredCases?.status ?? 'not-declared',
        packageRuntime: runtimeEmbeddedExactly ? 'exact-runtime-bytes-observed' : 'fail',
        wholeOutputTransparency: transparencyAcceptance.status,
        realtime:
          runtimeResults.realtime.stop?.statusCode === 200
            ? 'methods-executed-review-required'
            : 'fail',
        nonRealtime:
          runtimeResults.nonRealtime.boundDataAssertions?.status === 'fail' ||
          runtimeResults.nonRealtime.scheduledOpacityAssertions?.status !== 'pass'
            ? 'fail'
            : runtimeResults.nonRealtime.boundDataAssertions?.status === 'pass'
              ? 'seek-schedule-bound-data-opacity-and-backward-assertions-passed-review-required'
              : 'fail',
        editorImport: importedResult.project
          ? 'pure-import-and-recompile-observed-review-required'
          : 'fail',
        liveEditorAdoption: 'not-tested',
        visual: 'human-review-required',
        rasterParity: 'not-asserted',
        productionApproval: 'not-granted-by-this-probe',
      },
      artifacts,
      scope: [
        'The runtime was imported from the exact Studio-exported ZIP main.js and its packaged resources were mapped to Blob URLs using the documented __ografPackageResourceUrls contract.',
        'Runtime methods were called with the public Graphic API and complete root data objects.',
        'The editor importer ran through importOgrafData on the exact exported ZIP bytes; imported project compilation used the production compileDescriptor function.',
        'Realtime capture times are wall-clock observations. Non-realtime frame labels are requested deterministic seek timestamps; they do not claim an observed runtime frame cursor or frame-accurate playout certification.',
        'Realtime style observations are requestAnimationFrame browserPerformanceMs samples of rendered host/content DOM properties; public Graphic exposes no live runtime frame/step/loop clock, and planned screenshot frame labels remain requested schedule labels.',
        'The read-only realtime style observer is capped at 512 retained observations and 32 action events; any overflow is reported explicitly, and the observer is stopped after exit-settled capture plus in finally cleanup.',
        'The helper leaves the original .ogs and .ograf.zip untouched and does not mutate the editor project store.',
        'DOM host labels map ordinary descriptor layer order/IDs to names from the editable master solely for diagnostics; names are not recovered from the exported descriptor. Runtime collections require their focused host-mapping probe.',
      ],
    };
    const reportPath = path.join(outputDirectory, 'runtime-roundtrip-report.json');
    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
    return report;
  } finally {
    await closeRuntimeProbePage(page, forceClosePage);
  }
}

function mimeForPath(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  return (
    (
      {
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif': 'image/gif',
        '.webp': 'image/webp',
        '.svg': 'image/svg+xml',
        '.mp4': 'video/mp4',
        '.webm': 'video/webm',
        '.mp3': 'audio/mpeg',
        '.wav': 'audio/wav',
        '.ogg': 'audio/ogg',
        '.ttf': 'font/ttf',
        '.otf': 'font/otf',
        '.woff': 'font/woff',
        '.woff2': 'font/woff2',
        '.css': 'text/css',
      } as Record<string, string>
    )[ext] ?? 'application/octet-stream'
  );
}
