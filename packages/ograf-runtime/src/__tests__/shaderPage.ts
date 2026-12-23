import { setMaxListeners } from 'node:events';
import { vi } from 'vitest';
import { mockCanvas } from './mockShaderCanvas';

// Keep the clock stopped until the test explicitly presents a frame.
const frames = new Map<number, FrameRequestCallback>();
let nextId = 0;
export function takeFrame() {
  const callbacks = [...frames.values()];
  frames.clear();
  return () => {
    for (const callback of callbacks) callback(performance.now() + 250);
  };
}
export function frame() {
  takeFrame()();
}

const key = (attribute: string) =>
  attribute.replace(/^data-/, '').replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

/** A DOM tree with real parentage. In particular a detached canvas has no shadow host. */
class NodeStub extends EventTarget {
  constructor(
    readonly tagName = 'DIV',
    readonly nodeType = 1,
  ) {
    super();
  }
  ownerDocument = document;
  childNodes: NodeStub[] = [];
  data = '';
  get children() {
    return this.childNodes.filter((child) => child.nodeType === 1);
  }
  get textContent(): string {
    return this.nodeType === 3
      ? this.data
      : this.childNodes.map((child) => child.textContent).join('');
  }
  set textContent(text: string) {
    if (this.nodeType === 3) this.data = text;
    else this.replaceChildren(...(text ? [createTextNode(text)] : []));
  }
  parentNode: NodeStub | null = null;
  shadowRoot: NodeStub | null = null;
  dataset: Record<string, string> = {};
  style = {
    display: '',
    opacity: '',
    get cssText() {
      return this.opacity;
    },
    set cssText(value: string) {
      this.opacity = value;
    },
    setProperty: vi.fn(),
    removeProperty: vi.fn(),
  };
  clientWidth = 640;
  clientHeight = 360;
  get firstElementChild(): NodeStub | null {
    return this.children[0] ?? null;
  }
  get parentElement(): NodeStub | null {
    return this.parentNode?.nodeType === 1 ? this.parentNode : null;
  }
  getRootNode(): NodeStub {
    return this.parentNode?.getRootNode() ?? this;
  }
  attachShadow() {
    this.shadowRoot = Object.assign(new NodeStub('#document-fragment', 11), { host: this });
    return this.shadowRoot;
  }
  remove() {
    if (this.parentNode)
      this.parentNode.childNodes.splice(this.parentNode.childNodes.indexOf(this), 1);
    this.parentNode = null;
  }
  insertBefore(child: NodeStub, before: NodeStub | null) {
    if (child.nodeType === 11) {
      for (const node of child.childNodes.slice()) this.insertBefore(node, before);
      return child;
    }
    child.remove();
    child.parentNode = this;
    this.childNodes.splice(
      before ? this.childNodes.indexOf(before) : this.childNodes.length,
      0,
      child,
    );
    return child;
  }
  appendChild(child: NodeStub) {
    return this.insertBefore(child, null);
  }
  append(...nodes: (NodeStub | string)[]) {
    nodes.forEach((node) =>
      this.appendChild(typeof node === 'string' ? createTextNode(node) : node),
    );
  }
  replaceChild(child: NodeStub, previous: NodeStub) {
    this.insertBefore(child, previous);
    previous.remove();
    return previous;
  }
  replaceChildren(...nodes: NodeStub[]) {
    while (this.childNodes.length) this.childNodes[0]!.remove();
    this.append(...nodes);
  }
  replaceWith(child: NodeStub) {
    this.parentNode?.insertBefore(child, this);
    this.remove();
  }
  setAttribute(name: string, value: string) {
    this.dataset[key(name)] = String(value);
  }
  getAttribute(name: string) {
    return this.dataset[key(name)] ?? null;
  }
  hasAttribute(name: string) {
    return this.getAttribute(name) !== null;
  }
  removeAttribute(name: string) {
    delete this.dataset[key(name)];
  }
  toggleAttribute(name: string, enabled: boolean) {
    if (enabled) this.setAttribute(name, '');
    else this.removeAttribute(name);
    return enabled;
  }
  matches(selector: string) {
    return selector.split(',').some((part) => {
      const token = part.trim();
      const match = /^\[([\w-]+)(?:="([^"]*)")?\]$/.exec(token);
      if (!match) return token === '*' || token.toUpperCase() === this.tagName;
      return match[2] === undefined
        ? this.hasAttribute(match[1]!)
        : this.getAttribute(match[1]!) === match[2];
    });
  }
  closest(selector: string): NodeStub | null {
    return this.matches(selector) ? this : (this.parentNode?.closest(selector) ?? null);
  }
  querySelectorAll(selector: string): NodeStub[] {
    return this.children.flatMap((child) => [
      ...(child.matches(selector) ? [child] : []),
      ...child.querySelectorAll(selector),
    ]);
  }
  querySelector(selector: string) {
    return this.querySelectorAll(selector)[0] ?? null;
  }
  contains(node: NodeStub) {
    return this === node || this.querySelectorAll('*').includes(node);
  }
  getAnimations() {
    return [];
  }
}

