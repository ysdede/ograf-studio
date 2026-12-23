import { isFrameWork, runWork } from './frameWork';
import { markShaderSourceChanged, pendingShaderDraws } from './pendingShaderDraws';
import {
  inspectShaderElement,
  resolveShaderParameters,
  type ShaderPaint,
  type EffectBlendMode,
} from '@ograf-editor/scene-model';

export const MAX_SHADER_BACKING_AXIS = 4_096;
export const MAX_SHADER_BACKING_PIXELS = 8_388_608;

type ContextRecord = {
  canvas: HTMLElement;
  lost: boolean;
  restore: () => void;
  gl: WebGL2RenderingContext;
};
const shaderContexts = new Set<ContextRecord>();
const contextListeners = new Set<() => void>();
const physicalContexts = new Map<WebGL2RenderingContext, { count: number; lost: boolean }>();
let lostShaderContexts = 0;
type SharedContext = {
  canvas: HTMLCanvasElement;
  gl: WebGL2RenderingContext;
  /** The layers that draw on it: how each takes a WebGL error, and the graphic or stage it belongs to. */
  layers: Map<(code: number) => void, object | null>;
  /** Set once more than one graphic draws on it. Each then keeps its WebGL errors apart, see `alone`. */
  several?: boolean;
};
const sharedContexts = new WeakMap<object, SharedContext>();
/**
 * A realtime graphic draws its shader layers on their own WebGL contexts, up to this many per graphic. The shared
 * context presents every layer through a full-frame Canvas2D copy, one per layer and frame. Editor stages, and the
 * layers beyond this count, use the shared context, which spares the browser's context limit.
 */
const MAX_DIRECT_CONTEXTS = 8;
/**
 * Chrome keeps about 16 WebGL contexts per page and drops the oldest beyond that. The per-graphic cap above cannot see
 * a second graphic, an editor stage or the shared contexts, so direct contexts also share one page-wide budget and
 * leave headroom for those.
 */
const MAX_DIRECT_PAGE_CONTEXTS = 10;
/**
 * Own and shared contexts together stay within this on a page, which leaves the browser two for other content. A
 * graphic that finds the page full draws on a shared context that is already there, next to the graphic that made it.
 * Contexts that draw are never taken back for a newcomer: that would touch a picture that is on air.
 */
const MAX_PAGE_CONTEXTS = 14;
const directContexts = new WeakMap<object, number>();
/**
 * Every exported graphic carries its own copy of this runtime, so the page budget is kept on the page and not in
 * this module: all copies on a page count in the same place. `count` is the number of contexts that belong to one
 * layer. `surfaces` holds the shared ones; it was added later, and a copy that only knows `count` leaves it alone.
 */
const directPageBudget = ((
  globalThis as unknown as Record<
    symbol,
    { count: number; surfaces?: Set<SharedContext> } | undefined
  >
)[Symbol.for('ograf-studio.directShaderContexts')] ??= { count: 0 });
const pageSurfaces = (directPageBudget.surfaces ??= new Set());
const pageContexts = () => directPageBudget.count + pageSurfaces.size;
/** Whether a layer may get a context of its own, whatever the reason it needs one. */
const hasRoomForOwnContext = (scope: object | null) =>
  directPageBudget.count < MAX_DIRECT_PAGE_CONTEXTS &&
  pageContexts() < MAX_PAGE_CONTEXTS &&
  (!scope || (directContexts.get(scope) ?? 0) < MAX_DIRECT_CONTEXTS);
/**
 * The shared context of a graphic. One that lost its last user is gone, also when another graphic was that user. One
 * that is lost right now is left to the layers that wait for its return.
 */
function sharedContextFor(scope: object): SharedContext | undefined {
  const pool = sharedContexts.get(scope);
  return pool && pageSurfaces.has(pool) && !pool.gl.isContextLost() ? pool : undefined;
}
function leastUsedSurface(): SharedContext | undefined {
  let best: SharedContext | undefined;
  for (const pool of pageSurfaces)
    if (!pool.gl.isContextLost() && (!best || pool.layers.size < best.layers.size)) best = pool;
  return best;
}
/** Set by GraphicElement on a realtime load; read from the graphic that owns the shadow root. */
export const DIRECT_SHADER_ATTRIBUTE = 'data-ograf-direct-shaders';
/**
 * Set by every graphic host (also a coordinated set) while it plays in realtime. It selects the page clock for `iClock`;
 * the direct-context preference above is narrower, since a coordinated set keeps the shared context.
 */
export const REALTIME_SHADER_ATTRIBUTE = 'data-ograf-realtime-shaders';
function prefersDirectContexts(scope: object): boolean {
  return shaderUpdatesCoalesce((scope as { host?: object }).host);
}
/**
 * Whether a realtime graphic owns this host. Read whenever an update arrives, not when a renderer is created: a graphic
 * is realtime until a load says otherwise, and its shader layers are created before that load.
 */
export function shaderUpdatesCoalesce(host: object | null | undefined): boolean {
  return (
    (host as { hasAttribute?: (name: string) => boolean } | null | undefined)?.hasAttribute?.(
      DIRECT_SHADER_ATTRIBUTE,
    ) === true
  );
}
const loopProbes = new WeakMap<object, () => boolean>();
/** The graphic registers whether its content loop is running; that loop draws every shader layer each frame. */
export function setShaderLoopProbe(host: object, probe: (() => boolean) | null): void {
  if (probe) loopProbes.set(host, probe);
  else loopProbes.delete(host);
}
export function shaderLoopRunning(host: object | null | undefined): boolean {
  return host ? loopProbes.get(host)?.() === true : false;
}
const loopDrawn = new WeakMap<object, number>();
let loopDrawnSerial = 0;
let frameEnd: { port: MessagePort; pending: Array<[object, number]> } | undefined;
/**
 * The graphic calls this when its content loop has drawn a frame. Until that frame is over, the loop will not draw
 * again before the picture is shown, so an update that arrives in this window (a keyframed uniform sampled by the
 * timeline, a Function that runs each frame) is drawn at once. The window ends with the first task after the frame.
 */
