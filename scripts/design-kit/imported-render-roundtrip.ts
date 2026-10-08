/**
 * Paired raster diagnostic for an exported OGraf package and the production-codegen
 * module rebuilt from the editor's real ZIP import result.
 *
 * This does not create a Studio export or certify the reconstructed module. It only
 * compares the module from the exact supplied ZIP with production codegen output.
 */
import fs from 'node:fs/promises';
import path from 'node:path';
import { assertCanonicalChildDirectory, getProjectsRoot } from './project-root';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import JSZip from 'jszip';
import {
  normalizeDescriptorResources,
  type NativeResourceAsset,
} from './semantic-resource-normalizer';
import {
  auditBrowserLayout,
  browserLayoutChecksSchema,
  type BrowserLayoutAuditResult,
  type BrowserLayoutCheck,
} from './browser-layout-audit';

type AnyRecord = Record<string, any>;
type Resource = { path: string; mime: string; base64: string };
import {
  loadVerifiedUiAdoptedProject,
  type UiAdoptedProjectInput,
} from './ui-adopted-project-inputs';

export interface ImportedRenderRoundTripOptions {
  /** Caller-owned Playwright-like browser context. This helper creates/closes only its pages. */
  context: { newPage(): Promise<any> };
  /** Absolute root of the OGraf Studio development checkout under test. */
  sourceRoot: string;
  /** External projects root; required when the actual UI-adopted project is the render source. */
  projectRoot?: string;
  exportedZipPath: string;
  editableMasterPath: string;
  runtimeBundlePath: string;
  expectedRuntimeBundleSha256: string;
  outputDirectory: string;
  /** Exact MCP get_project snapshot retained by the real UI adoption probe. */
  uiAdoptedProject?: UiAdoptedProjectInput;
  /** Complete valid authored payloads, including a case named "default". */
  dataCases: Array<{ name: string; expectedSchema?: string; payload: Record<string, unknown> }>;
  /** Optional post-render DOM rectangle checks; independent from raster parity. */
  browserLayoutChecks?: BrowserLayoutCheck[];
  /** Caller-verified source design digest; direct callers assert this binding. */
  sourceDesignSha256?: string;
  frames?: { start: number; preHold: number; hold: number; midOut: number; end: number };
}

/** Select real scheduled scenarios; missing samples must never be synthesized by the audit. */
export function selectPairedRenderScenarios<T extends { name: string }>(
  cases: readonly T[],
  browserLayoutChecks?: readonly Pick<BrowserLayoutCheck, 'dataCase'>[],
): T[] {
  const baseline = cases.find((item) => item.name === 'default');
  if (!baseline) throw new Error('A valid data case named "default" is required.');
  const updates = cases.filter((item) => item.name !== 'default');
  // Every declared phase needs an actual comparison with this scenario identity.
  const needsBaseline = browserLayoutChecks?.some((check) => check.dataCase === 'default');
  return updates.length ? (needsBaseline ? [baseline, ...updates] : updates) : [baseline];
}

const DEFAULT_FRAMES = { start: 0, preHold: 14, hold: 28, midOut: 40, end: 46 };

/** Attach an independent browser-layout result without changing raster or acceptance state. */
export function attachBrowserLayoutAudit(
  report: AnyRecord,
  checks?: BrowserLayoutCheck[],
): BrowserLayoutAuditResult | null {
  if (checks === undefined) return null;
  const result = auditBrowserLayout(report, checks);
  report.browserLayoutAudit = result;
  if (!report.gates || typeof report.gates !== 'object') report.gates = {};
  report.gates.browserLayout = result.status;
  return result;
}

function sha(bytes: Uint8Array | string): string {
  return createHash('sha256').update(bytes).digest('hex');
}

export function compareNativeResourceDescriptors(
  left: AnyRecord,
  leftAssets: NativeResourceAsset[],
  right: AnyRecord,
  rightAssets: NativeResourceAsset[],
) {
  return compareFullJson(
    normalizeDescriptorResources(left, leftAssets, sha),
    normalizeDescriptorResources(right, rightAssets, sha),
  );
}

export function verifyRuntimePrefix(mainText: string, runtimeText: string): boolean {
  return mainText.startsWith(runtimeText);
}

export function verifyRuntimePrefixBytes(mainBytes: Uint8Array, runtimeBytes: Uint8Array): boolean {
  if (mainBytes.byteLength < runtimeBytes.byteLength) return false;
  for (let index = 0; index < runtimeBytes.byteLength; index += 1)
    if (mainBytes[index] !== runtimeBytes[index]) return false;
  return true;
}

export function stableJson(value: unknown): string {
  const normalize = (item: any): any => {
    if (Array.isArray(item)) return item.map(normalize);
    if (item && typeof item === 'object')
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, normalize(item[key])]),
      );
    return item;
  };
  return JSON.stringify(normalize(value));
}

export function compareFullJson(
  before: unknown,
  after: unknown,
): { equal: boolean; differences: AnyRecord[] } {
  const differences: AnyRecord[] = [];
  const visit = (left: any, right: any, jsonPath: string) => {
    if (stableJson(left) === stableJson(right)) return;
    const leftArray = Array.isArray(left);
    const rightArray = Array.isArray(right);
    if (leftArray || rightArray) {
      if (!leftArray || !rightArray) {
        differences.push({ path: jsonPath, before: left, after: right });
        return;
      }
      if (left.length !== right.length)
        differences.push({ path: `${jsonPath}.length`, before: left.length, after: right.length });
      for (let index = 0; index < Math.max(left.length, right.length); index += 1)
        visit(left[index], right[index], `${jsonPath}[${index}]`);
      return;
    }
    const leftRecord = left !== null && typeof left === 'object';
    const rightRecord = right !== null && typeof right === 'object';
    if (leftRecord || rightRecord) {
      if (!leftRecord || !rightRecord) {
        differences.push({ path: jsonPath, before: left, after: right });
        return;
      }
      const keys = [...new Set([...Object.keys(left), ...Object.keys(right)])].sort();
      for (const key of keys) {
        const childPath = `${jsonPath}.${key}`;
        if (!Object.prototype.hasOwnProperty.call(left, key))
          differences.push({ path: childPath, before: '[missing]', after: right[key] });
        else if (!Object.prototype.hasOwnProperty.call(right, key))
          differences.push({ path: childPath, before: left[key], after: '[missing]' });
        else visit(left[key], right[key], childPath);
      }
      return;
    }
    differences.push({ path: jsonPath, before: left, after: right });
  };
  visit(before, after, '$');
  return { equal: differences.length === 0, differences };
}