function createTextNode(data: string) {
  return Object.assign(new NodeStub('#text', 3), { data });
}

// The animator collects nodes before replacing text with a fragment of glyph spans.
function createTreeWalker(root: NodeStub, whatToShow = 0xffffffff) {
  function* walk(parent: NodeStub): Generator<NodeStub> {
    for (const child of parent.childNodes) {
      if (whatToShow & (1 << (child.nodeType - 1))) yield child;
      yield* walk(child);
    }
  }
  const nodes = walk(root);
  return { nextNode: () => nodes.next().value ?? null };
}

type Picture = {
  gpu: GPU;
  gain: number | undefined;
  time: number | undefined;
  coverage: unknown;
  tint: unknown;
  image: unknown;
  effectCapture: Surface | undefined;
  serial: number;
};

export class Surface extends NodeStub {
  private w = 300;
  private h = 150;
  get width() {
    return this.w;
  }
  set width(value: number) {
    this.w = value;
    this.picture = undefined;
  }
  get height() {
    return this.h;
  }
  set height(value: number) {
    this.h = value;
    this.picture = undefined;
  }
  gpu?: GPU;
  picture: Picture | undefined;
  copiedFrom?: Surface;
  // Retain the last shader contribution through blending and the final alpha mask.
  effectInput: Surface | undefined;
  // Detached factory outputs cannot be identified by their position in the tree.
  isOutput = false;
  refuse2D = false;
  private destination?: { clearRect(): void; drawImage(source: Surface): void };
  constructor() {
    super('CANVAS');
    // One loss listener per shader on a shared canvas is normal in these fan-out tests.
    setMaxListeners(100, this);
  }
  getContext(kind: string) {
    if (kind === '2d' && !this.gpu && !this.refuse2D && !page.refuse2D)
      return (this.destination ??= {
        clearRect: () => {
          this.picture = undefined;
          this.effectInput = undefined;
        },
        drawImage: (source) => {
          this.picture = source.picture;
          this.copiedFrom = source;
          if (source.effectInput) this.effectInput = source.effectInput;
          // Count the stage's own WebGL presentation, before later 2D blending.
          if (
            this.dataset.ografShaderEffectStage &&
            source.gpu &&
            source.picture?.image instanceof Surface
          ) {
            page.effectDraws++;
            const capture = source.picture.effectCapture;
            this.effectInput = capture;
            if (capture) page.effectCaptures.add(capture);
          }
        },
      });
    if (kind !== 'webgl2' || this.destination || page.refuseGL) return null;
    if (!this.gpu) {
      if (page.refuseNextGL) {
        page.refuseNextGL = false;
        return null;
      }
      this.gpu = new GPU(this);
      page.reserve(this.gpu);
    }
    return this.gpu.gl;
  }
}