export function markShaderLoopDrawn(host: object): void {
  const serial = ++loopDrawnSerial;
  loopDrawn.set(host, serial);
  // Without a task to end the window it stays open, and every update draws at once.
  if (typeof MessageChannel !== 'function') return;
  if (!frameEnd) {
    const channel = new MessageChannel();
    const pending: Array<[object, number]> = [];
    channel.port1.onmessage = () => {
      for (const [drawnHost, drawnSerial] of pending.splice(0))
        if (loopDrawn.get(drawnHost) === drawnSerial) loopDrawn.delete(drawnHost);
    };
    (channel.port1 as { unref?: () => void }).unref?.();
    frameEnd = { port: channel.port2, pending };
  }
  frameEnd.pending.push([host, serial]);
  frameEnd.port.postMessage(0);
}
/** Whether an update can be left to the content loop: it is running and has not drawn the coming frame yet. */
export function shaderLoopWillDraw(host: object | null | undefined): boolean {
  return shaderLoopRunning(host) && !loopDrawn.has(host as object);
}

/** Counts only contexts owned by this runtime; other libraries may use additional contexts. */
export function shaderContextCounts(): { live: number; lost: number } {
  return { live: physicalContexts.size - lostShaderContexts, lost: lostShaderContexts };
}
export function subscribeShaderContexts(listener: () => void): () => void {
  contextListeners.add(listener);
  return () => contextListeners.delete(listener);
}
function notifyShaderContexts(): void {
  for (const listener of contextListeners) listener();
}
function emitShaderContextEvent(canvas: HTMLCanvasElement, state: 'lost' | 'restored'): void {
  const EventClass = canvas.ownerDocument?.defaultView?.CustomEvent ?? globalThis.CustomEvent;
  if (typeof EventClass === 'function')
    canvas.dispatchEvent(
      new EventClass('ograf-shader-context', {
        bubbles: true,
        composed: true,
        detail: { state, ...shaderContextCounts() },
      }),
    );
}
export function shaderContextsLostIn(root: HTMLElement): boolean {
  return [...shaderContexts].some((context) => context.lost && root.contains(context.canvas));
}
export function pausedShaderLayerIds(): string[] {
  return [
    ...new Set(
      [...shaderContexts].flatMap((context) => {
        const id = context.lost
          ? context.canvas.closest?.<HTMLElement>('[data-layer-id]')?.dataset.layerId
          : undefined;
        return id ? [id] : [];
      }),
    ),
  ];
}
export function restoreShaderLayer(layerId: string): void {
  for (const context of shaderContexts) {
    if (
      context.lost &&
      context.canvas.closest?.<HTMLElement>('[data-layer-id]')?.dataset.layerId === layerId
    )
      context.restore();
  }
}
/** Request a browser restore once; the browser may refuse until GPU resources are available. */
export function restoreShaderContextsIn(root: HTMLElement): void {
  for (const context of shaderContexts)
    if (context.lost && root.contains(context.canvas)) context.restore();
}

interface ShaderSizedLayer {
  keyframes: ReadonlyArray<{ transform: { width: number; height: number } }>;
  animationTracks: Partial<Record<'width' | 'height', ReadonlyArray<{ value: number }>>>;
  loop?: { tracks: Partial<Record<'width' | 'height', ReadonlyArray<{ value: number }>>> } | null;
}

/** Use authored pixels, independent of editor zoom and device pixel ratio. */
export function shaderBackingSizeForLayer(layer: ShaderSizedLayer): {
  width: number;
  height: number;
} {
  const maximum = (property: 'width' | 'height') =>
    Math.max(
      1,
      ...[
        ...layer.keyframes.map((keyframe) => keyframe.transform[property]),
        ...(layer.animationTracks[property] ?? []).map((keyframe) => keyframe.value),
        ...(layer.loop?.tracks[property] ?? []).map((keyframe) => keyframe.value),
      ].filter((value) => Number.isFinite(value) && value > 0),
    );
  return { width: Math.ceil(maximum('width')), height: Math.ceil(maximum('height')) };
}

export function shaderBackingSize(
  size: { width: number; height: number },
  resolutionScale: number,
  maxAxis = MAX_SHADER_BACKING_AXIS,
): { width: number; height: number } {
  const quality = Number.isFinite(resolutionScale)
    ? Math.min(1, Math.max(0.25, resolutionScale))
    : 1;
  const width = Math.max(1, Number.isFinite(size.width) ? size.width : 1) * quality;
  const height = Math.max(1, Number.isFinite(size.height) ? size.height : 1) * quality;
  const scale = Math.min(
    1,
    maxAxis / width,
    maxAxis / height,
    Math.sqrt(MAX_SHADER_BACKING_PIXELS / (width * height)),
  );
  return {
    width: Math.max(1, Math.floor(width * scale)),
    height: Math.max(1, Math.floor(height * scale)),
  };
}

export function shaderTimeSeconds(elapsedMs: number, speed: number): number {
  const safeSpeed = Number.isFinite(speed) ? Math.max(0, Math.min(10, speed)) : 1;
  return (Math.max(0, Number.isFinite(elapsedMs) ? elapsedMs : 0) / 1000) * safeSpeed;
}

function sameInputImage(
  left: ShaderPaint['inputImage'],
  right: ShaderPaint['inputImage'],
): boolean {
  return (
    left === right ||
    (!!left &&
      !!right &&
      left.source === right.source &&
      left.wrap === right.wrap &&
      left.filter === right.filter)
  );
}

const VERTEX_SOURCE = `#version 300 es
void main() {
  vec2 position = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  gl_Position = vec4(position * 2.0 - 1.0, 0.0, 1.0);
}`;

export interface ShaderEffectConfig {
  blendMode: EffectBlendMode;
  blendOpacity: number;
}

const EFFECT_BLEND_INDEX: Record<EffectBlendMode, number> = {
  normal: 0,
  screen: 1,
  add: 2,
  multiply: 3,
  overlay: 4,
  darken: 5,
  lighten: 6,
};

/**
 * The page clock in seconds, modulo 4096 so a float keeps sub-millisecond precision: the clock Functions read as
 * `nowMs` (epoch milliseconds) and Nodos pin arrivals are stamped with. A realtime shader compares Function-supplied
 * sample times with it (wrap-safe: `mod(iClock - t + 2048.0, 4096.0) - 2048.0`), which `iTime` cannot do because it
 * counts from playback start. Deterministic (non-realtime) renders get the playback time instead, from an origin of 0.
 */
export const SHADER_CLOCK_PERIOD_S = 4096;
export function shaderClockSeconds(
  epochMs = globalThis.performance ? performance.timeOrigin + performance.now() : Date.now(),
): number {
  return (epochMs / 1000) % SHADER_CLOCK_PERIOD_S;
}

