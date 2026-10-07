import {
  chartAnimationProgress,
  assertRendererPluginModule,
  normalizeChartAnimation,
  rendererPluginKey,
  validateRendererPluginSnapshot,
  type ChartElement,
  type RendererPluginSnapshot,
} from '@ograf-editor/scene-model';
import { CHART_RENDERED_EVENT } from './chartPresentation';
import type {
  ChartRenderer,
  ChartRendererHostAPI,
  ChartRendererProvider,
} from './chartProviderTypes';

export type RuntimeRendererPluginSnapshot = RendererPluginSnapshot & { moduleUrl?: string };
export type RendererPluginPolicy = (snapshot: RendererPluginSnapshot) => boolean;
export interface ChartRenderOptions {
  frameRate?: number;
  rendererPlugins?: readonly RuntimeRendererPluginSnapshot[] | undefined;
}
declare global {
  // Studio registers its installation policy. Portable exported graphics enforce integrity only.
  var __OGRAF_STUDIO_RENDERER_PLUGIN_POLICY__: RendererPluginPolicy | undefined;
}

interface MountedChart {
  container: HTMLElement;
  canvas: HTMLCanvasElement;
  revision: number;
  element: ChartElement;
  frame: number;
  frameRate: number;
  snapshot: RuntimeRendererPluginSnapshot;
  renderer?: ChartRenderer | undefined;
  disposed: boolean;
  readiness: Promise<void>;
  resolveReadiness(): void;
  error?: Error;
  timeout?: ReturnType<typeof setTimeout> | undefined;
}
const mountedCharts = new WeakMap<HTMLElement, MountedChart>();
const providerModules = new Map<string, Promise<ChartRendererProvider>>();
const PROVIDER_READY_TIMEOUT_MS = 2500;

export function chartAnimationEndFrame(element: ChartElement): number {
  const animation = normalizeChartAnimation(element.animation);
  return animation.type === 'none'
    ? 0
    : animation.delayFrames +
        animation.durationFrames +
        (animation.type === 'grow'
          ? animation.staggerFrames * Math.max(0, element.data.labels.length - 1)
          : 0);
}

/** Check even cached/mounted providers: disabling an installation revokes its further use. */
export function assertRendererPluginPolicy(snapshots: readonly RendererPluginSnapshot[]): void {
  const policy = globalThis.__OGRAF_STUDIO_RENDERER_PLUGIN_POLICY__;
  if (!policy) return;
  for (const snapshot of snapshots) {
    if (!policy(snapshot))
      throw new Error(
        'Renderer plugin "' +
          snapshot.manifest.name +
          '" (' +
          snapshot.manifest.version +
          ') is disabled or not trusted in Studio.',
      );
  }
}

function checkSnapshot(snapshot: RuntimeRendererPluginSnapshot): void {
  const errors = validateRendererPluginSnapshot(snapshot);
  if (errors.length)
    throw new Error('Renderer plugin failed integrity validation: ' + errors.join(' '));
  assertRendererPluginPolicy([snapshot]);
}

function selectedSnapshot(
  element: ChartElement,
  options: ChartRenderOptions,
): RuntimeRendererPluginSnapshot {
  const reference = element.provider;
  if (!reference)
    throw new Error('Choose a chart renderer plugin before creating or playing a chart.');
  const snapshot = options.rendererPlugins?.find(
    (candidate) =>
      candidate.manifest.id === reference.id &&
      candidate.manifest.version === reference.version &&
      candidate.sha256 === reference.sha256,
  );
  if (!snapshot)
    throw new Error(
      'Selected renderer plugin "' +
        reference.id +
        '" (' +
        reference.version +
        ') is missing from this template.',
    );
  const pinned = structuredClone(snapshot);
  checkSnapshot(pinned);
  if (!pinned.manifest.presets.includes(element.preset))
    throw new Error(
      'Renderer plugin "' +
        pinned.manifest.name +
        '" does not support chart type "' +
        element.preset +
        '".',
    );
  return pinned;
}

function providerShape(value: unknown): ChartRendererProvider {
  if (
    !value ||
    typeof value !== 'object' ||
    (value as ChartRendererProvider).apiVersion !== 1 ||
    typeof (value as ChartRendererProvider).create !== 'function'
  ) {
    throw new Error('Renderer plugin must default-export an apiVersion 1 provider with create().');
  }
  return value as ChartRendererProvider;
}