class GPU {
  private fixture = mockCanvas();
  gl = this.fixture.gl;
  releases = this.fixture.loseContext;
  lost = false;
  private errors = new Set<number>();
  peakFlags = 0;
  serial = 0;
  fenced = 0;
  readonly outputRoot: NodeStub | undefined;
  constructor(readonly surface: Surface) {
    if (surface.isOutput || surface.parentNode || surface.dataset.ografShaderCanvas)
      this.outputRoot = surface.getRootNode();
    const gl = this.gl;
    Object.assign(gl, { canvas: surface });
    // A repeated error coalesces, but distinct flags need separate reads.
    gl.getError.mockImplementation(() => {
      const code = this.errors.values().next().value;
      if (code === undefined) return gl.NO_ERROR;
      this.errors.delete(code);
      return code;
    });
    const scalars = new Map<string, number>();
    const bound = new Map<number, object>();
    const textures = new Map<object, unknown>();
    const captures = new Map<object, Surface>();
    let unit = gl.TEXTURE0;
    gl.activeTexture.mockImplementation((value) => {
      unit = value;
    });
    gl.bindTexture.mockImplementation((_, texture) => {
      bound.set(unit, texture);
    });
    gl.texStorage2D.mockImplementation(() => {
      if (page.setupError) {
        this.errors.add(page.setupError);
        page.setupError = 0;
      }
    });
    gl.texImage2D.mockImplementation((...args) => {
      if (args.length === 6 && unit === gl.TEXTURE1 && args[5] instanceof Surface) {
        // The effect reuses its padded canvas. Snapshot the captured source at upload.
        const texture = bound.get(unit)!;
        if (args[5].copiedFrom) captures.set(texture, args[5].copiedFrom);
        else captures.delete(texture);
        page.effectUploads++;
        if (page.failUpload === 'effect') {
          this.errors.add(1282);
          page.failUpload = undefined;
        }
      }
      if (page.failMaskFor && args.length === 6 && args[5]?.maskOwner === page.failMaskFor) {
        this.errors.add(1282);
        page.failMaskFor = undefined;
      }
      if (
        args.length === 6 &&
        ((page.failUpload === 'tint' && unit === gl.TEXTURE2) ||
          (page.failUpload === 'image' && args[5] instanceof InputImage && args[5].complete))
      ) {
        this.errors.add(1282);
        page.failUpload = undefined;
      }
      textures.set(bound.get(unit)!, args.length === 6 ? args[5] : undefined);
    });
    gl.uniform1f.mockImplementation((location, value) => {
      scalars.set(location.name, value);
    });
    let drawn: Picture | undefined;
    gl.drawArrays.mockImplementation(() => {
      if (
        page.drawError &&
        (page.drawErrorGain === undefined || page.drawErrorGain === scalars.get('gain'))
      ) {
        page.faultPhase = scalars.get('phase');
        this.errors.add(page.drawError);
        page.drawError = 0;
      }
      if (page.failGain !== undefined && scalars.get('gain') === page.failGain) {
        for (const code of page.loopErrors) this.errors.add(code);
        this.peakFlags = Math.max(this.peakFlags, this.errors.size);
        page.faults++;
      }
      page.drawGains.push(scalars.get('gain'));
      this.serial++;
      drawn = {
        gpu: this,
        serial: this.serial,
        gain: scalars.get('gain'),
        time: scalars.get('iTime'),
        coverage: textures.get(bound.get(gl.TEXTURE0)!),
        image: textures.get(bound.get(gl.TEXTURE1)!),
        effectCapture: captures.get(bound.get(gl.TEXTURE1)!),
        tint: textures.get(bound.get(gl.TEXTURE2)!),
      };
    });
    gl.blitFramebuffer.mockImplementation(() => {
      surface.picture = drawn;
    });
    gl.fenceSync.mockImplementation(() => {
      this.fenced = this.serial;
      return {};
    });
    if (page.badCompile)
      gl.getShaderParameter.mockImplementation((shader) => shader.kind !== gl.FRAGMENT_SHADER);
    this.releases.mockImplementation(() => {
      surface.picture = undefined;
    });
  }
  lose() {
    this.errors.clear();
    this.lost = true;
    this.fixture.setContextLost(true);
    this.surface.picture = undefined;
    this.surface.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
  }
  restore() {
    this.lost = false;
    this.fixture.setContextLost(false);
    this.surface.dispatchEvent(new Event('webglcontextrestored'));
  }
}