export function shaderFragmentSource(source: string, effect = false, textTint = false): string {
  if (effect && textTint) throw new Error('Text tint is not supported on shader effect passes.');
  return `#version 300 es
precision highp float;
precision highp int;
uniform float iTime;
uniform float iClock;
uniform vec3 iResolution;
uniform sampler2D iChannel0;
uniform vec3 iChannelResolution[4];
${effect ? 'uniform int ografEffectBlendMode;\nuniform float ografEffectOpacity;' : ''}
uniform sampler2D ografCoverageSampler;
${textTint ? 'uniform sampler2D ografTextTintSampler;' : ''}
out vec4 ografFragmentColor;
${
  effect
    ? `vec3 ografBlend(vec3 base, vec3 value, int mode) {
  if (mode == 1) return 1.0 - (1.0 - base) * (1.0 - value);
  if (mode == 2) return min(vec3(1.0), base + value);
  if (mode == 3) return base * value;
  if (mode == 4) return mix(2.0 * base * value, 1.0 - 2.0 * (1.0 - base) * (1.0 - value), step(vec3(0.5), base));
  if (mode == 5) return min(base, value);
  if (mode == 6) return max(base, value);
  return value;
}`
    : ''
}
// Anti-banding: interleaved gradient noise of half an 8-bit level on the display values.
float ografIgn(vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
#line 1
${source}
void main() {
  mainImage(ografFragmentColor, gl_FragCoord.xy);
  ${
    effect
      ? `vec4 ografInput = texture(iChannel0, gl_FragCoord.xy / iResolution.xy);
  vec3 ografMixed = ografBlend(ografInput.rgb, ografFragmentColor.rgb, ografEffectBlendMode);
  vec4 ografEffect = vec4(ografMixed, ografFragmentColor.a);
  ografFragmentColor = mix(ografInput, ografEffect, clamp(ografEffectOpacity, 0.0, 1.0));`
      : textTint
        ? `vec2 ografMaskUv = gl_FragCoord.xy / iResolution.xy;
  float ografCoverage = texture(ografCoverageSampler, ografMaskUv).a;
  vec4 ografTint = texture(ografTextTintSampler, ografMaskUv);
  float ografTintWeight = ografCoverage > 0.0 ? clamp(ografTint.a / ografCoverage, 0.0, 1.0) : 0.0;
  ografFragmentColor.rgb = mix(ografFragmentColor.rgb, ografTint.rgb, ografTintWeight);
  ografFragmentColor.a *= ografCoverage;`
        : 'ografFragmentColor.a *= texture(ografCoverageSampler, gl_FragCoord.xy / iResolution.xy).a;'
  }
  // Keep shader/effect calculations straight-alpha, then associate RGB only for presentation.
  ografFragmentColor = clamp(ografFragmentColor, 0.0, 1.0);
  if (ografFragmentColor.a > 0.0) ografFragmentColor.rgb = clamp(ografFragmentColor.rgb + (ografIgn(gl_FragCoord.xy) - 0.5) / 255.0, 0.0, 1.0);
  ografFragmentColor.rgb *= ografFragmentColor.a;
}
`;
}

/** A lost context can recover; the realtime driver should retry instead of latching an error. */
export class ShaderContextLostError extends Error {
  constructor() {
    super('Shader WebGL context was lost; waiting for the browser to restore it.');
    this.name = 'ShaderContextLostError';
  }
}

export interface ShaderRenderer {
  render(elapsedMs: number): void;
  /** The animation loop's draw. */
  tick(elapsedMs: number): void;
  updateParameters(element: ShaderPaint): void;
  setCoverage(source: TexImageSource | null): void;
  /** Experimental: only available when explicitly requested at renderer creation. */
  setTextTint(source: TexImageSource | null): void;
  setInput(source: TexImageSource): void;
  setEffectBlend(config: ShaderEffectConfig): void;
  checkReady(): void;
  ready(): Promise<void>;
  /** Wait for submitted pixels only at deterministic seek/capture boundaries. */
  completeFrame(): Promise<void>;
  dispose(): void;
}

