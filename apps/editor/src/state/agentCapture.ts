import { getFontEmbedCSS, toCanvas } from 'html-to-image';
import { hasLoadedProjectFont, projectFontFaceCss, withProjectFonts } from './projectFonts';
import { captureMaskedCanvas } from './maskedCapture';
import {
  assertStudioRendererPluginsAllowed,
  useRendererPluginSettingsStore,
} from './pluginSettingsStore';
import { compileDescriptor, type CompiledLayer } from '@ograf-editor/codegen';
import {
  applyAnimatedPaint,
  applyCompiledClipPaths,
  applyCompiledMasks,
  applyCompiledLayerVisualState,
  applyCompiledAutoLayout,
  applyCompiledMotionPaths,
  applyCompiledModifiers,
  disposeElementContent,
  expandRuntimeCollections,
  isRuntimeCollectionLayerActive,
  renderAnimatedElementAtTime,
  renderElementContent,
  createFullTextLayoutProbe,
  textLayoutFitsBox,
  resolveBoundElement,
  setLottieDeterministicRendering,
  shaderBackingSizeForLayer,
  shaderStrokePaddingForLayer,
  sampleCompiledLayerVisualState,
  RuntimeVisualRules,
  visualRuleLayerVisible,
  waitForElementContentReady,
  compiledLoopElapsedFrames,
  renderPatternAtElapsed,
  compositionHasBackdropBlur,
  setCompositionBackdropRoot,
} from '@ograf-editor/ograf-runtime';
import {
  getLayerTransformAtFrame,
  getCompositionOutputRect,
  getLayerPropertyValueAtFrame,
  getTotalFrames,
  isTransformClippedBy,
  applyElementDataValue,
  type Asset,
  type Composition,
  type Element,
  type FieldValue,
  type Project,
  type TextElement,
  resolveElementAssetReferences,
} from '@ograf-editor/scene-model';

/** Bindings can introduce asset: references after descriptor compilation has resolved the base image. */
export function resolveCaptureElement(
  layer: CompiledLayer,
  data: Record<string, unknown>,
  composition: Composition,
): Element {
  return resolveElementAssetReferences(resolveBoundElement(layer, data), composition.assets);
}

/** Publishes current data-rule state for a capture with no preceding interaction history. */
export function settleCaptureVisualRules(
  layers: readonly CompiledLayer[],
  frameRate: number,
  data: Record<string, unknown>,
): void {
  const rules = new RuntimeVisualRules(layers, frameRate);
  rules.update(data, 0);
  // Capture represents the requested data snapshot, not a simulated field-update animation.
  rules.publish(Number.POSITIVE_INFINITY);
}

/** Shares runtime content sizing and hierarchy transforms before capture or text measurement. */
export function applyCaptureAutoLayout(
  descriptor: ReturnType<typeof compileDescriptor>,
  states: Map<string, ReturnType<typeof sampleCompiledLayerVisualState>>,
  data: Record<string, unknown>,
  rendered: Map<string, HTMLElement>,
  keepVisibleLayerId?: string,
  applyClipsAndMasks = true,
): void {
  applyCompiledAutoLayout(descriptor, states, data, rendered);
  for (const layer of descriptor.layers) {
    const element = rendered.get(layer.id);
    const state = states.get(layer.id);
    if (!element || !state) continue;
    const { transform } = state;
    Object.assign(element.style, {
      width: `${transform.width}px`,
      height: `${transform.height}px`,
      opacity: String(transform.opacity),
      transform: `translate(${transform.x}px, ${transform.y}px) rotate(${transform.rotation}deg)`,
      transformOrigin: `${transform.transformOriginX * 100}% ${transform.transformOriginY * 100}%`,
      display: layer.id === keepVisibleLayerId || visualRuleLayerVisible(layer, data) ? '' : 'none',
    });
  }
  if (applyClipsAndMasks) {
    applyCompiledClipPaths(descriptor, rendered, states);
    applyCompiledMasks(descriptor, rendered, states, data);
  }
}

export function frameTextForMeasurement(
  layer: Composition['layers'][number],
  element: TextElement,
  frame: number,
): TextElement {
  return {
    ...element,
    strokeWidth: getLayerPropertyValueAtFrame(layer, 'strokeWidth', frame),
  };
}

/** Layers needed to compute this text's authored layout and any ancestor hug/flow transforms. */
export function captureMeasurementLayerIds(
  layers: readonly CompiledLayer[],
  targetLayerId: string,
): ReadonlySet<string> {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const target = byId.get(targetLayerId);
  const included = new Set<string>(target ? [targetLayerId] : []);
  if (!target) return included;

  const queue: CompiledLayer[] = [target];
  const queued = new Set<string>([targetLayerId]);
  const enqueue = (layer: CompiledLayer | undefined) => {
    if (!layer || queued.has(layer.id)) return;
    queued.add(layer.id);
    included.add(layer.id);
    queue.push(layer);
  };
  while (queue.length) {
    const layer = queue.shift()!;
    enqueue(layer.layoutParentId ? byId.get(layer.layoutParentId) : undefined);
    enqueue(layer.clipParentId ? byId.get(layer.clipParentId) : undefined);
    if (layer.autoLayout && layer.autoLayout.direction !== 'none') {
      for (const child of layers) if (child.layoutParentId === layer.id) enqueue(child);
    }
  }
  return included;
}

