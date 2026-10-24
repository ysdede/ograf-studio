import {
  getTickerLayout,
  sampleTickerItemAnimation,
  type Element,
  type TickerElement,
  type TickerItem,
} from '@ograf-editor/scene-model';
import type { ElementContentRenderOptions } from './renderElement';
import { applyLayerEffectsFilter } from './effectCompositing';
import { renderPatternAtElapsed } from './patternRendering';

export interface NativeTickerContent {
  render(host: HTMLElement, element: Element, options: ElementContentRenderOptions): void;
  renderAtTime(
    host: HTMLElement,
    element: Element,
    time: number,
    options: { playing?: boolean },
  ): void;
  ready(host: HTMLElement): Promise<void>;
  dispose(host: HTMLElement): void;
  deterministic?(host: HTMLElement, enabled: boolean): void;
}
interface Cell {
  key: string;
  item: TickerItem;
  signature: string;
  wrapper: HTMLElement;
  content: HTMLElement;
  x: number;
  width: number;
  ready: Promise<void>;
  error?: Error;
  deterministic?: boolean;
  retiring: Map<HTMLElement, Element>;
}
interface TransportMirror {
  target: HTMLElement;
  animation?: Animation;
}
interface MountedTicker {
  host: HTMLElement;
  viewport: HTMLElement;
  track: HTMLElement;
  background?: HTMLElement;
  backgroundSignature?: string;
  element: TickerElement;
  options: ElementContentRenderOptions;
  native: NativeTickerContent;
  cells: Map<string, Cell>;
  width: number;
  height: number;
  period: number;
  offset: number;
  elapsed: number;
  anchorTime: number;
  anchorTravel: number;
  playing: boolean;
  animation?: Animation;
  animationKey?: string;
  mirrors: Set<TransportMirror>;
  observer?: ResizeObserver;
  images: Map<string, { image: HTMLImageElement; ready: Promise<void> }>;
}
const mounted = new WeakMap<HTMLElement, MountedTicker>();
const tracks = new WeakMap<HTMLElement, MountedTicker>();
/** A hard resource bound, including repeated copies of very short feeds. Never silently drop items. */
export const MAX_PREPARED_TICKER_INSTANCES = 2048;