/** Single-pass, stateless Shadertoy Image renderer; every draw depends on an absolute timestamp. */
export function createShaderRenderer(
  canvas: HTMLCanvasElement,
  element: ShaderPaint,
  size: { width: number; height: number },
  reportError: (error: Error | null) => void = () => {},
  requireCoverage = false,
  effectConfig?: ShaderEffectConfig,
  scopeHost?: HTMLElement,
  textTint = false,
): ShaderRenderer {
  if (textTint && effectConfig)
    throw new Error('Text tint is not supported on shader effect passes.');
  const inspection = inspectShaderElement(element, { channel0Provided: !!effectConfig });
  if (!inspection.valid) throw new Error(inspection.errors.join('\n'));
  let parameterValues = resolveShaderParameters(element);
  let currentElement = element;
  const contextOptions: WebGLContextAttributes = {
    alpha: true,
    antialias: false,
    premultipliedAlpha: true,
    preserveDrawingBuffer: true,
    depth: false,
    stencil: false,
  };
  const host = scopeHost ?? canvas;
  const root = host.getRootNode?.();
  // Editor stages and individual graphic shadow roots are independent rendering scopes.
  const scope =
    host.closest?.('.canvas-stage-frame') ??
    (root && root.nodeType === 11 && 'host' in root ? root : null);
  const realtimeClock = () =>
    !!scope &&
    (scope as { host?: { hasAttribute?: (name: string) => boolean } }).host?.hasAttribute?.(
      REALTIME_SHADER_ATTRIBUTE,
    ) === true;
  // An effect pass is copied through Canvas2D whatever it draws on, so it leaves the direct contexts to layers.
  // If the browser gives no further context, the layer uses the shared one like any layer beyond the budget.
  let ownGl =
    scope && !effectConfig && prefersDirectContexts(scope) && hasRoomForOwnContext(scope)
      ? canvas.getContext('webgl2', contextOptions)
      : null;
  // A shader outside any graphic or stage, such as a preview, has a context of its own while the page has room.
  const needsShared = scope ? !ownGl : !hasRoomForOwnContext(null);
  let pool = scope && needsShared ? sharedContextFor(scope) : undefined;
  if (needsShared && !pool && (!scope || pageContexts() >= MAX_PAGE_CONTEXTS)) {
    pool = leastUsedSurface();
    if (scope && pool) sharedContexts.set(scope, pool);
  }
  if (needsShared && !pool && pageContexts() < MAX_PAGE_CONTEXTS) {
    const surface = canvas.ownerDocument.createElement('canvas');
    const sharedGl = surface.getContext('webgl2', contextOptions);
    if (sharedGl) {
      pool = { canvas: surface, gl: sharedGl, layers: new Map() };
      if (scope) sharedContexts.set(scope, pool);
      pageSurfaces.add(pool);
    }
  }
  const destination = pool ? canvas.getContext('2d') : null;
  // If 2D presentation is unavailable, use the original direct renderer, as long as the page has room for it.
  if (pool && !destination) {
    if (pool.layers.size === 0) {
      pool.gl.getExtension('WEBGL_lose_context')?.loseContext();
      pageSurfaces.delete(pool);
    }
    pool = undefined;
  }
  if (!pool && !ownGl) {
    if (!hasRoomForOwnContext(scope))
      throw new Error('This page has no free WebGL context for another shader layer.');
    ownGl = canvas.getContext('webgl2', contextOptions);
  }
  const gpuCanvas = pool?.canvas ?? canvas;
  const gl = pool?.gl ?? ownGl;
  if (!gl)
    throw new Error('Shader backgrounds require WebGL 2, which is unavailable in this renderer.');
  let ownError = 0;
  const keepError = (code: number) => {
    ownError ||= code;
  };
  if (pool) {
    if (!pool.several && [...pool.layers.values()].some((other) => !scope || other !== scope)) {
      // An error that is on the context now belongs to the graphic that had it to itself.
      const code = pool.gl.getError();
      for (const keep of pool.layers.keys()) keep(code);
      pool.several = true;
    }
    pool.layers.set(keepError, scope);
  } else {
    directPageBudget.count += 1;
    if (scope) directContexts.set(scope, (directContexts.get(scope) ?? 0) + 1);
  }

  // Keep the extension obtained while the context is live; getExtension can return null during loss.
  const loseContextExtension = gl.getExtension('WEBGL_lose_context');
  const contextRecord: ContextRecord = {
    canvas: scopeHost ?? canvas,
    lost: false,
    gl,
    restore: () => {
      try {
        loseContextExtension?.restoreContext?.();
      } catch {
        /* The browser can decline restoration while resources remain exhausted. */
      }
    },
  };
  shaderContexts.add(contextRecord);
  const group = physicalContexts.get(gl) ?? { count: 0, lost: false };
  group.count += 1;
  physicalContexts.set(gl, group);
  notifyShaderContexts();
  const updatePausedOwner = () => {
    if (!scopeHost) return;
    if ([...shaderContexts].some((record) => record.canvas === scopeHost && record.lost))
      scopeHost.dataset.ografShaderPaused = 'true';
    else delete scopeHost.dataset.ografShaderPaused;
  };

  let program: WebGLProgram | null = null;
  let vertexArray: WebGLVertexArrayObject | null = null;
  let colorTexture: WebGLTexture | null = null;
  let coverageTexture: WebGLTexture | null = null;
  let textTintTexture: WebGLTexture | null = null;
  let inputTexture: WebGLTexture | null = null;
  let coverageSource: TexImageSource | null = null;
  let textTintSource: TexImageSource | null = null;
  let externalInputSource: TexImageSource | null = null;
  let currentEffectConfig = effectConfig;
  let framebuffer: WebGLFramebuffer | null = null;
  let timeUniform: WebGLUniformLocation | null = null;
  let clockUniform: WebGLUniformLocation | null = null;
  let resolutionUniform: WebGLUniformLocation | null = null;
  let channelResolutionUniform: WebGLUniformLocation | null = null;
  let effectBlendUniform: WebGLUniformLocation | null = null;
  let effectOpacityUniform: WebGLUniformLocation | null = null;
  const parameterUniforms = new Map<string, WebGLUniformLocation | null>();
  let error: Error | null = null;
  let disposed = false;
  let elapsedMs = 0;
  let submittedRevision = 0;
  /** A playback frame drew on a context of several graphics, and nobody has read the error state since. */
  let unread = false;
  let completedRevision = 0;
  const completions = new Map<number, { promise: Promise<void>; cancel: (error: Error) => void }>();
  const inputImage = element.inputImage ? canvas.ownerDocument.createElement('img') : null;
  let inputReadyResolve: (() => void) | undefined;
  let inputReadySettled = !inputImage;
  const inputReady = inputImage
    ? new Promise<void>((resolve) => {
        inputReadyResolve = resolve;
      })
    : Promise.resolve();

  const settleInputReady = () => {
    if (inputReadySettled) return;
    inputReadySettled = true;
    inputReadyResolve?.();
  };

  const releaseResources = () => {
    if (program) gl.deleteProgram(program);
    if (vertexArray) gl.deleteVertexArray(vertexArray);
    if (framebuffer) gl.deleteFramebuffer(framebuffer);
    if (colorTexture) gl.deleteTexture(colorTexture);
    if (coverageTexture) gl.deleteTexture(coverageTexture);
    if (textTintTexture) gl.deleteTexture(textTintTexture);
    if (inputTexture) gl.deleteTexture(inputTexture);
    program = null;
    vertexArray = null;
    framebuffer = null;
    colorTexture = null;
    coverageTexture = null;
    textTintTexture = null;
    inputTexture = null;
  };

  const uploadInputImage = () => {
    if ((!element.inputImage && !currentEffectConfig) || !inputTexture) return;
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, inputTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (externalInputSource)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, externalInputSource);
    else if (inputImage?.complete && inputImage.naturalWidth > 0 && inputImage.naturalHeight > 0)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, inputImage);
    else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 0]),
      );
    const filter = element.inputImage?.filter === 'nearest' ? gl.NEAREST : gl.LINEAR;
    const wrap = element.inputImage?.wrap === 'repeat' ? gl.REPEAT : gl.CLAMP_TO_EDGE;
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  };

  const uploadCoverage = () => {
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, coverageTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (coverageSource)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, coverageSource);
    else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([255, 255, 255, requireCoverage ? 0 : 255]),
      );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };

  const uploadTextTint = () => {
    if (!textTintTexture) return;
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, textTintTexture);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.pixelStorei(gl.UNPACK_COLORSPACE_CONVERSION_WEBGL, gl.NONE);
    if (textTintSource)
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, textTintSource);
    else
      gl.texImage2D(
        gl.TEXTURE_2D,
        0,
        gl.RGBA,
        1,
        1,
        0,
        gl.RGBA,
        gl.UNSIGNED_BYTE,
        new Uint8Array([0, 0, 0, 0]),
      );
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  };

  const compileShader = (kind: number, source: string): WebGLShader => {
    const shader = gl.createShader(kind);
    if (!shader) throw new Error('Unable to allocate a WebGL shader.');
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      const details = gl.getShaderInfoLog(shader) || 'Unknown GLSL compiler error.';
      gl.deleteShader(shader);
      throw new Error(
        `Shader ${kind === gl.FRAGMENT_SHADER ? 'fragment' : 'vertex'} compilation failed: ${details}`,
      );
    }
    return shader;
  };

  const initialize = () => {
    releaseResources();
    let vertex: WebGLShader | null = null;
    let fragment: WebGLShader | null = null;
    try {
      vertex = compileShader(gl.VERTEX_SHADER, VERTEX_SOURCE);
      fragment = compileShader(
        gl.FRAGMENT_SHADER,
        shaderFragmentSource(inspection.adaptedSource, !!currentEffectConfig, textTint),
      );
      program = gl.createProgram();
      if (!program) throw new Error('Unable to allocate a WebGL shader program.');
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        throw new Error(
          `Shader program linking failed: ${gl.getProgramInfoLog(program) || 'Unknown WebGL linker error.'}`,
        );
      }
      vertexArray = gl.createVertexArray();
      if (!vertexArray) throw new Error('Unable to allocate a WebGL vertex array.');
      timeUniform = gl.getUniformLocation(program, 'iTime');
      clockUniform = gl.getUniformLocation(program, 'iClock');
      resolutionUniform = gl.getUniformLocation(program, 'iResolution');
      channelResolutionUniform = gl.getUniformLocation(program, 'iChannelResolution[0]');
      effectBlendUniform = currentEffectConfig
        ? gl.getUniformLocation(program, 'ografEffectBlendMode')
        : null;
      effectOpacityUniform = currentEffectConfig
        ? gl.getUniformLocation(program, 'ografEffectOpacity')
        : null;
      parameterUniforms.clear();
      for (const parameter of inspection.parameters) {
        parameterUniforms.set(parameter.name, gl.getUniformLocation(program, parameter.name));
      }
      const limits = gl.getParameter(gl.MAX_VIEWPORT_DIMS) as Int32Array;
      const maxAxis = Math.min(
        MAX_SHADER_BACKING_AXIS,
        gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number,
        gl.getParameter(gl.MAX_TEXTURE_SIZE) as number,
        limits[0]!,
        limits[1]!,
      );
      const backing = shaderBackingSize(size, element.resolutionScale, maxAxis);
      canvas.width = backing.width;
      canvas.height = backing.height;
      // Quantize shader output into one owned RGBA8 target. Browser default framebuffers can
      // change presentation formats after the first composite, producing one-byte differences
      // across otherwise identical seeks. Blitting already-quantized pixels avoids that path.
      colorTexture = gl.createTexture();
      framebuffer = gl.createFramebuffer();
      if (!colorTexture || !framebuffer)
        throw new Error('Unable to allocate a shader frame target.');
      gl.bindTexture(gl.TEXTURE_2D, colorTexture);
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, canvas.width, canvas.height);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, colorTexture, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
        throw new Error('Shader RGBA8 frame target is incomplete.');
      }
      gl.bindTexture(gl.TEXTURE_2D, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      coverageTexture = gl.createTexture();
      if (!coverageTexture) throw new Error('Unable to allocate shader fill coverage.');
      uploadCoverage();
      gl.useProgram(program);
      gl.uniform1i(gl.getUniformLocation(program, 'ografCoverageSampler'), 0);
      if (textTint) {
        textTintTexture = gl.createTexture();
        if (!textTintTexture) throw new Error('Unable to allocate text tint coverage.');
        uploadTextTint();
        gl.uniform1i(gl.getUniformLocation(program, 'ografTextTintSampler'), 2);
      }
      if (element.inputImage || currentEffectConfig) {
        inputTexture = gl.createTexture();
        if (!inputTexture) throw new Error('Unable to allocate shader iChannel0 texture.');
        uploadInputImage();
        gl.uniform1i(gl.getUniformLocation(program, 'iChannel0'), 1);
      }
      gl.disable(gl.BLEND);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.SCISSOR_TEST);
      gl.disable(gl.DITHER);
      error = null;
      ownError = 0;
      reportError(null);
    } catch (cause) {
      releaseResources();
      throw cause;
    } finally {
      if (vertex) gl.deleteShader(vertex);
      if (fragment) gl.deleteShader(fragment);
    }
  };

  const checkReady = () => {
    if (disposed) throw new Error('Shader playback has been disposed.');
    if (gl.isContextLost()) throw new ShaderContextLostError();
    if (error) throw error;
    if (!program) throw new Error('Shader background has not initialized.');
  };

  const draw = (timestampMs: number) => {
    elapsedMs = timestampMs;
    dirty = false;
    pendingShaderDraws.delete(canvas);
    checkReady();
    if (pool && (gpuCanvas.width !== canvas.width || gpuCanvas.height !== canvas.height)) {
      gpuCanvas.width = canvas.width;
      gpuCanvas.height = canvas.height;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.useProgram(program);
    gl.bindVertexArray(vertexArray);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, coverageTexture);
    // The page clock exists only on air. Seeks and captures draw the same frame the same way every time, so their
    // clock is the playback time from a fixed origin of 0.
    if (clockUniform)
      gl.uniform1f(clockUniform, shaderClockSeconds(realtimeClock() ? undefined : elapsedMs));
    if (textTint && textTintTexture) {
      gl.activeTexture(gl.TEXTURE2);
      gl.bindTexture(gl.TEXTURE_2D, textTintTexture);
    }
    gl.uniform1f(timeUniform, shaderTimeSeconds(elapsedMs, currentElement.speed));
    gl.uniform3f(resolutionUniform, canvas.width, canvas.height, 1);
    if ((element.inputImage || currentEffectConfig) && inputTexture) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, inputTexture);
      gl.uniform3f(
        channelResolutionUniform,
        externalInputSource
          ? Number((externalInputSource as { width?: number }).width) || 1
          : inputImage?.naturalWidth || 1,
        externalInputSource
          ? Number((externalInputSource as { height?: number }).height) || 1
          : inputImage?.naturalHeight || 1,
        1,
      );
    }
    if (currentEffectConfig) {
      gl.uniform1i(effectBlendUniform, EFFECT_BLEND_INDEX[currentEffectConfig.blendMode]);
      gl.uniform1f(effectOpacityUniform, currentEffectConfig.blendOpacity);
    }
    for (const parameter of inspection.parameters) {
      const location = parameterUniforms.get(parameter.name) ?? null;
      const value = parameterValues[parameter.name]!;
      switch (parameter.glslType) {
        case 'float':
          gl.uniform1f(location, value as number);
          break;
        case 'int':
          gl.uniform1i(location, value as number);
          break;
        case 'bool':
          gl.uniform1i(location, value ? 1 : 0);
          break;
        case 'vec2':
          gl.uniform2fv(location, value as number[]);
          break;
        case 'vec3':
          gl.uniform3fv(location, value as number[]);
          break;
        case 'vec4':
          gl.uniform4fv(location, value as number[]);
          break;
      }
    }
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, framebuffer);
    gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
    gl.blitFramebuffer(
      0,
      0,
      canvas.width,
      canvas.height,
      0,
      0,
      canvas.width,
      canvas.height,
      gl.COLOR_BUFFER_BIT,
      gl.NEAREST,
    );
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (destination) {
      destination.clearRect(0, 0, canvas.width, canvas.height);
      destination.drawImage(gpuCanvas, 0, 0);
    }
    submittedRevision += 1;
  };

  const checkFrameError = () => {
    const code = ownError || (pool?.several ? 0 : gl.getError());
    if (code) {
      if (gl.isContextLost()) throw new ShaderContextLostError();
      error = new Error(`Shader frame rendering failed (WebGL error ${code}).`);
      reportError(error);
      throw error;
    }
  };
  // WebGL has one error state per context and does not say which draw an error came from. On a context that several
  // graphics use, a layer reads it before and after its own work and keeps what it finds until a caller waits for it.
  const alone = (work: () => void) => {
    if (!pool?.several) return work();
    // Every read returns one kind of error; there are six.
    for (let kind = 0; kind < 6 && gl.getError(); kind++);
    work();
    keepError(gl.getError());
  };
  const drawAlone = (timestampMs: number, prepare?: () => void) => {
    alone(() => {
      prepare?.();
      draw(timestampMs);
    });
    unread = false;
  };
  const loopHost = (scope as { host?: object } | null)?.host;
  // A playback frame does not read: that waits for the GPU process, in every frame. What it drew is drawn once more
  // when a caller waits for the layer. An upload is not repeated, so its error in a playback frame is not reported.
  // The templates of a coordinated set do not carry the realtime mark, so their frames are checked like a request.
  const playing = () => !!scope && prefersDirectContexts(scope) && isFrameWork();
  const upload = (work: () => void) => {
    if (playing()) return work();
    markShaderSourceChanged(canvas);
    alone(work);
  };
  const render = (timestampMs: number) => {
    // The frame may be the first to draw an update that a caller waits for.
    if (!playing() || (dirty && !dirtyFromFrame)) return drawAlone(timestampMs);
    draw(timestampMs);
    unread = !!pool?.several;
  };

  const completeFrame = (): Promise<void> => {
    try {
      checkReady();
      // The caller gets the pixels of the last update, also when no content frame ran since.
      if (dirty || unread) drawAlone(elapsedMs);
    } catch (cause) {
      return Promise.reject(cause);
    }
    const revision = submittedRevision;
    if (revision <= completedRevision) return Promise.resolve();
    const existing = completions.get(revision);
    if (existing) return existing.promise;
    // Realtime draws stay asynchronous. Fences are inserted only when OGraf requests an exact
    // completed frame (seek, resource preparation, or capture), never for each animation tick.
    const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!sync) return Promise.reject(new Error('Unable to allocate a shader completion fence.'));
    gl.flush();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let settled = false;
    let resolveCompletion!: () => void;
    let rejectCompletion!: (error: Error) => void;
    const promise = new Promise<void>((resolve, reject) => {
      resolveCompletion = resolve;
      rejectCompletion = reject;
    });
    const settle = (failure?: Error) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      gl.deleteSync(sync);
      completions.delete(revision);
      if (failure) rejectCompletion(failure);
      else {
        completedRevision = Math.max(completedRevision, revision);
        resolveCompletion();
      }
    };
    completions.set(revision, { promise, cancel: settle });
    const deadline = Date.now() + 30_000;
    const poll = () => {
      try {
        checkReady();
        const status = gl.clientWaitSync(sync, 0, 0);
        if (status === gl.ALREADY_SIGNALED || status === gl.CONDITION_SATISFIED) {
          checkFrameError();
          settle();
        } else if (status === gl.WAIT_FAILED) {
          checkFrameError();
          throw new Error('Shader GPU completion wait failed.');
        } else if (Date.now() >= deadline) {
          throw new Error('Shader GPU frame did not complete within 30000 ms.');
        } else timer = setTimeout(poll, 0);
      } catch (cause) {
        const failure = cause instanceof Error ? cause : new Error(String(cause));
        if (!disposed && !(failure instanceof ShaderContextLostError) && error !== failure) {
          error = failure;
          reportError(error);
        }
        settle(failure);
      }
    };
    // The browser may have queued commands not yet visible to the GPU. Yield before the first
    // zero-timeout poll, so completion never spins or blocks the main thread awaiting the GPU.
    timer = setTimeout(poll, 0);
    return promise;
  };

  const cancelCompletions = (failure: Error) => {
    for (const completion of [...completions.values()]) completion.cancel(failure);
  };

  const updateParameters = (nextElement: ShaderPaint) => {
    if (
      nextElement.fragmentSource !== element.fragmentSource ||
      nextElement.resolutionScale !== element.resolutionScale ||
      !sameInputImage(nextElement.inputImage, element.inputImage)
    ) {
      throw new Error('Shader source or resolution changes require a new renderer.');
    }
    const nextInspection = inspectShaderElement(nextElement, { channel0Provided: !!effectConfig });
    if (!nextInspection.valid) throw new Error(nextInspection.errors.join('\n'));
    const nextValues = resolveShaderParameters(nextElement);
    // Validate the whole patch before changing live uniforms. A bad data update leaves the last
    // successful frame usable and can be corrected without replacing its WebGL context.
    currentElement = nextElement;
    parameterValues = nextValues;
    if (!playing()) markShaderSourceChanged(canvas);
    if (coalesceUpdates()) scheduleFlush();
    else render(elapsedMs);
  };

  // A realtime graphic's data updates can arrive faster than the display refreshes, and its content loop draws every
  // shader layer each frame. While that loop is running and has not drawn the coming frame yet, a parameter change
  // only marks the layer dirty and the loop draws it. In every other case the update draws at once, as it always
  // did: a non-realtime graphic, a stopped loop, or an update that arrives after the loop's draw in the same frame.
  // The mode is read on each update.
  const coalesceUpdates = () =>
    !!scope && prefersDirectContexts(scope) && shaderLoopWillDraw(loopHost);
  let dirty = false;
  /** Every update that waits for its draw came from a playback frame. */
  let dirtyFromFrame = true;
  let flushHandle = 0;
  const flushView = canvas.ownerDocument.defaultView ?? globalThis;
  const tick = (timestampMs: number) => render(timestampMs);
  const drawNow = () => {
    if (!dirty || disposed) return;
    try {
      runWork(dirtyFromFrame, () => render(elapsedMs));
    } catch (cause) {
      if (!(cause instanceof ShaderContextLostError))
        reportError(cause instanceof Error ? cause : new Error(String(cause)));
    }
  };
  const flush = () => {
    flushHandle = 0;
    // The loop was to draw these parameters and its draw clears the mark. It runs before this callback in a frame,
    // so a layer that is still marked was skipped by the loop, or the loop stopped.
    drawNow();
  };
  const scheduleFlush = () => {
    dirtyFromFrame = isFrameWork() && (!dirty || dirtyFromFrame);
    dirty = true;
    pendingShaderDraws.set(canvas, drawNow);
    if (flushHandle) return;
    if (typeof flushView.requestAnimationFrame === 'function')
      flushHandle = flushView.requestAnimationFrame(flush);
    else render(elapsedMs);
  };

  const lost = (event: Event) => {
    event.preventDefault();
    if (!group.lost) {
      group.lost = true;
      lostShaderContexts += 1;
    }
    contextRecord.lost = true;
    canvas.dataset.ografShaderPaused = 'true';
    updatePausedOwner();
    notifyShaderContexts();
    emitShaderContextEvent(canvas, 'lost');
    cancelCompletions(new ShaderContextLostError());
    // Context loss invalidates every GPU object; restored contexts must use fresh handles.
    program = null;
    vertexArray = null;
    colorTexture = null;
    coverageTexture = null;
    textTintTexture = null;
    inputTexture = null;
    framebuffer = null;
    timeUniform = null;
    clockUniform = null;
    resolutionUniform = null;
    channelResolutionUniform = null;
    effectBlendUniform = null;
    effectOpacityUniform = null;
    parameterUniforms.clear();
    error = new ShaderContextLostError();
    reportError(error);
  };
  const restored = () => {
    if (disposed) return;
    try {
      drawAlone(elapsedMs, initialize);
      if (group.lost) {
        group.lost = false;
        lostShaderContexts -= 1;
      }
      contextRecord.lost = false;
      delete canvas.dataset.ografShaderPaused;
      updatePausedOwner();
      notifyShaderContexts();
      emitShaderContextEvent(canvas, 'restored');
    } catch (cause) {
      error = cause instanceof Error ? cause : new Error(String(cause));
      reportError(error);
    }
  };
  gpuCanvas.addEventListener('webglcontextlost', lost);
  gpuCanvas.addEventListener('webglcontextrestored', restored);

  const dispose = () => {
    if (disposed) return;
    disposed = true;
    if (flushHandle) flushView.cancelAnimationFrame?.(flushHandle);
    flushHandle = 0;
    pendingShaderDraws.delete(canvas);
    shaderContexts.delete(contextRecord);
    updatePausedOwner();
    group.count -= 1;
    if (group.count === 0) {
      if (group.lost) lostShaderContexts -= 1;
      physicalContexts.delete(gl);
    }
    delete canvas.dataset.ografShaderPaused;
    delete canvas.dataset.ografShaderBackend;
    notifyShaderContexts();
    cancelCompletions(new Error('Shader playback has been disposed.'));
    gpuCanvas.removeEventListener('webglcontextlost', lost);
    gpuCanvas.removeEventListener('webglcontextrestored', restored);
    if (inputImage) {
      inputImage.onload = null;
      inputImage.onerror = null;
    }
    settleInputReady();
    releaseResources();
    // Browsers cap simultaneous contexts; return this one when a layer is removed/recompiled.
    pool?.layers.delete(keepError);
    if (pool?.several && pool.layers.size > 0) {
      const [first, ...others] = pool.layers.values();
      if (!others.length || (first && others.every((other) => other === first))) {
        // One graphic is left and owns every error from here on. What is on the context now has no known owner.
        for (let kind = 0; kind < 6 && pool.gl.getError(); kind++);
        pool.several = false;
      }
    }
    if (!pool || pool.layers.size === 0) {
      loseContextExtension?.loseContext();
      if (pool) pageSurfaces.delete(pool);
    }
    // A graphic without layers there chooses again the next time, also while others still use that context.
    if (
      scope &&
      pool &&
      sharedContexts.get(scope) === pool &&
      ![...pool.layers.values()].includes(scope)
    )
      sharedContexts.delete(scope);
    if (!pool) {
      directPageBudget.count = Math.max(0, directPageBudget.count - 1);
      if (scope) directContexts.set(scope, Math.max(0, (directContexts.get(scope) ?? 1) - 1));
    }
    canvas.width = 1;
    canvas.height = 1;
  };
  try {
    // Validate the initial submission once; normal realtime draws avoid synchronous error reads.
    drawAlone(0, initialize);
    checkFrameError();
    // Shared GPU scopes present each shader through a Canvas2D copy. Pixel inspection must read
    // that retained image, rather than requesting an incompatible WebGL context on this canvas.
    canvas.dataset.ografShaderBackend = destination ? 'canvas2d' : 'webgl2';
  } catch (cause) {
    dispose();
    throw cause;
  }
  if (inputImage && element.inputImage) {
    inputImage.onload = () => {
      if (disposed) return settleInputReady();
      try {
        markShaderSourceChanged(canvas);
        drawAlone(elapsedMs, uploadInputImage);
      } catch (cause) {
        error = cause instanceof Error ? cause : new Error(String(cause));
        reportError(error);
      } finally {
        settleInputReady();
      }
    };
    inputImage.onerror = () => {
      error = new Error('Shader iChannel0 input image could not be decoded.');
      reportError(error);
      settleInputReady();
    };
    inputImage.decoding = 'async';
    inputImage.src = element.inputImage.source;
  }
  const setCoverage = (source: TexImageSource | null) => {
    coverageSource = source;
    checkReady();
    upload(uploadCoverage);
  };
  const setTextTint = (source: TexImageSource | null) => {
    if (!textTint) throw new Error('Experimental text tint was not enabled for this shader.');
    textTintSource = source;
    checkReady();
    upload(uploadTextTint);
  };
  const ready = async () => {
    await inputReady;
    checkReady();
    if (dirty) drawAlone(elapsedMs);
  };
  const setInput = (source: TexImageSource) => {
    if (!currentEffectConfig) throw new Error('Only shader effects accept an incoming image.');
    externalInputSource = source;
    checkReady();
    upload(uploadInputImage);
  };
  const setEffectBlend = (config: ShaderEffectConfig) => {
    if (!currentEffectConfig) throw new Error('This shader is not an effect pass.');
    currentEffectConfig = config;
    render(elapsedMs);
  };
  return {
    render,
    tick,
    updateParameters,
    setCoverage,
    setTextTint,
    setInput,
    setEffectBlend,
    checkReady,
    ready,
    completeFrame,
    dispose,
  };
}