export function buildRuntimeSamplePlan(
  frames: { start: number; preHold: number; hold: number; midOut: number; end: number },
  updateTransitionFrames: number,
): Array<{ phase: string; timestampFrame: number; compositionFrame: number }> {
  if (updateTransitionFrames < 0)
    throw new Error('Update transition duration must be nonnegative.');
  if (frames.midOut < frames.hold || frames.end < frames.midOut)
    throw new Error('Composition midOut/end positions must follow the HOLD position.');
  const stopFrame = frames.hold + updateTransitionFrames + 1;
  return [
    { phase: 'IN-start', timestampFrame: frames.start, compositionFrame: frames.start },
    { phase: 'IN-preHOLD', timestampFrame: frames.preHold, compositionFrame: frames.preHold },
    { phase: 'update-start-at-HOLD', timestampFrame: frames.hold, compositionFrame: frames.hold },
    ...(updateTransitionFrames > 1
      ? [
          {
            phase: 'update-midpoint',
            timestampFrame: frames.hold + Math.floor(updateTransitionFrames / 2),
            compositionFrame: frames.hold,
          },
        ]
      : []),
    ...(updateTransitionFrames > 0
      ? [
          {
            phase: 'updated-HOLD-settled',
            timestampFrame: frames.hold + updateTransitionFrames,
            compositionFrame: frames.hold,
          },
        ]
      : []),
    { phase: 'OUT-start', timestampFrame: stopFrame, compositionFrame: frames.hold },
    {
      phase: 'OUT-midpoint',
      timestampFrame: stopFrame + (frames.midOut - frames.hold),
      compositionFrame: frames.midOut,
    },
    {
      phase: 'OUT-end',
      timestampFrame: stopFrame + (frames.end - frames.hold),
      compositionFrame: frames.end,
    },
  ];
}

/** Keep authored scenario labels out of filesystem paths and avoid normalized-name collisions. */
export function pairedRasterFilename(
  index: number,
  name: string,
  side: 'source' | 'imported',
  frame: number,
  phase = '',
): string {
  if (!Number.isInteger(index) || index < 0 || !Number.isFinite(frame) || frame < 0)
    throw new Error('Invalid paired raster index/frame.');
  // Full scenario names stay in the report. Bound the display slug so the current
  // Windows workspace + unique evidence directory + filename fits below MAX_PATH.
  const label = name.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 24) || 'scenario';
  const phaseLabel = phase ? '-' + phase.replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 80) : '';
  return index + '-' + label + '-' + side + '-frame-' + frame + phaseLabel + '.png';
}

/** Create only the pages owned by this diagnostic and roll back a partial pair. */
export async function createOwnedPagePair(context: {
  newPage(): Promise<any>;
}): Promise<[any, any]> {
  let sourcePage: any;
  let importedPage: any;
  try {
    sourcePage = await context.newPage();
    importedPage = await context.newPage();
    return [sourcePage, importedPage];
  } catch (error) {
    await importedPage?.close().catch(() => undefined);
    await sourcePage?.close().catch(() => undefined);
    throw error;
  }
}

function mimeForPath(filePath: string): string {
  const extension = path.posix.extname(filePath).toLowerCase();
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
        '.txt': 'text/plain',
      } as Record<string, string>
    )[extension] ?? 'application/octet-stream'
  );
}

function bytesToBase64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString('base64');
}

function resourcesFromArtifacts(resources: AnyRecord[]): Resource[] {
  return resources.map((resource) => {
    const bytes = resource.base64
      ? Buffer.from(String(resource.data), 'base64')
      : Buffer.from(String(resource.data), 'utf8');
    return {
      path: String(resource.path).replaceAll('\\', '/'),
      mime: resource.mimeType ?? mimeForPath(String(resource.path)),
      base64: bytesToBase64(bytes),
    };
  });
}

function mainComposition(project: AnyRecord): AnyRecord {
  const composition = project.compositions?.find(
    (item: AnyRecord) => item.id === project.mainCompositionId,
  );
  if (!composition)
    throw new Error('Imported mainCompositionId does not resolve to a composition.');
  return composition;
}

function assertStatus(result: AnyRecord, method: string): void {
  if (!result || result.statusCode !== 200)
    throw new Error(`${method} returned ${JSON.stringify(result)} instead of statusCode 200.`);
}

/** Compare decoded RGBA bytes and summarize exact changed pixels and their bounds. */
export function compareRgbaPixels(
  left: Uint8Array,
  right: Uint8Array,
  width: number,
  height: number,
): AnyRecord {
  if (left.length !== right.length || left.length !== width * height * 4)
    throw new Error('Decoded pixel buffers do not match the declared dimensions.');
  let changedPixels = 0;
  let minX = width,
    minY = height,
    maxX = -1,
    maxY = -1;
  let maxChannelDelta = 0;
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const offset = pixel * 4;
    let changed = false;
    for (let channel = 0; channel < 4; channel += 1) {
      const delta = Math.abs(left[offset + channel]! - right[offset + channel]!);
      if (delta) changed = true;
      if (delta > maxChannelDelta) maxChannelDelta = delta;
    }
    if (!changed) continue;
    changedPixels += 1;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  return {
    exactDecodedRgbaEquality: changedPixels === 0,
    decodedPixelCount: width * height,
    changedPixelCount: changedPixels,
    changedPixelFraction: changedPixels / (width * height),
    changedPixelBounds: changedPixels
      ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
      : null,
    maxChannelDelta,
  };
}