/** Content that must be mounted for a capture; hidden non-text layers stay geometry-only. */
export function captureContentLayerIds(
  layers: readonly CompiledLayer[],
  data: Record<string, unknown>,
): ReadonlySet<string> {
  const byId = new Map(layers.map((layer) => [layer.id, layer]));
  const content = new Set<string>();
  for (const layer of layers) {
    // Rule output is the effective runtime visibility and may explicitly show an authored-hidden layer.
    const visible = visualRuleLayerVisible(layer, data);
    if (visible) {
      content.add(layer.id);
      continue;
    }
    if (layer.element.type !== 'text' || layer.element.autoFit !== 'auto-size') continue;
    const parent = layer.layoutParentId ? byId.get(layer.layoutParentId) : undefined;
    // The shared solver includes hidden children when collapseHidden is false. Their natural
    // text size is needed for deterministic flow geometry, but their pixels remain display:none.
    if (parent?.autoLayout?.direction !== 'none' && parent?.autoLayout?.collapseHidden === false)
      content.add(layer.id);
  }
  return content;
}

export function measuredTextStrokeWidth(content: HTMLElement, fallback: number): number {
  const inline = Number.parseFloat(content.style.webkitTextStrokeWidth || '');
  if (Number.isFinite(inline) && inline >= 0) return inline;
  if (typeof getComputedStyle === 'function') {
    const computed = Number.parseFloat(getComputedStyle(content).webkitTextStrokeWidth || '');
    if (Number.isFinite(computed) && computed >= 0) return computed;
  }
  return Math.max(0, fallback);
}

export interface AgentCaptureRequest {
  target: 'composition' | 'viewport';
  project: Project;
  compositionId?: string;
  frame: number;
  maxDimension: number;
  matte: string;
  dataOverrides?: Record<string, FieldValue>;
}

export interface AgentCaptureResult {
  mimeType: 'image/png';
  data: string;
  width: number;
  height: number;
  originalWidth: number;
  originalHeight: number;
  resolvedFonts: Array<{
    layerId: string;
    layerName: string;
    requestedFamily: string;
    resolvedFamily: string;
    resolution: 'inferred';
  }>;
  runtimeCollections?: Array<{
    id: string;
    name: string;
    receivedCount: number;
    renderedCount: number;
    capacity: number;
    truncated: boolean;
  }>;
}

export interface AgentStripRequest {
  project: Project;
  compositionId?: string;
  frames: number[];
  columns: number;
  maxDimension: number;
  labelFrames: boolean;
  matte: string;
}

export interface AgentStripResult extends AgentCaptureResult {
  frames: number[];
  columns: number;
  rows: number;
  tileWidth: number;
  tileHeight: number;
  compositionWidth: number;
  compositionHeight: number;
}

export interface AgentMeasureTextRequest {
  project: Project;
  compositionId?: string;
  layerId: string;
  text?: string;
  frame: number;
}

export interface AgentMeasureTextResult {
  /** Full completed text layout; entrance visibility/transforms and cursor are excluded. */
  measurementScope: 'full-text-layout';
  layerId: string;
  layerName: string;
  frame: number;
  text: string;
  width: number;
  height: number;
  boxWidth: number;
  boxHeight: number;
  lines: number;
  overflowsParent: boolean;
  /** Distinguishes text-box overflow from intentional direct-parent masking. */
  clippedBy: 'parent' | 'own-box' | null;
  appliedFontSize: number;
  appliedFitRatio: number;
  appliedShrinkRatio: number;
  degenerate: boolean;
  resolvedFont: {
    requestedFamily: string;
    resolvedFamily: string;
    resolution: 'inferred';
  };
  clippedAt: number | null;
}

function compositionFor(project: Project, compositionId?: string): Composition {
  const wanted = compositionId ?? project.mainCompositionId;
  const composition = project.compositions.find((item) => item.id === wanted);
  if (!composition) throw new Error(`Composition not found: ${wanted}`);
  return composition;
}