interface MountedShader {
  element: ShaderPaint;
  size: { width: number; height: number };
  renderer?: ShaderRenderer;
  error?: Error;
}
const mountedShaders = new WeakMap<HTMLElement, MountedShader>();

export function mountShader(
  container: HTMLElement,
  element: ShaderPaint,
  preferredSize?: { width: number; height: number },
  requireCoverage = false,
  textTint = false,
): void {
  const canvas = container.ownerDocument.createElement('canvas');
  canvas.dataset.ografShaderCanvas = 'true';
  canvas.dataset.ografShader = 'true';
  Object.assign(canvas.style, {
    display: 'block',
    width: '100%',
    height: '100%',
    pointerEvents: 'none',
  });
  container.appendChild(canvas);
  const size = preferredSize ?? {
    width: container.clientWidth || Number.parseFloat(container.style.width) || 1,
    height: container.clientHeight || Number.parseFloat(container.style.height) || 1,
  };
  const mounted: MountedShader = { element, size };
  mountedShaders.set(container, mounted);
  const displayError = (error: Error | null) => {
    container.querySelector('[data-ograf-shader-error-message]')?.remove();
    if (!error) {
      delete container.dataset.ografShaderError;
      return;
    }
    container.dataset.ografShaderError = error.message;
    const message = container.ownerDocument.createElement('div');
    message.dataset.ografShaderErrorMessage = 'true';
    message.setAttribute('role', 'alert');
    message.textContent = error.message;
    Object.assign(message.style, {
      position: 'absolute',
      inset: '0',
      padding: '12px',
      background: '#321b26',
      color: '#ffbed2',
      font: '12px monospace',
      overflow: 'auto',
      whiteSpace: 'pre-wrap',
    });
    container.appendChild(message);
  };
  try {
    mounted.renderer = createShaderRenderer(
      canvas,
      element,
      size,
      displayError,
      requireCoverage,
      undefined,
      undefined,
      textTint,
    );
  } catch (cause) {
    mounted.error = cause instanceof Error ? cause : new Error(String(cause));
    displayError(mounted.error);
  }
}