function rendererShape(value: unknown): ChartRenderer {
  if (
    !value ||
    typeof value !== 'object' ||
    !['renderAtFrame', 'update', 'dispose'].every(
      (method) => typeof (value as Record<string, unknown>)[method] === 'function',
    )
  ) {
    throw new Error(
      'Renderer plugin create() must return renderAtFrame(), update(), and dispose().',
    );
  }
  return value as ChartRenderer;
}

async function loadProvider(
  snapshot: RuntimeRendererPluginSnapshot,
): Promise<ChartRendererProvider> {
  checkSnapshot(snapshot);
  const key = rendererPluginKey({
    id: snapshot.manifest.id,
    version: snapshot.manifest.version,
    sha256: snapshot.sha256,
  });
  let module = providerModules.get(key);
  if (!module) {
    module = (async () => {
      await assertRendererPluginModule(snapshot.source);
      // Import the verified pinned bytes rather than trusting a mutable external module URL.
      const moduleUrl =
        typeof window === 'undefined'
          ? 'data:text/javascript;charset=utf-8,' +
            encodeURIComponent(snapshot.source) +
            '#' +
            encodeURIComponent(key)
          : URL.createObjectURL(new Blob([snapshot.source], { type: 'text/javascript' }));
      try {
        assertRendererPluginPolicy([snapshot]);
        const imported = await import(/* @vite-ignore */ moduleUrl);
        assertRendererPluginPolicy([snapshot]);
        return providerShape(imported.default);
      } finally {
        if (moduleUrl.startsWith('blob:')) URL.revokeObjectURL(moduleUrl);
      }
    })();
    providerModules.set(key, module);
    void module.catch(() => {
      if (providerModules.get(key) === module) providerModules.delete(key);
    });
  }
  const provider = await module;
  assertRendererPluginPolicy([snapshot]);
  return provider;
}

function finishReadiness(state: MountedChart): void {
  if (state.timeout !== undefined) clearTimeout(state.timeout);
  state.timeout = undefined;
  state.resolveReadiness();
}

function fail(state: MountedChart, error: unknown): void {
  state.error ??= error instanceof Error ? error : new Error(String(error));
  const renderer = state.renderer;
  state.renderer = undefined;
  try {
    if (renderer) invokeSynchronously(() => renderer.dispose(), 'dispose()');
  } catch {
    /* Preserve the initialization/draw failure. */
  }
  finishReadiness(state);
}

function hostAPI(frameRate: number): ChartRendererHostAPI {
  return Object.freeze({
    apiVersion: 1 as const,
    frameRate,
    chartAnimationProgress,
    normalizeChartAnimation,
    chartAnimationEndFrame,
  });
}

function invokeSynchronously(method: () => unknown, label: string): void {
  const startedAt = performance.now();
  const result = method();
  if (
    result &&
    (typeof result === 'object' || typeof result === 'function') &&
    typeof (result as { then?: unknown }).then === 'function'
  ) {
    // Consume a possible rejection while surfacing the incompatible v1 method contract.
    void Promise.resolve(result).catch(() => {});
    throw new Error('Renderer plugin ' + label + ' must be synchronous.');
  }
  if (performance.now() - startedAt > PROVIDER_READY_TIMEOUT_MS) {
    throw new Error('Renderer plugin ' + label + ' exceeded its 2500 ms deadline.');
  }
}

function renderMounted(state: MountedChart): void {
  if (state.error) throw state.error;
  if (state.disposed || !state.renderer) return;
  assertRendererPluginPolicy([state.snapshot]);
  const renderer = state.renderer;
  invokeSynchronously(() => renderer.renderAtFrame(state.frame), 'renderAtFrame()');
  state.canvas.dataset.ografChartRevision = String(++state.revision);
  if (typeof state.container.dispatchEvent === 'function') {
    const EventConstructor = state.container.ownerDocument.defaultView?.Event ?? Event;
    state.container.dispatchEvent(new EventConstructor(CHART_RENDERED_EVENT, { bubbles: true }));
  }
}