class InputImage extends NodeStub {
  complete = false;
  naturalWidth = 0;
  naturalHeight = 0;
  onload?: () => void;
  constructor() {
    super('IMG');
  }
  set src(_value: string) {
    const finish = () => {
      this.complete = true;
      this.naturalWidth = 64;
      this.naturalHeight = 32;
      this.onload?.();
    };
    if (page.holdImages) page.decodes.push(finish);
    else queueMicrotask(finish);
  }
}

export const page = {
  contexts: [] as GPU[],
  get live() {
    return this.contexts.filter((gpu) => !gpu.releases.mock.calls.length && !gpu.lost);
  },
  // Loss is reversible. Only an explicit release frees a reservation.
  reserve(gpu: GPU) {
    this.contexts.push(gpu);
    const held = this.contexts.filter((ctx) => !ctx.releases.mock.calls.length);
    const own = held.filter((ctx) => ctx.outputRoot);
    this.peak = Math.max(this.peak, held.length);
    this.peakOwn = Math.max(this.peakOwn, own.length);
    if (gpu.outputRoot) {
      const local = own.filter((ctx) => ctx.outputRoot === gpu.outputRoot);
      this.peakPerGraphic = Math.max(this.peakPerGraphic, local.length);
    }
  },
  peak: 0,
  peakOwn: 0,
  peakPerGraphic: 0,
  refuseNextGL: false,
  setupError: 0,
  failMaskFor: undefined as Node | undefined,
  refuse2D: false,
  refuseGL: false,
  badCompile: false,
  drawError: 0,
  faultPhase: undefined as number | undefined,
  drawErrorGain: undefined as number | undefined,
  failGain: undefined as number | undefined,
  faults: 0,
  drawGains: [] as (number | undefined)[],
  loopErrors: [1282],
  effectUploads: 0,
  effectCaptures: new Set<Surface>(),
  failUpload: undefined as 'tint' | 'image' | 'effect' | undefined,
  effectDraws: 0,
  holdImages: false,
  decodes: [] as (() => void)[],
  reset() {
    this.contexts = [];
    this.peak = this.peakOwn = this.peakPerGraphic = 0;
    this.setupError = this.drawError = this.faults = 0;
    this.faultPhase = undefined;
    this.drawErrorGain = this.failGain = this.failUpload = undefined;
    this.effectDraws = this.effectUploads = 0;
    this.drawGains = [];
    this.effectCaptures.clear();
    this.loopErrors = [1282];
    this.failMaskFor = undefined;
    this.refuseNextGL = false;
    this.refuse2D = this.refuseGL = this.badCompile = this.holdImages = false;
    this.decodes = [];
    frames.clear();
  },
};

export function installPage() {
  vi.stubGlobal('getComputedStyle', (node: NodeStub) => node.style);
  vi.stubGlobal('HTMLElement', NodeStub);
  vi.stubGlobal('HTMLCanvasElement', Surface);
  vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
    frames.set(++nextId, callback);
    return nextId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => frames.delete(id));
  vi.stubGlobal('document', {
    defaultView: globalThis,
    styleSheets: [],
    createTreeWalker,
    createTextNode,
    createDocumentFragment: () => new NodeStub('#document-fragment', 11),
    createElement: (tag: string) => {
      if (tag === 'canvas') return new Surface();
      if (tag === 'img') return new InputImage();
      return new NodeStub(tag.toUpperCase());
    },
  });
}