/** Returns false only when a new shader program/backing is needed. Value updates retain time. */
export function updateShaderParameters(
  container: HTMLElement,
  element: ShaderPaint,
  preferredSize?: { width: number; height: number },
): boolean {
  const mounted = mountedShaders.get(container);
  if (
    !mounted?.renderer ||
    mounted.element.fragmentSource !== element.fragmentSource ||
    mounted.element.resolutionScale !== element.resolutionScale ||
    !sameInputImage(mounted.element.inputImage, element.inputImage) ||
    (preferredSize &&
      (mounted.size.width !== preferredSize.width || mounted.size.height !== preferredSize.height))
  )
    return false;
  mounted.renderer.updateParameters(element);
  mounted.element = element;
  return true;
}

export function setShaderCoverage(container: HTMLElement, source: TexImageSource | null): void {
  const mounted = mountedShaders.get(container);
  if (!mounted?.renderer) throw mounted?.error ?? new Error('Shader fill is not mounted.');
  mounted.renderer.setCoverage(source);
}

/** Experimental text-only path; validation must still reject unsupported paint combinations. */
export function setShaderTextTint(container: HTMLElement, source: TexImageSource | null): void {
  const mounted = mountedShaders.get(container);
  if (!mounted?.renderer) throw mounted?.error ?? new Error('Shader fill is not mounted.');
  mounted.renderer.setTextTint(source);
}