/** Every chart uses an explicitly selected, pinned external renderer. */
export function mountChart(
  container: HTMLElement,
  element: ChartElement,
  options: ChartRenderOptions = {},
): void {
  const snapshot = selectedSnapshot(element, options);
  const host = container.ownerDocument.createElement('div');
  host.style.cssText =
    'position:relative;width:100%;height:100%;overflow:hidden;pointer-events:none';
  const canvas = container.ownerDocument.createElement('canvas');
  canvas.dataset.ografChartCanvas = 'true';
  canvas.style.cssText = 'display:block;width:100%;height:100%';
  host.appendChild(canvas);
  container.appendChild(host);
  let resolveReadiness = () => {};
  const readiness = new Promise<void>((resolve) => {
    resolveReadiness = resolve;
  });
  const state: MountedChart = {
    container,
    canvas,
    revision: 0,
    element: structuredClone(element),
    frame: 0,
    frameRate: Math.max(1, options.frameRate ?? 25),
    snapshot,
    disposed: false,
    readiness,
    resolveReadiness,
  };
  mountedCharts.set(container, state);
  state.timeout = setTimeout(
    () => fail(state, new Error('Renderer plugin did not become ready within 2500 ms.')),
    PROVIDER_READY_TIMEOUT_MS,
  );
  const startedAt = performance.now();
  void loadProvider(snapshot)
    .then(async (provider) => {
      if (state.disposed || state.error) return;
      assertRendererPluginPolicy([snapshot]);
      const initialElement = state.element;
      const renderer = rendererShape(
        await provider.create(canvas, structuredClone(initialElement), hostAPI(state.frameRate)),
      );
      if (state.disposed || state.error) {
        invokeSynchronously(() => renderer.dispose(), 'dispose()');
        return;
      }
      state.renderer = renderer;
      if (performance.now() - startedAt > PROVIDER_READY_TIMEOUT_MS) {
        throw new Error('Renderer plugin did not become ready within 2500 ms.');
      }
      assertRendererPluginPolicy([snapshot]);
      if (initialElement !== state.element)
        invokeSynchronously(() => renderer.update(structuredClone(state.element)), 'update()');
      renderMounted(state);
      finishReadiness(state);
    })
    .catch((error) => fail(state, error));
}

/** Reuse the provider and canvas on data edits, but never cross an identity or clock change. */
export function updateMountedChart(
  container: HTMLElement,
  element: ChartElement,
  options: ChartRenderOptions = {},
): boolean {
  const state = mountedCharts.get(container);
  if (!state || state.disposed) return false;
  // A mounted instance cannot substitute for a missing or modified project snapshot.
  const selected = selectedSnapshot(element, options);
  const previous = state.snapshot;
  if (
    rendererPluginKey({
      id: selected.manifest.id,
      version: selected.manifest.version,
      sha256: selected.sha256,
    }) !==
      rendererPluginKey({
        id: previous.manifest.id,
        version: previous.manifest.version,
        sha256: previous.sha256,
      }) ||
    state.frameRate !== Math.max(1, options.frameRate ?? 25)
  )
    return false;
  assertRendererPluginPolicy([selected]);
  state.element = structuredClone(element);
  try {
    const renderer = state.renderer;
    if (renderer)
      invokeSynchronously(() => renderer.update(structuredClone(state.element)), 'update()');
    renderMounted(state);
  } catch (error) {
    fail(state, error);
    throw state.error;
  }
  return true;
}

export function renderChartAnimationAtFrame(
  container: HTMLElement,
  _element: ChartElement,
  frame: number,
): void {
  const state = mountedCharts.get(container);
  if (!state) return;
  const override = container.dataset.ografChartAnimationFrame;
  state.frame = override === undefined ? frame : Number(override);
  try {
    renderMounted(state);
  } catch (error) {
    fail(state, error);
    throw state.error;
  }
}

export async function waitForChartsReady(root: ParentNode): Promise<void> {
  const entries = [
    mountedCharts.get(root as HTMLElement),
    ...Array.from(root.querySelectorAll?.<HTMLElement>('*') ?? [], (host) =>
      mountedCharts.get(host),
    ),
  ].filter((entry): entry is MountedChart => !!entry);
  await Promise.all(entries.map((entry) => entry.readiness));
  for (const entry of entries) {
    if (entry.error) throw entry.error;
    assertRendererPluginPolicy([entry.snapshot]);
  }
}

export function disposeChart(container: HTMLElement): void {
  const state = mountedCharts.get(container);
  if (!state) return;
  state.disposed = true;
  finishReadiness(state);
  try {
    const renderer = state.renderer;
    if (renderer) invokeSynchronously(() => renderer.dispose(), 'dispose()');
  } finally {
    mountedCharts.delete(container);
    state.renderer = undefined;
  }
}