export function summarizeAlpha(rgba: Uint8Array, width: number, height: number): AnyRecord {
  if (rgba.length !== width * height * 4)
    throw new Error('RGBA buffer does not fit the declared dimensions.');
  let transparentPixels = 0;
  let partialAlphaPixels = 0;
  let opaquePixels = 0;
  let minX = width,
    minY = height,
    maxX = -1,
    maxY = -1;
  let minPartialX = width,
    minPartialY = height,
    maxPartialX = -1,
    maxPartialY = -1;
  for (let pixel = 0; pixel < width * height; pixel += 1) {
    const alpha = rgba[pixel * 4 + 3]!;
    const x = pixel % width;
    const y = Math.floor(pixel / width);
    if (alpha === 0) {
      transparentPixels += 1;
      continue;
    }
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    if (alpha === 255) opaquePixels += 1;
    else {
      partialAlphaPixels += 1;
      minPartialX = Math.min(minPartialX, x);
      minPartialY = Math.min(minPartialY, y);
      maxPartialX = Math.max(maxPartialX, x);
      maxPartialY = Math.max(maxPartialY, y);
    }
  }
  return {
    transparentPixels,
    partialAlphaPixels,
    opaquePixels,
    nonTransparentBounds:
      opaquePixels + partialAlphaPixels
        ? { x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 }
        : null,
    partialAlphaBounds: partialAlphaPixels
      ? {
          x: minPartialX,
          y: minPartialY,
          width: maxPartialX - minPartialX + 1,
          height: maxPartialY - minPartialY + 1,
        }
      : null,
  };
}

function fullDescriptor(descriptor: AnyRecord): AnyRecord {
  return structuredClone(descriptor);
}

export async function extractZipRuntime(zipBytes: Uint8Array, runtimeBytes: Uint8Array) {
  const archive = await JSZip.loadAsync(zipBytes, { checkCRC32: true });
  const files = Object.entries(archive.files).filter(([, entry]) => !entry.dir);
  const manifests = files.filter(([name]) => /\.ograf\.json$/i.test(name));
  if (manifests.length !== 1)
    throw new Error(`Expected one OGraf manifest; found ${manifests.length}.`);
  const [manifestPath, manifestFile] = manifests[0]!;
  const manifest = JSON.parse(await manifestFile.async('string'));
  if (typeof manifest.main !== 'string' || !manifest.main)
    throw new Error('Package manifest has no main entry.');
  const manifestDir = path.posix.dirname(manifestPath.replaceAll('\\', '/'));
  const mainPath = path.posix.normalize(
    path.posix.join(manifestDir, manifest.main.replaceAll('\\', '/')),
  );
  const mainEntry = files.find(([name]) => name.replaceAll('\\', '/') === mainPath);
  if (!mainEntry) throw new Error(`Package is missing manifest main entry ${mainPath}.`);
  const [actualMainPath, mainEntryData] = mainEntry;
  const mainBytes = await mainEntryData.async('uint8array');
  const mainText = new TextDecoder().decode(mainBytes);
  if (!verifyRuntimePrefixBytes(mainBytes, runtimeBytes))
    throw new Error('Studio ZIP main.js does not embed the exact supplied runtime bytes.');
  const resources: Resource[] = [];
  for (const [entryPath, entry] of files) {
    if (entryPath === actualMainPath || entryPath === manifestPath) continue;
    const bytes = await entry.async('uint8array');
    const normalizedEntryPath = entryPath.replaceAll('\\', '/');
    const resourcePath = path.posix.relative(
      path.posix.dirname(actualMainPath.replaceAll('\\', '/')),
      normalizedEntryPath,
    );
    if (
      path.posix.normalize(
        path.posix.join(path.posix.dirname(actualMainPath.replaceAll('\\', '/')), resourcePath),
      ) !== normalizedEntryPath
    )
      throw new Error(`Package resource path does not resolve to its archive entry: ${entryPath}`);
    resources.push({
      path: resourcePath,
      mime: mimeForPath(resourcePath),
      base64: bytesToBase64(bytes),
    });
  }
  return { archive, manifest, mainPath: actualMainPath, mainText, resources };
}

async function pngToRgba(
  page: any,
  png: Uint8Array,
): Promise<{ width: number; height: number; rgba: Uint8Array }> {
  const base64 = bytesToBase64(png);
  const decoded = await page.evaluate(async (encoded: string) => {
    const binary = atob(encoded);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) throw new Error('Could not create PNG decode canvas.');
    context.drawImage(bitmap, 0, 0);
    const rgba = context.getImageData(0, 0, bitmap.width, bitmap.height).data;
    let output = '';
    const chunk = 0x8000;
    for (let offset = 0; offset < rgba.length; offset += chunk)
      output += String.fromCharCode(
        ...rgba.subarray(offset, Math.min(offset + chunk, rgba.length)),
      );
    return { width: bitmap.width, height: bitmap.height, rgbaBase64: btoa(output) };
  }, base64);
  return {
    width: decoded.width,
    height: decoded.height,
    rgba: Buffer.from(decoded.rgbaBase64, 'base64'),
  };
}