export function renderShaderAtTime(container: HTMLElement, elapsedMs: number): void {
  const mounted = mountedShaders.get(container);
  if (!mounted) throw new Error('Shader background is not mounted.');
  if (mounted.error) throw mounted.error;
  mounted.renderer?.tick(elapsedMs);
}

export async function waitForShadersReady(root: ParentNode): Promise<void> {
  const renderers = [root, ...root.querySelectorAll<HTMLElement>('*')].flatMap((element) => {
    const mounted = mountedShaders.get(element as HTMLElement);
    if (mounted?.error) throw mounted.error;
    return mounted?.renderer ? [mounted.renderer] : [];
  });
  await Promise.all(renderers.map((renderer) => renderer.ready()));
}

/** Ensures exact shader pixels after the final requested frame, without blocking realtime draws. */
export async function waitForShadersComplete(root: ParentNode): Promise<void> {
  const renderers = [root, ...root.querySelectorAll<HTMLElement>('*')].flatMap((element) => {
    const mounted = mountedShaders.get(element as HTMLElement);
    if (mounted?.error) throw mounted.error;
    return mounted?.renderer ? [mounted.renderer] : [];
  });
  await Promise.all(renderers.map((renderer) => renderer.completeFrame()));
}

export function disposeShader(container: HTMLElement): void {
  mountedShaders.get(container)?.renderer?.dispose();
  mountedShaders.delete(container);
  delete container.dataset.ografShaderError;
}