function captureDimensions(width: number, height: number, maxDimension: number) {
  const scale = Math.min(1, maxDimension / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function matteStyle(
  matte: string,
): Pick<CSSStyleDeclaration, 'backgroundColor' | 'backgroundImage' | 'backgroundSize'> {
  if (matte === 'transparent') {
    return { backgroundColor: 'transparent', backgroundImage: 'none', backgroundSize: 'auto' };
  }
  if (matte === 'checker') {
    return {
      backgroundColor: '#d4d7dc',
      backgroundImage: 'conic-gradient(#aeb3bb 25%, #d4d7dc 0 50%, #aeb3bb 0 75%, #d4d7dc 0)',
      backgroundSize: '32px 32px',
    };
  }
  if (/^#[0-9a-f]{6}$/i.test(matte)) {
    return { backgroundColor: matte, backgroundImage: 'none', backgroundSize: 'auto' };
  }
  throw new Error('matte must be "transparent", "checker", or a #RRGGBB colour.');
}

function splitFontFamilies(fontFamily: string): string[] {
  return fontFamily
    .split(',')
    .map((family) => family.trim().replace(/^(['"])(.*)\1$/, '$2'))
    .filter(Boolean);
}

const GENERIC_FAMILIES = new Set([
  'serif',
  'sans-serif',
  'monospace',
  'cursive',
  'fantasy',
  'system-ui',
  'ui-serif',
  'ui-sans-serif',
  'ui-monospace',
  'ui-rounded',
]);

export async function inferResolvedFamily(element: TextElement): Promise<string> {
  const families = splitFontFamilies(element.fontFamily);
  for (const family of families) {
    if (GENERIC_FAMILIES.has(family.toLowerCase())) return family;
    const escaped = family.replaceAll('\\', '\\\\').replaceAll('"', '\\"');
    // A failed sidecar face from another preview can make check() false even when our
    // embedded face has loaded successfully. Prefer the capture's own registered source.
    if (hasLoadedProjectFont(document, family)) return family;
    // check() alone also returns true for an entirely missing family; require a registered face.
    const registered = [...document.fonts].some(
      (face) =>
        face.status === 'loaded' &&
        splitFontFamilies(face.family)[0]?.toLowerCase() === family.toLowerCase(),
    );
    if (
      registered &&
      document.fonts.check(
        `${element.fontWeight} ${element.fontSize}px "${escaped}"`,
        element.content,
      )
    )
      return family;
    try {
      await new FontFace('__ograf_capture_probe__', `local("${escaped}")`).load();
      return family;
    } catch {
      // Try the next family in the authored fallback stack.
    }
  }
  return families.at(-1) ?? 'sans-serif';
}

async function resolvedFonts(
  composition: Composition,
): Promise<AgentCaptureResult['resolvedFonts']> {
  const textLayers = composition.layers.filter(
    (layer) => layer.isVisible && !layer.isGuide && layer.element.type === 'text',
  );
  return Promise.all(
    textLayers.map(async (layer) => ({
      layerId: layer.id,
      layerName: layer.name,
      requestedFamily: (layer.element as TextElement).fontFamily,
      resolvedFamily: await inferResolvedFamily(layer.element as TextElement),
      resolution: 'inferred' as const,
    })),
  );
}

async function waitForRenderableDom(root: HTMLElement): Promise<void> {
  // A certified package may reference sidecar font URLs that are intentionally unavailable while
  // its module is exercised from a temporary blob URL. Do not let one such pending face block all
  // subsequent editor captures forever; the editor's imported data-URI face is already available.
  await Promise.race([
    document.fonts.ready,
    new Promise<void>((resolve) => window.setTimeout(resolve, 1_000)),
  ]);
  const images = [...root.querySelectorAll('img')];
  await Promise.all(
    images.map((image) => {
      if (image.complete) return Promise.resolve();
      return new Promise<void>((resolve) => {
        image.addEventListener('load', () => resolve(), { once: true });
        image.addEventListener('error', () => resolve(), { once: true });
      });
    }),
  );
  await new Promise<void>((resolve) =>
    requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
  );
}

const captureFrameRenders = new WeakMap<HTMLElement, () => void>();

/** Layout/font settling may enqueue another shader frame; the PNG must use that completed draw. */
export async function settleCaptureContent(root: HTMLElement): Promise<void> {
  await waitForElementContentReady(root);
  await waitForRenderableDom(root);
  // Font/image readiness can change intrinsic layout. Re-evaluate from authored samples so
  // repeated captures never accumulate a previous frame's modifier/path transforms.
  captureFrameRenders.get(root)?.();
  await waitForElementContentReady(root);
}

/** The same frame geometry pipeline used by Studio and exported playback, including hidden sources. */
export function resolveCaptureFrameLayout(
  descriptor: ReturnType<typeof compileDescriptor>,
  frame: number,
  data: Record<string, unknown>,
  elements?: Map<string, HTMLElement>,
): Map<string, ReturnType<typeof sampleCompiledLayerVisualState>> {
  const states = new Map(
    descriptor.layers.map((layer) => {
      const state = sampleCompiledLayerVisualState(
        layer,
        frame,
        compiledLoopElapsedFrames(descriptor, layer, frame),
        data,
      );
      state.isVisible =
        visualRuleLayerVisible(layer, data) && isRuntimeCollectionLayerActive(layer, data);
      return [layer.id, state] as const;
    }),
  );
  const context = { timestampMs: (frame / descriptor.frameRate) * 1000 };
  applyCompiledAutoLayout(descriptor, states, data, elements, context);
  applyCompiledMotionPaths(descriptor, states);
  applyCompiledModifiers(descriptor, states, data, elements, context);
  return states;
}

/** Apply the shared property/loop sample before requesting the exact shader/Lottie timestamp. */
export function renderCaptureElementFrame(
  host: HTMLElement,
  element: Element,
  state: ReturnType<typeof sampleCompiledLayerVisualState>,
  timestampMs: number,
): void {
  setLottieDeterministicRendering(host, true);
  if (state.patternFrame !== undefined) renderPatternAtElapsed(host, state.patternFrame);
  applyAnimatedPaint(host, state.paintTracks, state.paintFrame);
  renderAnimatedElementAtTime(host, element, timestampMs);
  // Capture must use the same complete presentation sample as exported lifecycle playback.
  // Paint-only ticking does not apply native scale/wipe channels to ordinary solid objects.
  applyCompiledLayerVisualState(host, state, timestampMs);
}

function fitPrefixIndex(
  content: HTMLElement,
  text: string,
  width: number,
  height: number,
  strokeWidth = 0,
  scaleX = 1,
  scaleY = 1,
): number {
  const probe = createFullTextLayoutProbe(content, width, height);
  try {
    let lower = 0,
      upper = text.length;
    while (lower < upper) {
      const candidate = Math.ceil((lower + upper) / 2);
      probe.prefix(candidate);
      if (textLayoutFitsBox(probe.measure(), width, height, strokeWidth, scaleX, scaleY))
        lower = candidate;
      else upper = candidate - 1;
    }
    return lower;
  } finally {
    probe.remove();
  }
}

export async function rasterize(
  root: HTMLElement,
  originalWidth: number,
  originalHeight: number,
  maxDimension: number,
  style?: Partial<CSSStyleDeclaration>,
  fontAssets: readonly Asset[] = [],
) {
  const output = captureDimensions(originalWidth, originalHeight, maxDimension);
  const render = root.querySelector(
    '[data-ograf-layer-mask-id], [data-ograf-pattern], [data-ograf-effect-filter]',
  )
    ? captureMaskedCanvas
    : toCanvas;
  const fontEmbedCSS = [await getFontEmbedCSS(root), projectFontFaceCss(fontAssets)]
    .filter(Boolean)
    .join('\n');
  const canvas = await render(root, {
    width: originalWidth,
    height: originalHeight,
    canvasWidth: output.width,
    canvasHeight: output.height,
    pixelRatio: 1,
    cacheBust: true,
    skipAutoScale: true,
    fontEmbedCSS,
    ...(style ? { style } : {}),
  });
  const encoded = canvas.toDataURL('image/png');
  const separator = encoded.indexOf(',');
  if (separator < 0) throw new Error('Browser PNG encoder returned invalid data.');
  return { ...output, data: encoded.slice(separator + 1) };
}

function sequenceFrame(element: Element, frame: number, frameRate: number): number {
  if (element.type !== 'image-sequence' || element.frames.length === 0) return 0;
  const raw = Math.max(0, Math.floor((frame / frameRate) * Math.max(1, element.fps)));
  return element.loop ? raw % element.frames.length : Math.min(raw, element.frames.length - 1);
}

function buildCompositionDom(
  composition: Composition,
  frame: number,
  matte: string,
  dataOverrides?: Record<string, FieldValue>,
  textOverrides?: ReadonlyMap<string, string>,
  renderLayerIds?: ReadonlySet<string>,
  renderContentLayerIds?: ReadonlySet<string>,
): {
  root: HTMLDivElement;
  descriptor: ReturnType<typeof compileDescriptor>;
  rendered: Map<string, HTMLElement>;
  states: Map<string, ReturnType<typeof sampleCompiledLayerVisualState>>;
  elements: Map<string, Element>;
  data: Record<string, unknown>;
} {
  const data = {
    ...Object.fromEntries(composition.dataFields.map((field) => [field.key, field.defaultValue])),
    ...dataOverrides,
  };
  const descriptor = expandRuntimeCollections(compileDescriptor(composition));
  const root = document.createElement('div');
  const output = getCompositionOutputRect(composition);
  Object.assign(root.style, {
    position: 'fixed',
    left: '0',
    top: '0',
    zIndex: '-2147483647',
    width: `${output.width}px`,
    height: `${output.height}px`,
    overflow: 'hidden',
    pointerEvents: 'none',
    ...matteStyle(matte),
  });

  const compositionRoot = document.createElement('div');
  Object.assign(compositionRoot.style, {
    position: 'absolute',
    left: `${-output.x}px`,
    top: `${-output.y}px`,
    width: `${composition.width}px`,
    height: `${composition.height}px`,
    overflow: 'hidden',
    backgroundColor: descriptor.backgroundColor,
    isolation: 'isolate',
  });
  root.appendChild(compositionRoot);
  setCompositionBackdropRoot(compositionRoot, compositionHasBackdropBlur(composition.layers));

  const rendered = new Map<string, HTMLElement>();
  const states = new Map<string, ReturnType<typeof sampleCompiledLayerVisualState>>();
  const elements = new Map<string, Element>();
  const authoredLayerNames = new Map(composition.layers.map((layer) => [layer.id, layer.name]));
  try {
    // Capture has no prior interaction history. Resolve data rules to their settled state at
    // the requested data snapshot; lifecycle/property animation is still sampled at `frame`.
    settleCaptureVisualRules(descriptor.layers, composition.frameRate, data);
    const actualContentLayerIds =
      renderContentLayerIds ?? captureContentLayerIds(descriptor.layers, data);

    for (const layer of descriptor.layers) {
      states.set(
        layer.id,
        sampleCompiledLayerVisualState(
          layer,
          frame,
          compiledLoopElapsedFrames(descriptor, layer, frame),
          data,
        ),
      );
    }
    for (const layer of descriptor.layers) {
      if (
        !isRuntimeCollectionLayerActive(layer, data) ||
        (renderLayerIds && !renderLayerIds.has(layer.id))
      ) {
        continue;
      }
      const state = states.get(layer.id)!;
      const transform = state.transform;
      const layerRoot = document.createElement('div');
      layerRoot.dataset.agentCaptureLayer = 'true';
      layerRoot.dataset.agentCaptureLayerId = layer.id;
      layerRoot.dataset.agentCaptureLayerName =
        authoredLayerNames.get(layer.id) ??
        authoredLayerNames.get(layer.collectionItem?.prototypeLayerId ?? '') ??
        layer.id;
      Object.assign(layerRoot.style, {
        position: 'absolute',
        left: '0',
        top: '0',
        boxSizing: 'border-box',
        width: `${transform.width}px`,
        height: `${transform.height}px`,
        opacity: String(transform.opacity),
        mixBlendMode: layer.blendMode === 'normal' ? '' : layer.blendMode,
        transform: `translate(${transform.x}px, ${transform.y}px) rotate(${transform.rotation}deg)`,
        transformOrigin: `${transform.transformOriginX * 100}% ${transform.transformOriginY * 100}%`,
      });
      let element = resolveCaptureElement(layer, data, composition);
      const textOverride = textOverrides?.get(layer.id);
      if (textOverride !== undefined && element.type === 'text')
        element = applyElementDataValue(element, 'content', textOverride);
      elements.set(layer.id, element);
      compositionRoot.appendChild(layerRoot);
      if (actualContentLayerIds.has(layer.id)) {
        renderElementContent(
          layerRoot,
          element,
          sequenceFrame(element, frame, composition.frameRate),
          {
            frameRate: composition.frameRate,
            rendererPlugins: composition.rendererPlugins,
            chartMarkAnimations: layer.chartMarkAnimations,
            shaderBackingSize: shaderBackingSizeForLayer(layer),
            shaderStrokePadding: shaderStrokePaddingForLayer(layer),
          },
        );
        renderCaptureElementFrame(
          layerRoot,
          element,
          state,
          (frame / composition.frameRate) * 1000,
        );
      }
      rendered.set(layer.id, layerRoot);
    }
    const renderFrame = () => {
      const resolved = resolveCaptureFrameLayout(descriptor, frame, data, rendered);
      states.clear();
      for (const [id, state] of resolved) states.set(id, state);
      for (const layer of descriptor.layers) {
        const host = rendered.get(layer.id),
          state = states.get(layer.id),
          element = elements.get(layer.id);
        if (host && state && element && actualContentLayerIds.has(layer.id))
          renderCaptureElementFrame(host, element, state, (frame / descriptor.frameRate) * 1000);
      }
      applyCompiledClipPaths(descriptor, rendered, states);
      applyCompiledMasks(descriptor, rendered, states, data);
    };
    captureFrameRenders.set(root, renderFrame);
    renderFrame();
    return { root, descriptor, rendered, states, elements, data };
  } catch (error) {
    // Shader compilation/drawing can fail before the detached capture tree is returned.
    // Release every context mounted so far, including the layer that failed to render.
    for (const layer of root.querySelectorAll<HTMLElement>('[data-agent-capture-layer]')) {
      disposeElementContent(layer);
    }
    throw error;
  }
}

async function captureComposition(request: AgentCaptureRequest): Promise<AgentCaptureResult> {
  const composition = compositionFor(request.project, request.compositionId);
  const totalFrames = getTotalFrames(composition);
  if (request.frame > totalFrames) {
    throw new Error(
      `Frame ${request.frame} is beyond the composition's final animated frame ${totalFrames}.`,
    );
  }

  let frameDom = buildCompositionDom(
    composition,
    request.frame,
    request.matte,
    request.dataOverrides,
  );
  let wrapper = frameDom.root;
  document.body.appendChild(wrapper);
  const output = getCompositionOutputRect(composition);

  try {
    await settleCaptureContent(wrapper);
    applyCaptureAutoLayout(frameDom.descriptor, frameDom.states, frameDom.data, frameDom.rendered);
    await settleCaptureContent(wrapper);
    let raster = await rasterize(
      wrapper,
      output.width,
      output.height,
      request.maxDimension,
      { zIndex: 'auto' },
      composition.assets,
    );
    // html-to-image can populate its internal transparent foreignObject/style caches during the
    // first snapshot after an expanded collection's item count changes. Rebuild the immutable DOM
    // once after that warm-up so the returned PNG never contains a partially flattened first pass.
    if (composition.runtimeCollections.length > 0 && request.matte === 'transparent') {
      for (const layer of wrapper.querySelectorAll<HTMLElement>('[data-agent-capture-layer]')) {
        disposeElementContent(layer);
      }
      wrapper.remove();
      frameDom = buildCompositionDom(
        composition,
        request.frame,
        request.matte,
        request.dataOverrides,
      );
      wrapper = frameDom.root;
      document.body.appendChild(wrapper);
      await settleCaptureContent(wrapper);
      applyCaptureAutoLayout(
        frameDom.descriptor,
        frameDom.states,
        frameDom.data,
        frameDom.rendered,
      );
      await settleCaptureContent(wrapper);
      raster = await rasterize(
        wrapper,
        output.width,
        output.height,
        request.maxDimension,
        { zIndex: 'auto' },
        composition.assets,
      );
    }
    return {
      mimeType: 'image/png',
      ...raster,
      originalWidth: output.width,
      originalHeight: output.height,
      resolvedFonts: await resolvedFonts(composition),
      runtimeCollections: composition.runtimeCollections.map((collection) => {
        const field = composition.dataFields.find(
          (candidate) => candidate.id === collection.fieldId,
        );
        const value = field ? (request.dataOverrides?.[field.key] ?? field.defaultValue) : [];
        const receivedCount = Array.isArray(value) ? value.length : 0;
        return {
          id: collection.id,
          name: collection.name,
          receivedCount,
          renderedCount: Math.min(receivedCount, collection.capacity),
          capacity: collection.capacity,
          truncated: receivedCount > collection.capacity,
        };
      }),
    };
  } finally {
    for (const layer of wrapper.querySelectorAll<HTMLElement>('[data-agent-capture-layer]')) {
      disposeElementContent(layer);
    }
    wrapper.remove();
  }
}

async function captureViewport(request: AgentCaptureRequest): Promise<AgentCaptureResult> {
  const root = document.getElementById('root');
  if (!root) throw new Error('Editor root element is unavailable.');
  const originalWidth = window.innerWidth;
  const originalHeight = window.innerHeight;
  await settleCaptureContent(root);
  const composition = compositionFor(request.project, request.compositionId);
  const raster = await rasterize(
    root,
    originalWidth,
    originalHeight,
    request.maxDimension,
    undefined,
    composition.assets,
  );
  return {
    mimeType: 'image/png',
    ...raster,
    originalWidth,
    originalHeight,
    resolvedFonts: await resolvedFonts(compositionFor(request.project, request.compositionId)),
  };
}

function imageFromPngBase64(data: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.addEventListener('load', () => resolve(image), { once: true });
    image.addEventListener(
      'error',
      () => reject(new Error('Could not decode captured PNG tile.')),
      {
        once: true,
      },
    );
    image.src = `data:image/png;base64,${data}`;
  });
}

/** Renders representative frames with the same capture path and composites one labeled PNG. */
export async function renderAgentStripPng(request: AgentStripRequest): Promise<AgentStripResult> {
  const composition = compositionFor(request.project, request.compositionId);
  const totalFrames = getTotalFrames(composition);
  const frames = [...new Set(request.frames)].sort((a, b) => a - b);
  if (frames.length === 0) throw new Error('At least one strip frame is required.');
  if (frames.length > 12) throw new Error('A frame strip supports at most 12 frames.');
  const invalidFrame = frames.find((frame) => frame < 0 || frame > totalFrames);
  if (invalidFrame !== undefined) {
    throw new Error(`Frame ${invalidFrame} is outside the composition range 0–${totalFrames}.`);
  }

  const tiles = [] as AgentCaptureResult[];
  for (const frame of frames) {
    tiles.push(
      await captureAgentPng({
        target: 'composition',
        project: request.project,
        compositionId: composition.id,
        frame,
        maxDimension: request.maxDimension,
        matte: request.matte,
      }),
    );
  }

  const tileWidth = tiles[0]!.width;
  const tileHeight = tiles[0]!.height;
  const columns = Math.max(1, Math.min(request.columns, frames.length));
  const rows = Math.ceil(frames.length / columns);
  const gutter = 8;
  const width = columns * tileWidth + (columns - 1) * gutter;
  const height = rows * tileHeight + (rows - 1) * gutter;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Browser canvas 2D context is unavailable.');
  context.fillStyle = '#15161a';
  context.fillRect(0, 0, width, height);

  for (let index = 0; index < tiles.length; index++) {
    const image = await imageFromPngBase64(tiles[index]!.data);
    const x = (index % columns) * (tileWidth + gutter);
    const y = Math.floor(index / columns) * (tileHeight + gutter);
    context.drawImage(image, x, y, tileWidth, tileHeight);
    if (request.labelFrames) {
      const label = `Frame ${frames[index]}`;
      context.font = '600 13px system-ui, sans-serif';
      const labelWidth = Math.ceil(context.measureText(label).width) + 14;
      context.fillStyle = 'rgba(0, 0, 0, 0.72)';
      context.fillRect(x + 6, y + 6, labelWidth, 24);
      context.fillStyle = '#ffffff';
      context.textBaseline = 'middle';
      context.fillText(label, x + 13, y + 18);
    }
  }

  const encoded = canvas.toDataURL('image/png');
  const separator = encoded.indexOf(',');
  if (separator < 0) throw new Error('Browser PNG encoder returned invalid strip data.');
  return {
    mimeType: 'image/png',
    data: encoded.slice(separator + 1),
    width,
    height,
    originalWidth: width,
    originalHeight: height,
    resolvedFonts: tiles[0]!.resolvedFonts,
    runtimeCollections: tiles[0]!.runtimeCollections,
    frames,
    columns,
    rows,
    tileWidth,
    tileHeight,
    compositionWidth: composition.width,
    compositionHeight: composition.height,
  };
}

/** Text diagnostics accept authored IDs, including collection prototypes and editor-only guides. */
export function compileTextMeasurement(composition: Composition, sourceLayerId: string) {
  const descriptor = expandRuntimeCollections(
    compileDescriptor(composition, { includeGuides: true }),
  );
  const layer =
    descriptor.layers.find((candidate) => candidate.id === sourceLayerId) ??
    descriptor.layers.find(
      (candidate) => candidate.collectionItem?.prototypeLayerId === sourceLayerId,
    );
  if (!layer) throw new Error(`Text layer could not be compiled for measurement: ${sourceLayerId}`);
  return { descriptor, layer };
}

/** Resolve the same default bindings as native capture; explicit operator text clears rich runs. */
export function resolveTextMeasurementElement(
  composition: Composition,
  layerId: string,
  frame: number,
  textOverride?: string,
): TextElement {
  const layer = composition.layers.find((candidate) => candidate.id === layerId);
  if (!layer) throw new Error(`Layer not found: ${layerId}`);
  if (layer.element.type !== 'text') throw new Error(`Layer ${layerId} is not a text layer.`);
  const descriptor = compileDescriptor(composition, { includeGuides: true });
  const compiled =
    descriptor.layers.find((candidate) => candidate.id === layerId) ??
    descriptor.collections
      ?.flatMap((collection) => collection.prototypeLayers)
      .find((candidate) => candidate.id === layerId);
  if (!compiled) throw new Error(`Compiled layer not found: ${layerId}`);
  const defaults = Object.fromEntries(
    composition.dataFields.map((field) => [field.key, field.defaultValue]),
  );
  const bound = resolveCaptureElement(compiled, defaults, composition);
  const resolved =
    textOverride === undefined ? bound : applyElementDataValue(bound, 'content', textOverride);
  if (resolved.type !== 'text') throw new Error(`Layer ${layerId} did not resolve to text.`);
  return frameTextForMeasurement(layer, resolved, frame);
}

/** Measures text with the real browser font and runtime text renderer without touching project state. */
async function measureTextWithRegisteredFonts(
  request: AgentMeasureTextRequest,
): Promise<AgentMeasureTextResult> {
  const composition = compositionFor(request.project, request.compositionId);
  const layer = composition.layers.find((candidate) => candidate.id === request.layerId);
  if (!layer) throw new Error(`Layer not found: ${request.layerId}`);
  if (layer.element.type !== 'text')
    throw new Error(`Layer ${request.layerId} is not a text layer.`);
  const frame = Math.max(0, Math.min(getTotalFrames(composition), Math.round(request.frame)));
  const measurementDescriptor = expandRuntimeCollections(compileDescriptor(composition));
  const renderLayerIds = captureMeasurementLayerIds(measurementDescriptor.layers, layer.id);
  const renderContentLayerIds = new Set(
    measurementDescriptor.layers
      .filter(
        (candidate) =>
          renderLayerIds.has(candidate.id) &&
          candidate.element.type === 'text' &&
          candidate.element.autoFit === 'auto-size',
      )
      .map((candidate) => candidate.id),
  );
  renderContentLayerIds.add(layer.id);
  const frameDom = buildCompositionDom(
    composition,
    frame,
    'transparent',
    undefined,
    request.text === undefined ? undefined : new Map([[layer.id, request.text]]),
    renderLayerIds,
    renderContentLayerIds,
  );
  let host = frameDom.rendered.get(layer.id);
  let element = frameDom.elements.get(layer.id);
  let transform = frameDom.states.get(layer.id)?.transform;
  let standaloneTarget = false;
  if (!host || !element || element.type !== 'text' || !transform) {
    // Keep collection prototypes measurable even when their data currently selects no row.
    element = resolveTextMeasurementElement(composition, layer.id, frame, request.text);
    transform = getLayerTransformAtFrame(layer, frame);
    host = document.createElement('div');
    Object.assign(host.style, {
      position: 'fixed',
      left: '-100000px',
      top: '0',
      width: `${transform.width}px`,
      height: `${transform.height}px`,
      boxSizing: 'border-box',
      pointerEvents: 'none',
    });
    renderElementContent(host, element, frame, { frameRate: composition.frameRate });
    standaloneTarget = true;
  }
  element = frameTextForMeasurement(layer, element as TextElement, frame);
  const text = element.content;
  document.body.appendChild(frameDom.root);
  if (standaloneTarget) document.body.appendChild(host);
  try {
    await settleCaptureContent(standaloneTarget ? host : frameDom.root);
    if (!standaloneTarget) {
      applyCaptureAutoLayout(
        frameDom.descriptor,
        frameDom.states,
        frameDom.data,
        frameDom.rendered,
        layer.id,
        false,
      );
      await settleCaptureContent(frameDom.root);
    }
    const resolvedState = frameDom.states.get(layer.id);
    transform = resolvedState?.transform ?? transform;
    const nativeHost = host.querySelector<HTMLElement>('[data-ograf-shader-base]') ?? host;
    const content = nativeHost.firstElementChild as HTMLElement | null;
    if (!content) throw new Error('Browser text renderer produced no measurable content.');
    const probe = createFullTextLayoutProbe(content, host.clientWidth, host.clientHeight);
    let layout;
    try {
      layout = probe.measure();
    } finally {
      probe.remove();
    }
    const strokeExpansion = measuredTextStrokeWidth(content, element.strokeWidth);
    const scaleX = Number(content.dataset.ografSqueezeScaleX ?? 1);
    const scaleY = Number(content.dataset.ografSqueezeScaleY ?? 1);
    const overflowsParent = !textLayoutFitsBox(
      layout,
      host.clientWidth,
      host.clientHeight,
      strokeExpansion,
      scaleX,
      scaleY,
    );
    const appliedFontSize = Number(content.dataset.ografAppliedFontSize ?? element.fontSize);
    const appliedFitRatio = Number(content.dataset.ografFitRatio ?? 1);
    const appliedShrinkRatio =
      (element.autoFit === 'shrink-to-fit' ? Number(content.dataset.ografShrinkRatio ?? 1) : 1) *
      (resolvedState?.textFit?.scaleY ?? 1);
    const degenerate =
      element.autoFit === 'fit-to-width' || element.autoFit === 'squeeze'
        ? content.dataset.ografFitDegenerate === 'true'
        : content.dataset.ografShrinkDegenerate === 'true';
    const clippingParent = layer.parentId
      ? composition.layers.find(
          (candidate) => candidate.id === layer.parentId && candidate.clipChildren,
        )
      : undefined;
    const parentTransform = clippingParent
      ? (frameDom.states.get(clippingParent.id)?.transform ??
        getLayerTransformAtFrame(clippingParent, frame))
      : undefined;
    const clippedByParent =
      clippingParent && parentTransform ? isTransformClippedBy(transform, parentTransform) : false;
    return {
      measurementScope: 'full-text-layout',
      layerId: layer.id,
      layerName: layer.name,
      frame,
      text,
      width: layout.width + strokeExpansion * scaleX,
      height: layout.height + strokeExpansion * scaleY,
      boxWidth: host.clientWidth,
      boxHeight: host.clientHeight,
      lines: layout.lines,
      overflowsParent,
      clippedBy: overflowsParent ? 'own-box' : clippedByParent ? 'parent' : null,
      appliedFontSize,
      appliedFitRatio,
      appliedShrinkRatio,
      degenerate,
      resolvedFont: {
        requestedFamily: element.fontFamily,
        resolvedFamily: await inferResolvedFamily(element),
        resolution: 'inferred',
      },
      clippedAt: overflowsParent
        ? fitPrefixIndex(
            content,
            text,
            host.clientWidth,
            host.clientHeight,
            strokeExpansion,
            scaleX,
            scaleY,
          )
        : null,
    };
  } finally {
    for (const mounted of frameDom.root.querySelectorAll<HTMLElement>('[data-agent-capture-layer]'))
      disposeElementContent(mounted);
    frameDom.root.remove();
    if (standaloneTarget) {
      disposeElementContent(host);
      host.remove();
    }
  }
}

export async function measureAgentText(
  request: AgentMeasureTextRequest,
): Promise<AgentMeasureTextResult> {
  const composition = compositionFor(request.project, request.compositionId);
  return withProjectFonts(document, composition.assets, () =>
    measureTextWithRegisteredFonts(request),
  );
}

/** Rasterizes the real browser renderer without changing editor state or the authoring revision. */
export async function captureAgentPng(request: AgentCaptureRequest): Promise<AgentCaptureResult> {
  try {
    const composition = compositionFor(request.project, request.compositionId);
    const plugins = compileDescriptor(composition).rendererPlugins ?? [];
    if (plugins.length) {
      await useRendererPluginSettingsStore.getState().initialize();
      assertStudioRendererPluginsAllowed(plugins);
    }
    return await withProjectFonts(document, composition.assets, () =>
      request.target === 'viewport' ? captureViewport(request) : captureComposition(request),
    );
  } catch (cause) {
    if (cause instanceof Error) throw cause;
    if (
      cause &&
      typeof cause === 'object' &&
      'message' in cause &&
      typeof cause.message === 'string'
    )
      throw new Error(cause.message);
    throw new Error(
      'An image could not be decoded for PNG capture. Check the template’s image assets and image URLs.',
    );
  }
}