async function mountModule(
  page: any,
  mainText: string,
  resources: Resource[],
  layerNames: Record<string, string>,
  side: string,
  viewport: { width: number; height: number },
) {
  await page.setViewportSize(viewport);
  await page.addInitScript({ content: 'globalThis.__name = (target) => target;' });
  await page.goto('about:blank');
  return await page.evaluate(
    async ({ source, resourceFiles, layerNameMap, tag, sideName }: AnyRecord) => {
      document.body.style.margin = '0';
      document.body.style.overflow = 'hidden';
      const urls: string[] = [];
      const resourceMap: Record<string, string> = {};
      for (const resource of resourceFiles) {
        const binary = atob(resource.base64);
        const bytes = new Uint8Array(binary.length);
        for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
        const url = URL.createObjectURL(new Blob([bytes], { type: resource.mime }));
        urls.push(url);
        resourceMap[resource.path] = url;
      }
      const mainUrl = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));
      urls.push(mainUrl);
      (globalThis as AnyRecord).__ografPackageResourceUrls = { [mainUrl]: resourceMap };
      const imported = await import(/* @vite-ignore */ mainUrl);
      const Graphic = imported.default;
      if (typeof Graphic !== 'function' || !Graphic.descriptor)
        throw new Error(`${sideName} main module has no descriptor-bound Graphic class.`);
      customElements.define(tag, Graphic);
      const element = document.createElement(tag) as HTMLElement & AnyRecord;
      element.dataset.ografProbeSide = sideName;
      element.style.position = 'absolute';
      element.style.left = '0';
      element.style.top = '0';
      document.body.append(element);
      await document.fonts.ready;
      const layerHosts = [...(element.shadowRoot?.children ?? [])].filter(
        (child: any) => child instanceof HTMLElement && child.style.position === 'absolute',
      );
      if (layerHosts.length !== Graphic.descriptor.layers.length)
        throw new Error(`${sideName}: DOM host count differs from descriptor layers.`);
      Graphic.descriptor.layers.forEach((layer: AnyRecord, index: number) => {
        const host = layerHosts[index] as HTMLElement;
        host.dataset.ografProbeLayerId = String(layer.id);
        host.dataset.ografProbeLayerName = String(layerNameMap[layer.id] ?? layer.name ?? '');
      });
      const resourcePathsByUrl = Object.fromEntries(
        Object.entries(resourceMap).map(([resourcePath, url]) => [url, resourcePath]),
      );
      const canonicalizeResourceUrl = (value: any): any => {
        if (Array.isArray(value)) return value.map(canonicalizeResourceUrl);
        if (value && typeof value === 'object')
          return Object.fromEntries(
            Object.entries(value).map(([key, child]) => [key, canonicalizeResourceUrl(child)]),
          );
        return typeof value === 'string' &&
          Object.prototype.hasOwnProperty.call(resourcePathsByUrl, value)
          ? `package-resource:${resourcePathsByUrl[value]}`
          : value;
      };
      return {
        urls,
        descriptor: canonicalizeResourceUrl(Graphic.descriptor),
        characteristics: {
          resolution: { width: Graphic.descriptor.width, height: Graphic.descriptor.height },
          frameRate: Graphic.descriptor.frameRate,
          accessToPublicInternet: false,
        },
      };
    },
    {
      source: mainText,
      resourceFiles: resources,
      layerNameMap: layerNames,
      tag: `ograf-paired-${side}-${randomUUID().replaceAll('-', '')}`,
      sideName: side,
    },
  );
}

async function collectMetrics(page: any): Promise<AnyRecord> {
  return page.evaluate(() => {
    const graphic = document.querySelector('[data-ograf-probe-side]') as HTMLElement & {
      shadowRoot?: ShadowRoot;
    };
    const rect = (element: Element) => {
      const r = element.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height, right: r.right, bottom: r.bottom };
    };
    const rangeBounds = (node: Node) => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const r = range.getBoundingClientRect();
      return { x: r.x, y: r.y, width: r.width, height: r.height };
    };
    if (!graphic) throw new Error('Mounted graphic host is missing.');
    return {
      side: graphic.dataset.ografProbeSide,
      graphic: rect(graphic),
      fontsStatus: document.fonts.status,
      fonts: [...document.fonts].map((font) => ({
        family: font.family,
        weight: font.weight,
        status: font.status,
      })),
      layers: [...(graphic.shadowRoot?.querySelectorAll('[data-ograf-probe-layer-id]') ?? [])].map(
        (host: any) => {
          const hostStyle = getComputedStyle(host);
          const content = [...host.children].find(
            (child: any) => child.getAttribute('data-ograf-runtime-auxiliary') !== 'true',
          ) as HTMLElement | undefined;
          const style = content ? getComputedStyle(content) : null;
          const textRanges: AnyRecord[] = [];
          if (content) {
            const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
            while (walker.nextNode())
              if (walker.currentNode.textContent?.trim())
                textRanges.push({
                  text: walker.currentNode.textContent,
                  bounds: rangeBounds(walker.currentNode),
                });
          }
          return {
            id: host.dataset.ografProbeLayerId,
            name: host.dataset.ografProbeLayerName,
            text: host.textContent?.trim() ?? '',
            bounds: rect(host),
            hostStyle: {
              opacity: hostStyle.opacity,
              display: hostStyle.display,
              visibility: hostStyle.visibility,
              clipPath: hostStyle.clipPath,
              maskImage: hostStyle.maskImage,
              overflow: hostStyle.overflow,
            },
            content:
              content && style
                ? {
                    opacity: style.opacity,
                    display: style.display,
                    visibility: style.visibility,
                    transform: style.transform,
                    clipPath: style.clipPath,
                    overflow: style.overflow,
                    color: style.color,
                    fontFamily: style.fontFamily,
                    fontSize: style.fontSize,
                    fontWeight: style.fontWeight,
                    lineHeight: style.lineHeight,
                    textRanges,
                  }
                : null,
          };
        },
      ),
    };
  });
}