function dimensions(host: HTMLElement) {
  const computed = host.ownerDocument.defaultView?.getComputedStyle(host);
  return {
    width: Math.max(0, Number.parseFloat(computed?.width ?? '') || host.clientWidth),
    height: Math.max(1, Number.parseFloat(computed?.height ?? '') || host.clientHeight || 48),
  };
}
function periodOf(element: TickerElement) {
  return element.items.reduce((sum, item) => sum + item.width + element.gap, 0);
}
function modulo(value: number, period: number) {
  return period > 0 ? ((value % period) + period) % period : 0;
}
function travelAt(state: MountedTicker, time: number) {
  return (
    state.anchorTravel + ((time - state.anchorTime) * state.element.speedPixelsPerSecond) / 1000
  );
}
function offsetFor(state: MountedTicker, travel: number) {
  const phase = modulo(travel, state.period);
  return state.element.direction === 'right' ? phase - state.period : -phase;
}
function setMask(state: MountedTicker) {
  const { element, width, viewport } = state;
  let left = element.direction === 'right' ? element.entryFade : element.exitFade;
  let right = element.direction === 'right' ? element.exitFade : element.entryFade;
  const scale = Math.min(1, width / Math.max(1, left + right));
  left *= scale;
  right *= scale;
  const softness = element.fadeSoftness;
  const ramp = (start: number, end: number, reversed: boolean) =>
    Array.from({ length: 9 }, (_, index) => {
      const t = index / 8;
      const alpha = t * (1 - softness) + t * t * (3 - 2 * t) * softness;
      return `rgba(0,0,0,${reversed ? 1 - alpha : alpha}) ${start + (end - start) * t}px`;
    });
  const stops = [
    ...(left > 0 ? ramp(0, left, false) : ['black 0px']),
    ...(right > 0 ? ramp(width - right, width, true) : [`black ${width}px`]),
  ];
  const mask = left || right ? `linear-gradient(to right,${stops.join(',')})` : 'none';
  viewport.style.maskImage = mask;
  viewport.style.webkitMaskImage = mask;
  viewport.style.maskMode = 'alpha';
}
function stopTransport(state: MountedTicker) {
  state.animation?.cancel();
  delete state.animation;
  delete state.animationKey;
  for (const mirror of state.mirrors) {
    mirror.animation?.cancel();
    delete mirror.animation;
    mirror.target.style.transform = state.track.style.transform;
  }
}
function keyframes(state: MountedTicker) {
  return state.element.direction === 'right'
    ? [{ transform: `translate3d(${-state.period}px,0,0)` }, { transform: 'translate3d(0px,0,0)' }]
    : [{ transform: 'translate3d(0px,0,0)' }, { transform: `translate3d(${-state.period}px,0,0)` }];
}
function syncMirror(state: MountedTicker, mirror: TransportMirror) {
  mirror.animation?.cancel();
  delete mirror.animation;
  mirror.target.style.transform = state.track.style.transform;
  if (!state.animation || typeof mirror.target.animate !== 'function') return;
  mirror.animation = mirror.target.animate(keyframes(state), {
    duration: (state.period / state.element.speedPixelsPerSecond) * 1000,
    iterations: Infinity,
    easing: 'linear',
  });
  mirror.animation.currentTime = state.animation.currentTime;
  if (state.animation.playState === 'paused') mirror.animation.pause();
}
/** Mirror compositor travel without introducing another playback clock or reading pixels. */
export function mirrorTickerTransport(
  sourceTrack: HTMLElement,
  targetTrack: HTMLElement,
): () => void {
  const state = tracks.get(sourceTrack);
  if (!state) return () => {};
  const mirror: TransportMirror = { target: targetTrack };
  state.mirrors.add(mirror);
  syncMirror(state, mirror);
  return () => {
    mirror.animation?.cancel();
    state.mirrors.delete(mirror);
  };
}
function transport(state: MountedTicker, time: number, playing: boolean) {
  const travel = travelAt(state, time);
  state.offset = offsetFor(state, travel);
  const animationKey = `${state.period}/${state.element.speedPixelsPerSecond}/${state.element.direction}`;
  const compositor =
    playing &&
    state.period > 0 &&
    state.element.speedPixelsPerSecond > 0 &&
    typeof state.track.animate === 'function';
  // Inline transform remains the exact sampled pose for screenshots, unsupported engines and seeks.
  // The compositor owns live movement between samples; it is never re-created or rewound per frame.
  if (!compositor) {
    stopTransport(state);
    state.track.style.transform = `translate3d(${state.offset}px,0,0)`;
    for (const mirror of state.mirrors) mirror.target.style.transform = state.track.style.transform;
  } else if (!state.animation || state.animationKey !== animationKey) {
    stopTransport(state);
    state.track.style.transform = `translate3d(${state.offset}px,0,0)`;
    state.animation = state.track.animate(keyframes(state), {
      duration: (state.period / state.element.speedPixelsPerSecond) * 1000,
      iterations: Infinity,
      easing: 'linear',
    });
    state.animation.currentTime =
      (modulo(travel, state.period) / state.element.speedPixelsPerSecond) * 1000;
    state.animationKey = animationKey;
    for (const mirror of state.mirrors) syncMirror(state, mirror);
  }
  // Publish telemetry only on explicit samples. No layout measurement occurs in this path.
  state.viewport.dataset.ografTickerOffset = String(state.offset);
  state.viewport.dataset.ografTickerPeriod = String(state.period);
  state.viewport.dataset.ografTickerTime = String(time);
}
function itemSignature(item: TickerItem) {
  return JSON.stringify([item.element, item.effects, item.width, item.height]);
}
function prepareImage(state: MountedTicker, src: string): Promise<void> {
  const cached = state.images.get(src);
  if (cached) return cached.ready;
  const image = state.host.ownerDocument.createElement('img');
  image.src = src;
  const ready = typeof image.decode === 'function' ? image.decode() : Promise.resolve();
  state.images.set(src, { image, ready });
  void ready.catch(() => undefined);
  return ready;
}
async function prepareSequence(state: MountedTicker, item: TickerItem) {
  if (item.element.type !== 'image-sequence') return;
  // Share decoded frames between repeat copies; bound concurrent decoding instead of creating
  // a burst of image decoders on Take. Strong references retain frames for the mounted feed.
  const frames = item.element.frames;
  for (let index = 0; index < frames.length; index += 4)
    await Promise.all(frames.slice(index, index + 4).map((src) => prepareImage(state, src)));
}
function prepareCell(state: MountedTicker, item: TickerItem, key: string): Cell {
  const owner = state.host.ownerDocument;
  const wrapper = owner.createElement('div');
  wrapper.dataset.ografTickerItem = item.id;
  Object.assign(wrapper.style, {
    position: 'absolute',
    top: '0px',
    pointerEvents: 'none',
    visibility: '',
  });
  const content = owner.createElement('div');
  Object.assign(content.style, {
    width: '100%',
    height: '100%',
    position: 'relative',
    visibility: '',
  });
  wrapper.appendChild(content);
  state.track.appendChild(wrapper);
  const cell: Cell = {
    key,
    item,
    signature: '',
    wrapper,
    content,
    x: 0,
    width: item.width,
    ready: Promise.resolve(),
    retiring: new Map(),
  };
  updateCell(state, cell, item);
  return cell;
}
function updateCell(state: MountedTicker, cell: Cell, item: TickerItem) {
  cell.item = item;
  cell.width = item.width;
  const height = item.height ?? state.height;
  cell.wrapper.style.width = `${item.width}px`;
  cell.wrapper.style.height = `${height}px`;
  cell.wrapper.style.top = `${(state.height - height) / 2}px`;
  cell.content.dir = state.element.textDirection;
  cell.content.style.unicodeBidi = 'plaintext';
  const signature = itemSignature(item) + state.element.textDirection + height;
  if (cell.signature === signature) return;
  if (cell.signature) {
    // Prepare changed content beside the old pixels. Shader masks, fonts and decoders may
    // finish asynchronously; a data update must not expose an empty item while they prepare.
    const previous = cell.content;
    const rendered = previous.dataset.ografRenderedElement;
    if (previous.style.opacity === '0') {
      // Superseded preparation is disposable; retain just the last displayed version.
      state.native.dispose(previous);
      previous.remove();
    } else {
      cell.retiring.set(previous, rendered ? (JSON.parse(rendered) as Element) : item.element);
    }
    const replacement = state.host.ownerDocument.createElement('div');
    Object.assign(replacement.style, {
      position: 'absolute',
      inset: '0px',
      width: '100%',
      height: '100%',
      visibility: '',
    });
    replacement.dir = state.element.textDirection;
    replacement.style.unicodeBidi = 'plaintext';
    cell.wrapper.appendChild(replacement);
    cell.content = replacement;
  }
  cell.signature = signature;
  const options = {
    ...state.options,
    lottieBackingSize: { width: item.width, height },
    shaderBackingSize: { width: item.width, height },
  };
  const content =
    item.element.type === 'text' && state.element.textDirection !== 'auto'
      ? { ...item.element, direction: state.element.textDirection }
      : item.element;
  state.native.render(cell.content, content, options);
  delete cell.deterministic;
  if (item.effects) applyLayerEffectsFilter(cell.content, item.effects, state.elapsed);
  delete cell.error;
  // Opacity is not inherited by glyph/image masks. Inherited visibility:hidden would bake an
  // empty alpha mask while a shader paint prepares, leaving text invisible after readiness.
  cell.content.style.opacity = '0';
  const ready = Promise.all([state.native.ready(cell.content), prepareSequence(state, item)])
    .then(async () => {
      await Promise.all(
        [...cell.content.querySelectorAll('img')].map(async (image) => {
          if (image.complete && image.naturalWidth > 0) return;
          if (typeof image.decode === 'function') await image.decode();
        }),
      );
    })
    .then(() => {
      if (cell.ready === ready) {
        cell.content.style.opacity = '1';
        for (const host of cell.retiring.keys()) {
          state.native.dispose(host);
          host.remove();
        }
        cell.retiring.clear();
      }
    });
  cell.ready = ready;
  // A failure must be reported by ready(), without an unhandled rejection during realtime prefetch.
  void ready.catch((error: unknown) => {
    if (cell.ready === ready)
      cell.error = error instanceof Error ? error : new Error(String(error));
  });
}
function prepareWindow(state: MountedTicker) {
  const layout = getTickerLayout(state.element, state.height);
  const overscan = Math.max(state.width * 0.5, state.element.speedPixelsPerSecond * 2, 64);
  // Keep both seam windows prepared as well as the approaching content. A compositor repeat can
  // cross its seam before the main thread's next callback, and must always find decoded content.
  const windows = [
    [-state.offset - overscan, -state.offset + state.width + overscan],
    [-overscan, state.width + overscan],
    [state.period - overscan, state.period + state.width + overscan],
  ];
  const wanted = new Map<string, { item: TickerItem; x: number; cycle: number }>();
  if (state.period > 0)
    for (const [start, end] of windows) {
      const first = Math.max(0, Math.floor(start! / state.period));
      const last = Math.ceil(end! / state.period);
      for (let cycle = first; cycle <= last; cycle++)
        for (let index = 0; index < layout.length; index++) {
          const entry = layout[index]!;
          const x = cycle * state.period + entry.x;
          if (x + entry.width < start! || x > end!) continue;
          wanted.set(`${entry.id}@${cycle}`, { item: state.element.items[index]!, x, cycle });
          if (wanted.size > MAX_PREPARED_TICKER_INSTANCES)
            throw new Error(
              `Ticker needs more than ${MAX_PREPARED_TICKER_INSTANCES} prepared items. Increase item widths or the gap.`,
            );
        }
    }
  for (const [key, cell] of state.cells)
    if (!wanted.has(key)) {
      state.native.dispose(cell.content);
      for (const host of cell.retiring.keys()) state.native.dispose(host);
      cell.wrapper.remove();
      state.cells.delete(key);
    }
  for (const [key, { item, x, cycle }] of wanted) {
    let cell = state.cells.get(key);
    if (!cell) {
      cell = prepareCell(state, item, key);
      state.cells.set(key, cell);
    } else if (
      cell.item !== item ||
      cell.wrapper.style.height !== `${item.height ?? state.height}px` ||
      cell.content.dir !== state.element.textDirection
    )
      updateCell(state, cell, item);
    if (cell.wrapper.style.left !== `${x}px`) cell.wrapper.style.left = `${x}px`;
    cell.x = x;
    if (cell.wrapper.dataset.ografTickerCycle !== String(cycle))
      cell.wrapper.dataset.ografTickerCycle = String(cycle);
  }
}
function refresh(state: MountedTicker) {
  const size = dimensions(state.host);
  state.width = size.width;
  state.height = size.height;
  state.period = periodOf(state.element);
  setMask(state);
  transport(state, state.elapsed, state.playing);
  prepareWindow(state);
}
function updateBackground(state: MountedTicker) {
  const signature = JSON.stringify(state.element.background);
  if (state.backgroundSignature === signature) return;
  if (state.background) {
    state.native.dispose(state.background);
    state.background.remove();
  }
  delete state.background;
  state.backgroundSignature = signature;
  if (!state.element.background) return;
  const host = state.host.ownerDocument.createElement('div');
  host.dataset.ografTickerBackground = 'true';
  Object.assign(host.style, { position: 'absolute', inset: '0px', pointerEvents: 'none' });
  state.host.insertBefore(host, state.viewport);
  state.background = host;
  state.native.render(
    host,
    {
      type: 'rectangle',
      fill: state.element.background,
      strokeColor: '#000000',
      strokeWidth: 0,
      borderRadius: { topLeft: 0, topRight: 0, bottomLeft: 0, bottomRight: 0 },
    },
    state.options,
  );
}
export function mountTicker(
  host: HTMLElement,
  element: TickerElement,
  options: ElementContentRenderOptions,
  native: NativeTickerContent,
): void {
  disposeTicker(host);
  const viewport = host.ownerDocument.createElement('div');
  viewport.dataset.ografTicker = 'true';
  Object.assign(viewport.style, {
    position: 'absolute',
    inset: '0px',
    overflow: 'hidden',
    isolation: 'isolate',
  });
  const track = host.ownerDocument.createElement('div');
  track.dataset.ografTickerTrack = 'true';
  Object.assign(track.style, {
    position: 'absolute',
    width: '100%',
    height: '100%',
    top: '0px',
    left: '0px',
    willChange: 'transform',
    transformOrigin: '0 0',
  });
  viewport.appendChild(track);
  host.appendChild(viewport);
  const state: MountedTicker = {
    host,
    viewport,
    track,
    element,
    options,
    native,
    cells: new Map(),
    width: 0,
    height: 48,
    period: 0,
    offset: 0,
    elapsed: 0,
    anchorTime: 0,
    anchorTravel: 0,
    playing: false,
    mirrors: new Set(),
    images: new Map(),
  };
  mounted.set(host, state);
  tracks.set(track, state);
  updateBackground(state);
  refresh(state);
  if (typeof ResizeObserver !== 'undefined') {
    state.observer = new ResizeObserver(() => {
      if (mounted.get(host) === state) refresh(state);
    });
    state.observer.observe(host);
  }
}
export function updateTicker(
  host: HTMLElement,
  element: TickerElement,
  options: ElementContentRenderOptions,
): boolean {
  const state = mounted.get(host);
  if (!state) return false;
  const old = state.element;
  if (JSON.stringify(old) === JSON.stringify(element) && state.options === options) return true;
  // Keep the visible source item anchored when feed geometry changes, and keep phase when speed
  // or data changes. Offline seeks deliberately ignore this live anchor and use absolute time.
  let travel = travelAt(state, state.elapsed);
  if (
    state.playing &&
    state.period > 0 &&
    (old.gap !== element.gap ||
      JSON.stringify(old.items.map((i) => [i.id, i.width])) !==
        JSON.stringify(element.items.map((i) => [i.id, i.width])))
  ) {
    const oldLayout = getTickerLayout(old, state.height);
    const center = modulo(-state.offset + state.width / 2, state.period);
    const entry = oldLayout.find((i) => i.x <= center && i.x + i.width + old.gap > center);
    const next = getTickerLayout(element, state.height).find((i) => i.id === entry?.id);
    if (entry && next) {
      const cycle = Math.floor((-state.offset + state.width / 2) / state.period);
      const desiredOffset = state.offset + cycle * state.period + entry.x - next.x;
      travel = element.direction === 'right' ? periodOf(element) + desiredOffset : -desiredOffset;
    }
  }
  state.anchorTime = state.elapsed;
  state.anchorTravel = travel;
  state.element = element;
  state.options = options;
  const sequenceSources = new Set(
    element.items.flatMap((item) =>
      item.element.type === 'image-sequence' ? item.element.frames : [],
    ),
  );
  for (const src of state.images.keys()) if (!sequenceSources.has(src)) state.images.delete(src);
  updateBackground(state);
  if (
    old.speedPixelsPerSecond !== element.speedPixelsPerSecond ||
    old.direction !== element.direction ||
    old.gap !== element.gap ||
    JSON.stringify(old.items.map((i) => [i.id, i.width])) !==
      JSON.stringify(element.items.map((i) => [i.id, i.width]))
  )
    stopTransport(state);
  refresh(state);
  return true;
}
export function renderTickerAtTime(
  host: HTMLElement,
  _element: TickerElement,
  elapsedMs: number,
  options: { playing?: boolean } = {},
): void {
  const state = mounted.get(host);
  if (!state) return;
  const time = Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0);
  const playing = options.playing === true;
  if (!playing || time < state.elapsed || Math.abs(time - state.elapsed) > 500)
    stopTransport(state);
  // A changed stopped timestamp is an explicit scrub/offline seek. A pause at the current
  // timestamp retains the live data/speed anchor, so resuming cannot jump to a new phase.
  if (!playing && Math.abs(time - state.elapsed) > 0.001) {
    state.anchorTime = 0;
    state.anchorTravel = 0;
  }
  state.elapsed = time;
  state.playing = playing;
  transport(state, time, playing);
  prepareWindow(state);
  const frameRate = Math.max(1, state.options.frameRate ?? 25);
  for (const cell of state.cells.values()) {
    const visible = cell.x + cell.width + state.offset >= 0 && cell.x + state.offset <= state.width;
    if (playing && !visible) continue;
    if (cell.deterministic !== !playing) {
      state.native.deterministic?.(cell.content, !playing);
      cell.deterministic = !playing;
    }
    const pose = sampleTickerItemAnimation(cell.item, time);
    if (cell.wrapper.style.opacity !== String(pose.opacity))
      cell.wrapper.style.opacity = String(pose.opacity);
    const transform = `translateY(${pose.translateY}px) scale(${pose.scale})`;
    if (cell.content.style.transform !== transform) cell.content.style.transform = transform;
    state.native.renderAtTime(cell.content, cell.item.element, time, { playing });
    for (const [host, element] of cell.retiring)
      state.native.renderAtTime(host, element, time, { playing });
    if (cell.item.element.type === 'pattern')
      renderPatternAtElapsed(cell.content, (time * frameRate) / 1000);
    if (cell.item.effects) applyLayerEffectsFilter(cell.content, cell.item.effects, time);
  }
  if (state.background && state.element.background)
    state.native.renderAtTime(
      state.background,
      {
        type: 'rectangle',
        fill: state.element.background,
        borderRadius: { topLeft: 0, topRight: 0, bottomLeft: 0, bottomRight: 0 },
        strokeColor: '#000000',
        strokeWidth: 0,
      },
      time,
      { playing },
    );
}
function tickersWithin(root: ParentNode): MountedTicker[] {
  const result: MountedTicker[] = [];
  const own = mounted.get(root as HTMLElement);
  if (own) result.push(own);
  for (const viewport of root.querySelectorAll<HTMLElement>('[data-ograf-ticker="true"]')) {
    const entry = mounted.get(viewport.parentElement!);
    if (entry && entry !== own) result.push(entry);
  }
  return result;
}
export async function waitForTickersReady(root: ParentNode): Promise<void> {
  for (const state of tickersWithin(root)) {
    await state.host.ownerDocument.fonts?.ready;
    // Resize and rapid feed updates can retire preparation while a caller is awaiting it.
    // Only the current generation may fail the readiness gate; await its replacement instead.
    for (;;) {
      const requests = [...state.cells.values()].map((cell) => ({ cell, ready: cell.ready }));
      const results = await Promise.allSettled(requests.map((request) => request.ready));
      if (mounted.get(state.host) !== state) break;
      let stable = requests.length === state.cells.size;
      for (const [index, request] of requests.entries()) {
        const current =
          state.cells.get(request.cell.key) === request.cell &&
          request.cell.ready === request.ready;
        if (!current) {
          stable = false;
          continue;
        }
        const result = results[index]!;
        if (result.status === 'rejected') throw result.reason;
      }
      if (stable) break;
    }
    if (state.background) await state.native.ready(state.background);
  }
}
export function pauseTickerAnimations(root: ParentNode): void {
  for (const state of tickersWithin(root)) {
    state.track.style.transform = `translate3d(${state.offset}px,0,0)`;
    stopTransport(state);
    state.playing = false;
  }
}
export function disposeTicker(host: HTMLElement): void {
  const state = mounted.get(host);
  if (!state) return;
  mounted.delete(host);
  tracks.delete(state.track);
  state.observer?.disconnect();
  stopTransport(state);
  for (const cell of state.cells.values()) {
    state.native.dispose(cell.content);
    for (const host of cell.retiring.keys()) state.native.dispose(host);
  }
  if (state.background) {
    state.native.dispose(state.background);
    state.background.remove();
  }
  state.viewport.remove();
  state.mirrors.clear();
  state.images.clear();
}