/** Run paired, exact-byte runtime pages against actual public non-realtime APIs. */
export async function runImportedRenderRoundTrip(
  options: ImportedRenderRoundTripOptions,
): Promise<AnyRecord> {
  const startedAt = new Date().toISOString();
  const browserLayoutChecks =
    options.browserLayoutChecks === undefined
      ? undefined
      : browserLayoutChecksSchema.parse(options.browserLayoutChecks);
  if (
    options.sourceDesignSha256 !== undefined &&
    !/^[a-f0-9]{64}$/i.test(options.sourceDesignSha256)
  )
    throw new Error('sourceDesignSha256 must be a 64-character hexadecimal SHA256 digest.');
  const zipBytes = await fs.readFile(options.exportedZipPath);
  const editableMasterBytes = await fs.readFile(options.editableMasterPath);
  const masterHash = sha(editableMasterBytes);
  const editableMaster = JSON.parse(new TextDecoder().decode(editableMasterBytes));
  const runtimeBytes = await fs.readFile(options.runtimeBundlePath);
  const runtimeSha256 = sha(runtimeBytes);
  if (runtimeSha256 !== options.expectedRuntimeBundleSha256)
    throw new Error(
      `Runtime bundle hash mismatch: expected ${options.expectedRuntimeBundleSha256}, got ${runtimeSha256}.`,
    );
  const helperSourcePath = fileURLToPath(import.meta.url);
  const helperSourceSha256 = sha(await fs.readFile(helperSourcePath));
  const runtimeText = new TextDecoder().decode(runtimeBytes);
  const sourceRoot = path.resolve(options.sourceRoot);
  const importModule = await import(
    pathToFileURL(path.join(sourceRoot, 'apps/editor/src/state/importOgraf.ts')).href
  );
  const validationModule = await import(
    pathToFileURL(path.join(sourceRoot, 'packages/validation/src/index.ts')).href
  );
  const codegenModule = await import(
    pathToFileURL(path.join(sourceRoot, 'packages/codegen/src/buildExportArtifacts.ts')).href
  );
  const compilerModule = await import(
    pathToFileURL(path.join(sourceRoot, 'packages/codegen/src/compileDescriptor.ts')).href
  );
  const importOgrafData = importModule.importOgrafData as (
    name: string,
    data: Uint8Array,
  ) => Promise<AnyRecord>;
  const buildExportArtifactsWithRuntime = codegenModule.buildExportArtifactsWithRuntime as (
    project: AnyRecord,
    composition: AnyRecord,
    runtime: string,
  ) => AnyRecord;
  const compileDescriptor = compilerModule.compileDescriptor as (
    composition: AnyRecord,
  ) => AnyRecord;
  const sourcePackage = await extractZipRuntime(zipBytes, runtimeBytes);
  const pureImportResult = await importOgrafData(path.basename(options.exportedZipPath), zipBytes);
  const adoptedInput = options.uiAdoptedProject
    ? await (async () => {
        const projectRoot = options.projectRoot
          ? await fs.realpath(options.projectRoot)
          : await getProjectsRoot(sourceRoot);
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
        return loadVerifiedUiAdoptedProject(
          options.uiAdoptedProject!,
          options.exportedZipPath,
          sha(zipBytes),
          reportsRoot,
        );
      })()
    : null;
  const importedProject = adoptedInput?.project ?? pureImportResult.project;
  const validation = adoptedInput
    ? (validationModule.validateProject as (project: AnyRecord) => AnyRecord)(importedProject)
    : null;
  if (validation && (validation.valid !== true || validation.errors?.length))
    throw new Error(
      `Retained UI-adopted project failed production validateProject: ${JSON.stringify(validation.errors ?? [])}`,
    );
  const composition = mainComposition(importedProject as AnyRecord);
  const sourceDescriptor = compileDescriptor(structuredClone(composition));
  const generated = buildExportArtifactsWithRuntime(importedProject, composition, runtimeText);
  if (!generated.valid)
    throw new Error(`Production codegen rejected imported project: ${generated.errors.join('; ')}`);
  if (!verifyRuntimePrefixBytes(new TextEncoder().encode(generated.mainJs), runtimeBytes))
    throw new Error(
      'Generated imported module does not begin with the exact supplied runtime bytes.',
    );
  const generatedResources = resourcesFromArtifacts(generated.resources as AnyRecord[]);
  const outputDirectory = path.resolve(options.outputDirectory);
  await fs.mkdir(outputDirectory, { recursive: true });
  const frames = options.frames ?? DEFAULT_FRAMES;
  const cases = options.dataCases.filter((item) => item.expectedSchema !== 'invalid');
  if (!cases.some((item) => item.name === 'default'))
    throw new Error('A valid data case named "default" is required.');
  if (!cases.length) throw new Error('At least one valid authored data case is required.');
  if (browserLayoutChecks?.some((check) => !cases.some((item) => item.name === check.dataCase)))
    throw new Error(
      'Every browser layout check must reference a valid data case supplied to the imported-render round-trip.',
    );
  let pageSource: any;
  let pageRebuilt: any;
  const report: AnyRecord = {
    schemaVersion: 1,
    status: 'PARTIAL_REVIEW_REQUIRED',
    startedAt,
    finishedAt: null,
    scope:
      'Actual ZIP importer result recompiled with production codegen and mounted beside the exact package module. Generated imported module is diagnostic only; it is not a Studio export or certification.',
    frameLabels: {
      timestampFrame:
        'Exact goToTime timestamp request in frame-rate units; timestampMs records the public API value.',
      compositionFrame:
        'Nominal sample-plan position, not an observed runtime frame. Scheduled lifecycle timing may differ; use measured DOM poses and decoded pixels for actual behavior.',
      observation:
        'The public runtime response does not return an exact current composition frame. Numeric source-frame acceptance is measured separately through native model APIs.',
    },
    provenance: {
      exportedZipPath: path.resolve(options.exportedZipPath),
      zipSha256: sha(zipBytes),
      editableMasterPath: path.resolve(options.editableMasterPath),
      editableMasterSha256Before: masterHash,
      runtimeBundlePath: path.resolve(options.runtimeBundlePath),
      runtimeBundleSha256: runtimeSha256,
      diagnosticHelperPath: helperSourcePath,
      diagnosticHelperSha256: helperSourceSha256,
      runtimeBytesPrefixVerifiedInStudioZip: true,
      runtimeBytesPrefixVerifiedInGeneratedModule: true,
      importedMode: adoptedInput ? 'ui-adopted-native-project-snapshot' : pureImportResult.mode,
      importWarnings: pureImportResult.warnings,
      pureImportedProjectId: pureImportResult.project.id,
      importedProjectId: importedProject.id,
      mainCompositionId: composition.id,
      adoptedProjectSnapshot: adoptedInput
        ? {
            path: adoptedInput.snapshotPath,
            sha256: adoptedInput.snapshotSha256,
            bytes: adoptedInput.snapshotBytes,
            uiAdoptionReportPath: adoptedInput.adoptionReportPath,
            uiAdoptionReportSha256: adoptedInput.adoptionReportSha256,
            source: 'exact retained MCP get_project result after repeated actual UI Import OGraf',
            validation: {
              valid: validation?.valid === true,
              errors: validation?.errors ?? [],
              warnings: validation?.warnings ?? [],
            },
          }
        : null,
      sourceScopes: {
        studioPackage: 'exact saved ZIP main.js and resources',
        pureImport:
          'current importOgrafData result; comparison reference only when uiAdoptedProject is supplied',
        renderedRebuild: adoptedInput
          ? 'exact retained UI-adopted get_project project validated with production validateProject and recompiled with production codegen'
          : 'pure importOgrafData project recompiled with production codegen',
      },
      importedResourceCount: generatedResources.length,
      originalZipResources: sourcePackage.resources.map(({ path: resourcePath, mime, base64 }) => ({
        path: resourcePath,
        mime,
        bytes: Buffer.from(base64, 'base64').length,
        sha256: sha(Buffer.from(base64, 'base64')),
      })),
      generatedResourcePathsFromProductionCodegen: generatedResources.map(
        ({ path: resourcePath, mime, base64 }) => ({
          path: resourcePath,
          mime,
          bytes: Buffer.from(base64, 'base64').length,
          sha256: sha(Buffer.from(base64, 'base64')),
        }),
      ),
    },
    gates: {
      originalStudioExport: 'source artifact observed',
      importedRecompiledModule:
        'production codegen output observed; not Studio export/certification',
      importedProjectUIAdoption: adoptedInput
        ? 'retained UI-adopted native snapshot verified'
        : 'not tested',
      adoptedProjectValidation: adoptedInput ? 'production validateProject passed' : 'not-run',
      pureImportVsUiAdoption: adoptedInput
        ? 'descriptor and migration semantic comparisons recorded'
        : 'not-run',
      rasterParity: 'pending',
      browserLayout: 'not-declared/not-run',
      alpha: 'pending',
      humanVisualReview: 'required',
    },
    screenshotCapture: {
      omitBackground: true,
      alphaChannelsDecodedAndCompared: true,
      note: 'Both paired element screenshots preserve transparency; PNG RGBA comparisons include alpha.',
    },
    descriptor: {
      pureImportCompile: fullDescriptor(
        compileDescriptor(structuredClone(mainComposition(pureImportResult.project))),
      ),
      importedProjectCompile: fullDescriptor(sourceDescriptor),
      studioPackage: null,
      rebuiltModule: null,
      studioPackageEqualsRebuiltModule: null,
      comparisonScope:
        'all JSON descriptor keys and array entries; the only normalization replaces each exact runtime blob resource URL with its package-relative resource path. Element/layer IDs are not remapped.',
      differences: [],
    },
    resourceComparison: null,
    comparisons: [],
    masterUnchangedAfter: null,
  };
  if (options.sourceDesignSha256 !== undefined)
    report.sourceDesignSha256 = options.sourceDesignSha256.toLowerCase();
  try {
    [pageSource, pageRebuilt] = await createOwnedPagePair(options.context);
    const viewport = {
      width: Math.max(1920, sourceDescriptor.width),
      height: Math.max(1080, sourceDescriptor.height),
    };
    const masterCompositions = editableMaster.compositions as AnyRecord[] | undefined;
    const importedCompositions = importedProject.compositions as AnyRecord[];
    const masterCompositionById = masterCompositions?.find((item) => item.id === composition.id);
    const masterComposition =
      masterCompositionById ??
      (masterCompositions?.length === 1 && importedCompositions.length === 1
        ? masterCompositions[0]
        : undefined);
    if (!masterComposition)
      throw new Error('Cannot unambiguously map imported layers to names in the editable master.');
    report.provenance.layerNameAuthority = {
      source: 'editable .ogs master',
      compositionMapping: masterCompositionById
        ? 'composition id match'
        : 'single-composition positional match; compiled import assigned a new composition id',
      nativeCompositionId: masterComposition.id,
      importedCompositionId: composition.id,
    };
    if (adoptedInput) {
      const pureComposition = mainComposition(pureImportResult.project as AnyRecord);
      const pureDescriptor = compileDescriptor(structuredClone(pureComposition));
      const pureDescriptorComparison = compareNativeResourceDescriptors(
        pureDescriptor,
        pureComposition.assets ?? [],
        sourceDescriptor,
        composition.assets ?? [],
      );
      const adoptionReport = adoptedInput.adoptionReport;
      const actualUiSemantics = adoptionReport.afterRepeatImport?.semantics;
      const expectedMigrationSemantics = adoptionReport.expectedEditorNormalization?.semantics;
      if (!actualUiSemantics || !expectedMigrationSemantics)
        throw new Error(
          'UI adoption report lacks actual and expected migrated semantic snapshots.',
        );
      const expectedMigrationComparison = compareFullJson(
        expectedMigrationSemantics,
        actualUiSemantics,
      );
      report.normalizationComparison = {
        scope:
          'The adoption probe compares pure import, expected projectStore migration and actual UI-adopted production semantics. Known native asset references and root-font license paths resolve to exact resource content hashes because asset IDs regenerate; licenseName and exact license text/BOM differences remain visible. All descriptor properties remain compared; numeric changes are unsuppressed with zero tolerance.',
        pureImportProjectId: pureImportResult.project.id,
        adoptedProjectId: importedProject.id,
        compiledDescriptor: {
          equal: pureDescriptorComparison.equal,
          differences: pureDescriptorComparison.differences,
        },
        expectedMigrationSemantics: {
          equal: expectedMigrationComparison.equal,
          differences: expectedMigrationComparison.differences,
        },
        pureImportSemanticSha256: adoptionReport.pureImport?.semanticSha256 ?? null,
        expectedMigrationSemanticSha256:
          adoptionReport.expectedEditorNormalization?.semanticSha256 ?? null,
        actualUiAdoptedSemanticSha256: adoptionReport.afterRepeatImport?.semanticSha256 ?? null,
      };
      report.gates.pureImportVsUiAdoption = `pure importer vs UI normalized descriptor differences recorded: ${pureDescriptorComparison.differences.length}; actual UI vs expected editor migration ${expectedMigrationComparison.equal ? 'matches' : `differs (${expectedMigrationComparison.differences.length} semantic paths)`}`;
      if (!expectedMigrationComparison.equal)
        throw new Error(
          'Actual UI-adopted semantics differ from the editor migration semantics recorded by the UI adoption probe.',
        );
    }
    const layerNames = Object.fromEntries(
      (masterComposition.layers as AnyRecord[]).map((layer) => [layer.id, layer.name]),
    );
    const mountedSource = await mountModule(
      pageSource,
      sourcePackage.mainText,
      sourcePackage.resources,
      layerNames,
      'source',
      viewport,
    );
    const mountedRebuilt = await mountModule(
      pageRebuilt,
      generated.mainJs,
      generatedResources,
      layerNames,
      'imported',
      viewport,
    );
    report.descriptor.studioPackage = fullDescriptor(mountedSource.descriptor);
    report.descriptor.rebuiltModule = fullDescriptor(mountedRebuilt.descriptor);
    const descriptorComparison = compareFullJson(
      report.descriptor.studioPackage,
      report.descriptor.rebuiltModule,
    );
    report.descriptor.studioPackageEqualsRebuiltModule = descriptorComparison.equal;
    report.descriptor.differences = descriptorComparison.differences;
    const sourceResourceHashes = sourcePackage.resources
      .map((item) => `${item.mime}:${sha(Buffer.from(item.base64, 'base64'))}`)
      .sort();
    const rebuiltResourceHashes = generatedResources
      .map((item) => `${item.mime}:${sha(Buffer.from(item.base64, 'base64'))}`)
      .sort();
    report.resourceComparison = {
      sourceCount: sourceResourceHashes.length,
      rebuiltCount: rebuiltResourceHashes.length,
      exactMimeAndByteHashMultisetPreserved:
        stableJson(sourceResourceHashes) === stableJson(rebuiltResourceHashes),
      pathChanges: sourcePackage.resources
        .map((item) => {
          const hash = sha(Buffer.from(item.base64, 'base64'));
          return {
            sourcePath: item.path,
            matchingRebuiltPaths: generatedResources
              .filter((candidate) => sha(Buffer.from(candidate.base64, 'base64')) === hash)
              .map((candidate) => candidate.path),
          };
        })
        .filter(
          (item) =>
            item.matchingRebuiltPaths.length !== 1 ||
            item.matchingRebuiltPaths[0] !== item.sourcePath,
        ),
    };
    if (
      mountedSource.descriptor.width !== mountedRebuilt.descriptor.width ||
      mountedSource.descriptor.height !== mountedRebuilt.descriptor.height
    )
      throw new Error('Paired runtime modules disagree on canvas dimensions.');
    const scenarios = selectPairedRenderScenarios(cases, browserLayoutChecks);
    const updateTransitionFrames = sourceDescriptor.updateTransitionFrames ?? 0;
    const samplePlan = buildRuntimeSamplePlan(frames, updateTransitionFrames);
    const stopFrame = samplePlan.find((sample) => sample.phase === 'OUT-start')!.timestampFrame;
    report.schedulePlan = scenarios.map((scenario) => ({
      name: scenario.name,
      initialPayloadCase: 'default',
      initialPayload: cases.find((item) => item.name === 'default')!.payload,
      updatePayload: scenario.payload,
      updateAtFrame: frames.hold,
      updateAtTimestampMs: (frames.hold / sourceDescriptor.frameRate) * 1000,
      updateTransitionFrames: sourceDescriptor.updateTransitionFrames ?? 0,
      stopAtTimestampFrame: stopFrame,
      stopAtTimestampMs: (stopFrame / sourceDescriptor.frameRate) * 1000,
      sampledTimeline: samplePlan.map((sample) => ({
        ...sample,
        timestampMs: (sample.timestampFrame / sourceDescriptor.frameRate) * 1000,
      })),
    }));
    for (const [scenarioIndex, scenario] of scenarios.entries()) {
      const defaultCase = cases.find((item) => item.name === 'default')!;
      const rate = sourceDescriptor.frameRate;
      const schedule = [
        { timestamp: 0, action: { type: 'playAction', params: {} } },
        {
          timestamp: (frames.hold / rate) * 1000,
          action: {
            type: 'updateAction',
            params: { data: scenario.payload, skipAnimation: false },
          },
        },
        { timestamp: (stopFrame / rate) * 1000, action: { type: 'stopAction', params: {} } },
      ];
      for (const [side, page] of [
        ['source', pageSource],
        ['imported', pageRebuilt],
      ] as const) {
        const setup = await page.evaluate(
          async ({ startPayload, renderCharacteristics, actions }: AnyRecord) => {
            const element = document.querySelector('[data-ograf-probe-side]') as AnyRecord;
            const load = await element.load({
              data: startPayload,
              renderType: 'non-realtime',
              renderCharacteristics,
            });
            const scheduled = await element.setActionsSchedule({ schedule: actions });
            return { load, scheduled };
          },
          {
            startPayload: defaultCase.payload,
            renderCharacteristics: mountedSource.characteristics,
            actions: schedule,
          },
        );
        assertStatus(setup.load, `${side} ${scenario.name} non-realtime load`);
        assertStatus(setup.scheduled, `${side} ${scenario.name} schedule`);
      }
      for (const samplePlanItem of samplePlan) {
        const { phase, timestampFrame, compositionFrame } = samplePlanItem;
        const timestampMs = (timestampFrame / rate) * 1000;
        const pair: AnyRecord = {
          scenario: scenario.name,
          phase,
          timestampFrame,
          compositionFrame,
          compositionFrameScope: 'nominal-plan-not-observed',
          timestampMs,
          scheduledInitialPayload: defaultCase.payload,
          scheduledUpdatePayload: scenario.payload,
          updateFrame: frames.hold,
          source: null,
          imported: null,
          pixelComparison: null,
        };
        const decoded: AnyRecord = {};
        for (const [side, page] of [
          ['source', pageSource],
          ['imported', pageRebuilt],
        ] as const) {
          const seek = await page.evaluate(
            async (timestamp: number) =>
              await (document.querySelector('[data-ograf-probe-side]') as AnyRecord).goToTime({
                timestamp,
              }),
            timestampMs,
          );
          assertStatus(seek, `${side} goToTime timestamp frame ${timestampFrame} (${phase})`);
          await page.evaluate(
            () =>
              new Promise<void>((resolve) =>
                requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
              ),
          );
          const metrics = await collectMetrics(page);
          const filename = pairedRasterFilename(
            scenarioIndex,
            scenario.name,
            side,
            timestampFrame,
            phase,
          );
          const png = await page
            .locator('[data-ograf-probe-side]')
            .screenshot({ timeout: 30000, omitBackground: true });
          await fs.writeFile(path.join(outputDirectory, filename), png, { flag: 'wx' });
          pair[side] = {
            path: filename,
            sha256: sha(png),
            bytes: png.length,
            metrics,
            seekStatus: seek,
          };
          decoded[side] = await pngToRgba(page, png);
          pair[side].alpha = summarizeAlpha(
            decoded[side].rgba,
            decoded[side].width,
            decoded[side].height,
          );
        }
        const left = decoded.source;
        const right = decoded.imported;
        if (left.width !== right.width || left.height !== right.height)
          throw new Error(
            `Paired screenshot dimensions differ at timestamp frame ${timestampFrame} (${phase}).`,
          );
        pair.pixelComparison = compareRgbaPixels(left.rgba, right.rgba, left.width, left.height);
        report.comparisons.push(pair);
      }
    }
    const masterHashAfter = sha(await fs.readFile(options.editableMasterPath));
    report.masterUnchangedAfter = masterHashAfter === masterHash;
    if (!report.masterUnchangedAfter)
      throw new Error('Editable native master changed during read-only comparison.');
    report.finishedAt = new Date().toISOString();
    const allEqual =
      report.comparisons.length > 0 &&
      report.comparisons.every((item: AnyRecord) => item.pixelComparison.exactDecodedRgbaEquality);
    const alphaParity =
      report.comparisons.length > 0 &&
      report.comparisons.every(
        (item: AnyRecord) => stableJson(item.source.alpha) === stableJson(item.imported.alpha),
      );
    const endSamples = report.comparisons.filter((item: AnyRecord) => item.phase === 'OUT-end');
    const endFullyTransparent =
      endSamples.length > 0 &&
      endSamples.every((item: AnyRecord) =>
        [item.source.alpha, item.imported.alpha].every(
          (alpha: AnyRecord) =>
            alpha.transparentPixels === item.pixelComparison.decodedPixelCount &&
            alpha.partialAlphaPixels === 0 &&
            alpha.opaquePixels === 0,
        ),
      );
    report.alphaEvidence = {
      pairedAlphaHistogramParity: alphaParity,
      fullyTransparentAtEverySampledEnd: endFullyTransparent,
      sampledEndCount: endSamples.length,
      gateNote:
        'Transparent end is required for this pilot; visual review remains a separate gate.',
    };
    report.gates.rasterParity = allEqual
      ? 'exact decoded RGBA parity observed for sampled public non-realtime frames'
      : 'decoded RGBA differences observed; human visual review required';
    report.gates.alpha =
      alphaParity && endFullyTransparent
        ? 'paired alpha histograms match and every sampled End is fully transparent'
        : `review required: pairedAlphaHistogramParity=${alphaParity}, fullyTransparentAtEverySampledEnd=${endFullyTransparent}`;
    report.status = allEqual
      ? 'PAIRED_RASTER_EQUAL_SAMPLED_FRAMES'
      : 'PAIRED_RASTER_DIFFERENCES_REVIEW_REQUIRED';
    attachBrowserLayoutAudit(report, browserLayoutChecks);
    const reportPath = path.join(outputDirectory, 'imported-render-roundtrip-report.json');
    await fs.writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' });
    report.reportPath = reportPath;
    return report;
  } catch (error) {
    report.finishedAt = new Date().toISOString();
    report.error =
      error instanceof Error
        ? { name: error.name, message: error.message, stack: error.stack }
        : String(error);
    const masterHashAfter = await fs
      .readFile(options.editableMasterPath)
      .then(sha)
      .catch(() => null);
    report.masterUnchangedAfter = masterHashAfter === masterHash;
    const reportPath = path.join(outputDirectory, 'imported-render-roundtrip-failure.json');
    await fs
      .writeFile(reportPath, `${JSON.stringify(report, null, 2)}\n`, { flag: 'wx' })
      .catch(() => undefined);
    throw error;
  } finally {
    await pageSource?.close().catch(() => undefined);
    await pageRebuilt?.close().catch(() => undefined);
  }
}
