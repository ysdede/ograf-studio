import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';
import {
  createComposition,
  createDefaultTransform,
  createFieldDefinition,
  createImageLayer,
  createImageSequenceElement,
  createLayerOfKind,
  createLayerKeyframe,
  createLayerLoopClip,
  createLayerPropertyKeyframe,
  createShaderPaint,
  defaultTransformForRole,
  getElementShaderPaint,
  applyShaderAnimationValues,
  sampleShaderAnimationValues,
  createTextElement,
  createLayerVisualRule,
  createLayerModifier,
  type Asset,
  type FieldValue,
} from '@ograf-editor/scene-model';
import { compileDescriptor } from '@ograf-editor/codegen';

const runtime = vi.hoisted(() => {
  vi.stubGlobal('HTMLElement', class {});
  return {
    paint: vi.fn(),
    time: vi.fn(),
    ready: vi.fn(async () => {}),
    deterministic: vi.fn(),
    pattern: vi.fn(),
    presentation: vi.fn(),
  };
});
vi.mock('@ograf-editor/ograf-runtime', async (original) => ({
  ...(await original<typeof import('@ograf-editor/ograf-runtime')>()),
  applyAnimatedPaint: runtime.paint,
  renderAnimatedElementAtTime: runtime.time,
  waitForElementContentReady: runtime.ready,
  setLottieDeterministicRendering: runtime.deterministic,
  renderPatternAtElapsed: runtime.pattern,
  applyCompiledLayerVisualState: runtime.presentation,
}));
afterAll(() => vi.unstubAllGlobals());
import {
  sampleCompiledLayerVisualState,
  compiledLoopElapsedFrames,
  visualRuleLayerVisible,
  expandRuntimeCollections,
} from '@ograf-editor/ograf-runtime';
import {
  resolveTextMeasurementElement,
  applyCaptureAutoLayout,
  captureMeasurementLayerIds,
  captureContentLayerIds,
  frameTextForMeasurement,
  measuredTextStrokeWidth,
  settleCaptureVisualRules,
  renderCaptureElementFrame,
  resolveCaptureElement,
  settleCaptureContent,
  resolveCaptureFrameLayout,
  compileTextMeasurement,
} from './agentCapture';
import { inferResolvedFamily, rasterize } from './agentCapture';
import { getFontEmbedCSS, toCanvas } from 'html-to-image';
import { captureMaskedCanvas } from './maskedCapture';
import { acquireProjectFonts } from './projectFonts';
vi.mock('html-to-image', () => ({ getFontEmbedCSS: vi.fn(), toCanvas: vi.fn() }));
vi.mock('./maskedCapture', () => ({ captureMaskedCanvas: vi.fn() }));

describe('static authoring capture Functions boundary', () => {
  it('resolves static capture bindings from authored defaults without executing Functions or changing export metadata', () => {
    const field = createFieldDefinition('number', {
      key: 'score',
      defaultValue: 42,
      exposeToOgraf: false,
    });
    const label = createLayerOfKind('text');
    label.bindings = [{ fieldId: field.id, targetProperty: 'content' }];
    const composition = createComposition({
      layers: [label],
      dataFields: [field],
      functions: [
        {
          type: 'javascript',
          version: 1,
          id: 'logic',
          name: 'Logic',
          enabled: true,
          source: '(()=>{ throw new Error("Authoring capture must not execute this source"); })()',
          inputs: { score: field.id },
          outputs: { score: field.id },
          actions: [],
          initialState: { started: false },
        },
      ],
    });
    const before = structuredClone(composition);
    const exported = compileDescriptor(composition);
    const defaults = Object.fromEntries(
      composition.dataFields.map((field) => [field.key, field.defaultValue]),
    );
    const rendered = resolveCaptureElement(exported.layers[0]!, defaults, composition);
    expect(rendered).toMatchObject({ type: 'text', content: '42' });
    expect(exported.functions).toHaveLength(1);
    expect(exported.dataDefaults?.score).toBe(42);
    expect(composition).toEqual(before);
    expect(compileDescriptor(composition).functions).toEqual(exported.functions);
  });
});

describe('text measurement source-to-runtime identity', () => {
  it('resolves collection prototype text to its first clone with bound geometry and remapped clipping', () => {
    const parent = createLayerOfKind('rectangle'),
      label = createLayerOfKind('text');
    parent.groupId = 'brick';
    label.groupId = 'brick';
    parent.clipChildren = true;
    label.parentId = parent.id;
    parent.keyframes = [
      createLayerKeyframe(0, createDefaultTransform({ x: 100, width: 200, height: 40 })),
    ];
    label.keyframes = [
      createLayerKeyframe(0, createDefaultTransform({ x: 100, width: 180, height: 30 })),
    ];
    const rows = createFieldDefinition('array', {
      key: 'bricks',
      constraints: { maxItems: 72 },
      items: createFieldDefinition('object', {
        properties: [
          createFieldDefinition('number', { key: 'width' }),
          createFieldDefinition('text', { key: 'armor' }),
        ],
      }),
      defaultValue: [{ width: 90, armor: '2' }],
    });
    label.bindings = [
      { fieldId: rows.id, targetProperty: 'content', sourcePath: ['armor'] },
      { fieldId: rows.id, targetProperty: 'layer.width', sourcePath: ['width'] },
    ];
    const composition = createComposition({
      layers: [parent, label],
      dataFields: [rows],
      runtimeCollections: [
        {
          id: 'bricks',
          name: 'Bricks',
          fieldId: rows.id,
          prototypeLayerIds: [parent.id, label.id],
          offsetPerItem: { x: 0, y: 40 },
          capacity: 72,
          overflow: 'truncate',
        },
      ],
    });
    const before = structuredClone(composition);
    const { descriptor, layer } = compileTextMeasurement(composition, label.id);
    expect(layer.id).not.toBe(label.id);
    expect(layer.collectionItem).toMatchObject({ prototypeLayerId: label.id, slot: 0 });
    expect(descriptor.layers.some((candidate) => candidate.id === layer.clipParentId)).toBe(true);
    const data = { bricks: rows.defaultValue };
    expect(resolveCaptureElement(layer, data, composition)).toMatchObject({
      type: 'text',
      content: '2',
    });
    const states = resolveCaptureFrameLayout(descriptor, 0, data);
    expect(states.get(layer.id)!.transform.width).toBe(90);
    expect(states.get(layer.clipParentId!)!.transform.width).toBe(200);
    expect(composition).toEqual(before);
  });
  it('keeps explicit guide text measurable and reports missing authored targets clearly', () => {
    const label = createLayerOfKind('text');
    label.isGuide = true;
    label.keyframes = [createLayerKeyframe(0, createDefaultTransform())];
    const composition = createComposition({ layers: [label] });
    expect(compileTextMeasurement(composition, label.id).layer.id).toBe(label.id);
    expect(() => compileTextMeasurement(composition, 'missing')).toThrow(
      'could not be compiled for measurement',
    );
  });
});

describe('capture frame geometry', () => {
  const pose = (
    layer: ReturnType<typeof createLayerOfKind>,
    x: number,
    y: number,
    width: number,
    height: number,
  ) => {
    layer.keyframes = [createLayerKeyframe(0, createDefaultTransform({ x, y, width, height }))];
    return layer;
  };

  it('arranges and justifies cards plus nested artwork before capture presentation, collapsing hidden data items', () => {
    const owner = pose(createLayerOfKind('rectangle'), 100, 200, 600, 100);
    owner.id = 'owner';
    owner.modifiers = [
      createLayerModifier('grid-arrange', { columns: 3, spreadX: 120 }),
      createLayerModifier('justify', { horizontal: 'center' }),
    ];
    const cards = [0, 1, 2].map((index) => {
      const card = pose(createLayerOfKind('rectangle'), 0, 0, 100, 50);
      card.id = `card${index}`;
      card.parentId = owner.id;
      return card;
    });
    const field = createFieldDefinition('text', { key: 'second', defaultValue: 'Visible' });
    cards[1]!.modifiers = [
      createLayerModifier('hide-empty', {
        source: { kind: 'field', fieldId: field.id, sourcePath: [] },
      }),
    ];
    const label = pose(createLayerOfKind('rectangle'), 8, 11, 40, 20);
    label.id = 'label';
    label.parentId = cards[0]!.id;
    const descriptor = compileDescriptor(
      createComposition({ layers: [owner, ...cards, label], dataFields: [field] }),
    );
    const source = structuredClone(descriptor);
    for (const second of ['Visible', '', 'Visible']) {
      const states = resolveCaptureFrameLayout(descriptor, 0, { second });
      expect(states.get('card0')!.transform.x).toBe(second ? 230 : 290);
      expect(states.get('card2')!.transform.x).toBe(second ? 470 : 410);
      expect(states.get('card1')!.isVisible).toBe(Boolean(second));
      expect(states.get('label')!.transform).toMatchObject({ x: second ? 238 : 298, y: 211 });
      renderCaptureElementFrame(
        {} as HTMLElement,
        descriptor.layers[1]!.element,
        states.get('card0')!,
        0,
      );
      expect(runtime.presentation).toHaveBeenLastCalledWith(
        expect.anything(),
        states.get('card0'),
        0,
      );
    }
    expect(descriptor).toEqual(source);
  });

  it('captures the final arranged path and rider geometry rather than their authored origin', () => {
    const owner = pose(createLayerOfKind('rectangle'), 300, 200, 500, 300);
    owner.id = 'owner';
    owner.modifiers = [createLayerModifier('grid-arrange', { columns: 1 })];
    const path = pose(createLayerOfKind('path'), 0, 0, 200, 100);
    path.id = 'path';
    path.parentId = owner.id;
    if (path.element.type !== 'path') throw Error('fixture');
    path.element = { ...path.element, d: 'M0 0 L100 100', viewBoxWidth: 100, viewBoxHeight: 100 };
    const rider = pose(createLayerOfKind('rectangle'), 0, 0, 20, 10);
    rider.id = 'rider';
    rider.motionPath = {
      sourceLayerId: path.id,
      progress: 0.45,
      orientToPath: true,
      offsetX: 17,
      offsetY: -9,
      rotationOffset: 21,
    };
    const descriptor = compileDescriptor(createComposition({ layers: [rider, path, owner] }));
    for (const frame of [12, 0, 6, 12, 0]) {
      const transform = resolveCaptureFrameLayout(descriptor, frame, {}).get('rider')!.transform;
      expect(transform.x).toBeCloseTo(397);
      expect(transform.y).toBeCloseTo(231);
      expect(transform.rotation).toBeCloseTo((Math.atan2(100, 200) * 180) / Math.PI + 21);
    }
  });

  it('keeps Max Text Width dimensions and fit consistent across fresh capture samples', () => {
    const label = pose(createLayerOfKind('text'), 100, 200, 400, 40);
    if (label.element.type !== 'text') throw Error('fixture');
    label.element.fontSize = 40;
    label.modifiers = [
      createLayerModifier('max-text-width', {
        maxWidth: 200,
        mode: 'shrink',
        minFontSize: 1,
      }),
    ];
    const descriptor = compileDescriptor(createComposition({ layers: [label] }));
    for (const frame of [12, 0, 6, 12]) {
      const state = resolveCaptureFrameLayout(descriptor, frame, {}).get(label.id)!;
      expect(state.transform).toMatchObject({ width: 200, height: 20 });
      expect(state.textFit).toMatchObject({ scaleX: 0.5, scaleY: 0.5, fontSize: 20 });
    }
    expect(label.keyframes[0]!.transform.width).toBe(400);
    expect(label.element.fontSize).toBe(40);
  });

  it('arranges active collection rows while retaining inactive row visibility state', () => {
    const owner = pose(createLayerOfKind('rectangle'), 100, 200, 400, 200);
    owner.id = 'owner';
    owner.modifiers = [createLayerModifier('grid-arrange', { columns: 1, spreadY: 60 })];
    const card = pose(createLayerOfKind('rectangle'), 0, 0, 100, 50);
    card.id = 'card';
    card.parentId = owner.id;
    const people = createFieldDefinition('array', {
      key: 'people',
      defaultValue: [],
      items: createFieldDefinition('object', {
        key: 'person',
        properties: [createFieldDefinition('text', { key: 'name' })],
      }),
    });
    const composition = createComposition({ layers: [owner, card], dataFields: [people] });
    composition.runtimeCollections = [
      {
        id: 'people',
        name: 'People',
        fieldId: people.id,
        prototypeLayerIds: [card.id],
        offsetPerItem: { x: 0, y: 0 },
        capacity: 3,
        overflow: 'truncate',
        itemKeyPath: [],
        sortPath: [],
        sortDirection: 'none',
        pageSize: 0,
        page: 0,
      },
    ];
    const descriptor = expandRuntimeCollections(compileDescriptor(composition));
    const states = resolveCaptureFrameLayout(descriptor, 0, {
      people: [{ name: 'A' }, { name: 'B' }],
    });
    expect(states.get('people::0::card')!.transform).toMatchObject({ x: 100, y: 200 });
    expect(states.get('people::1::card')!.transform).toMatchObject({ x: 100, y: 260 });
    expect(states.get('people::2::card')!.isVisible).toBe(false);
  });
});

describe('embedded capture fonts', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });
  const asset: Asset = {
    id: 'project-font',
    name: 'Project Face.woff2',
    kind: 'font',
    mimeType: 'font/woff2',
    fontFamily: 'Project Face',
    fontWeight: '700',
    fontStyle: 'italic',
    dataUri: 'data:font/woff2;base64,Zm9udA==',
  };
  it.each([false, true])(
    'embeds project and stylesheet faces into capture options (masked: %s)',
    async (masked) => {
      const root = { querySelector: () => (masked ? {} : null) } as unknown as HTMLElement;
      vi.mocked(getFontEmbedCSS).mockResolvedValue(
        '@font-face{font-family:"App Face";src:url("data:font/woff2;base64,YXBw");}',
      );
      const render = masked ? captureMaskedCanvas : toCanvas;
      vi.mocked(render).mockResolvedValue({
        toDataURL: () => 'data:image/png;base64,cG5n',
      } as HTMLCanvasElement);
      await rasterize(root, 1920, 1080, 320, undefined, [asset]);
      expect(render).toHaveBeenCalledWith(
        root,
        expect.objectContaining({
          fontEmbedCSS: expect.stringContaining(
            '@font-face{font-family:"Project Face";src:url("data:font/woff2;base64,Zm9udA==");font-weight:700;font-style:italic;}',
          ),
          canvasWidth: 320,
          canvasHeight: 180,
        }),
      );
      expect(vi.mocked(render).mock.calls[0]![1]!.fontEmbedCSS).toContain('font-family:"App Face"');
    },
  );
  it('recognizes loaded project faces without a local system-font probe', async () => {
    const check = vi.fn(() => true);
    vi.stubGlobal('document', {
      fonts: Object.assign(new Set([{ family: '"Project Face"', status: 'loaded' }]), { check }),
    });
    const probe = vi.fn();
    vi.stubGlobal('FontFace', probe);
    expect(
      await inferResolvedFamily(
        createTextElement({
          fontFamily: '"Project Face", sans-serif',
          fontWeight: 700,
          fontSize: 32,
          content: 'Title',
        }),
      ),
    ).toBe('Project Face');
    expect(check).toHaveBeenCalledWith('700 32px "Project Face"', 'Title');
    expect(probe).not.toHaveBeenCalled();
  });
  it('does not trust fonts.check alone when a requested face is missing or failed', async () => {
    vi.stubGlobal('document', {
      fonts: Object.assign(new Set([{ family: 'Broken Face', status: 'error' }]), {
        check: () => true,
      }),
    });
    vi.stubGlobal(
      'FontFace',
      class {
        load() {
          return Promise.reject(new Error('Not installed'));
        }
      },
    );
    expect(
      await inferResolvedFamily(
        createTextElement({ fontFamily: 'Missing Face, Broken Face, sans-serif' }),
      ),
    ).toBe('sans-serif');
  });
  it('recognizes the loaded embedded face even when a failed sidecar makes fonts.check false', async () => {
    class EmbeddedFace {
      status = 'loaded';
      load() {
        return Promise.resolve(this);
      }
    }
    const fonts = Object.assign(new Set(), { check: vi.fn(() => false) });
    const target = { fonts, defaultView: { FontFace: EmbeddedFace } } as unknown as Document;
    vi.stubGlobal('document', target);
    const localProbe = vi.fn();
    vi.stubGlobal('FontFace', localProbe);
    const lease = acquireProjectFonts(target, [asset]);
    await lease.ready;
    try {
      expect(
        await inferResolvedFamily(createTextElement({ fontFamily: 'Project Face, serif' })),
      ).toBe('Project Face');
      expect(localProbe).not.toHaveBeenCalled();
    } finally {
      lease.dispose();
    }
  });
});

describe('capture image bindings', () => {
  const assets: Asset[] = [
    {
      id: 'default-image',
      name: 'Default',
      kind: 'image',
      mimeType: 'image/png',
      dataUri: 'data:image/png;base64,ZGVmYXVsdA==',
    },
    {
      id: 'bound-image',
      name: 'Bound',
      kind: 'image',
      mimeType: 'image/png',
      dataUri: 'data:image/png;base64,Ym91bmQ=',
    },
  ];
  function fixture() {
    const composition = createComposition({ assets });
    const layer = createImageLayer();
    if (layer.element.type !== 'image') throw Error('Expected image');
    layer.element.src = 'asset:default-image';
    const field = createFieldDefinition('image-url', {
      key: 'programmeImage',
      defaultValue: 'asset:bound-image',
    });
    layer.bindings = [{ fieldId: field.id, targetProperty: 'src' }];
    composition.layers = [layer];
    composition.dataFields = [field];
    return { composition, layer: compileDescriptor(composition).layers[0]! };
  }
  it('resolves an embedded image supplied by a data binding after resolving the base element', () => {
    const { composition, layer } = fixture();
    expect(layer.element).toHaveProperty('src', assets[0]!.dataUri);
    expect(
      resolveCaptureElement(layer, { programmeImage: 'asset:bound-image' }, composition),
    ).toHaveProperty('src', assets[1]!.dataUri);
    expect(composition.dataFields[0]!.defaultValue).toBe('asset:bound-image');
    expect(composition.layers[0]!.element).toHaveProperty('src', 'asset:default-image');
  });
  it('preserves direct image URLs and reports missing embedded assets explicitly', () => {
    const { composition, layer } = fixture();
    expect(
      resolveCaptureElement(
        layer,
        { programmeImage: 'https://example.test/image.png' },
        composition,
      ),
    ).toHaveProperty('src', 'https://example.test/image.png');
    expect(() =>
      resolveCaptureElement(layer, { programmeImage: 'asset:missing' }, composition),
    ).toThrow('unknown asset');
  });

  it('resolves image and sequence references after a whole ticker feed replaces compiled artwork', () => {
    const ticker = createLayerOfKind('ticker');
    if (ticker.element.type !== 'ticker') throw Error('Expected ticker.');
    ticker.element.items = [
      { id: 'original', width: 96, element: { type: 'image', src: 'asset:default-image' } },
    ];
    const feed = [
      { id: 'logo', width: 96, element: { type: 'image', src: 'asset:bound-image' } },
      {
        id: 'sequence',
        width: 128,
        element: createImageSequenceElement({
          frames: ['asset:default-image', 'asset:bound-image'],
        }),
      },
    ];
    const field = createFieldDefinition('array', {
      key: 'tickerFeed',
      defaultValue: JSON.parse(JSON.stringify(feed)) as FieldValue,
    });
    ticker.bindings = [{ fieldId: field.id, targetProperty: 'items' }];
    const composition = createComposition({ assets, layers: [ticker], dataFields: [field] });
    const compiled = compileDescriptor(composition).layers[0]!;
    expect(compiled.element).toMatchObject({
      items: [{ id: 'original', element: { src: assets[0]!.dataUri } }],
    });
    const captured = resolveCaptureElement(
      compiled,
      { tickerFeed: field.defaultValue },
      composition,
    );
    expect(captured).toMatchObject({
      items: [
        { id: 'logo', element: { src: assets[1]!.dataUri } },
        { id: 'sequence', element: { frames: assets.map((asset) => asset.dataUri) } },
      ],
    });
    expect(field.defaultValue).toEqual(feed);
    expect(ticker.element.items[0]!.element).toMatchObject({ src: 'asset:default-image' });
  });
});

describe('shader animation capture', () => {
  it('applies complete lifecycle scale and wipe samples for solid non-loop capture layers', () => {
    const composition = createComposition({ frameRate: 25 });
    const layer = createLayerOfKind('rectangle');
    layer.keyframes = composition.keyframes.map((keyframe, index) =>
      createLayerKeyframe(index * 12, defaultTransformForRole('rectangle', keyframe.role)),
    );
    layer.animationTracks.clipLeft = [
      createLayerPropertyKeyframe(0, 0.5),
      createLayerPropertyKeyframe(12, 0, { easing: 'linear' }),
    ];
    layer.animationTracks.clipRight = [
      createLayerPropertyKeyframe(0, 0.5),
      createLayerPropertyKeyframe(12, 0, { easing: 'linear' }),
    ];
    layer.animationTracks.scale = [
      createLayerPropertyKeyframe(0, 1),
      createLayerPropertyKeyframe(12, 1),
      createLayerPropertyKeyframe(15, 1.25),
      createLayerPropertyKeyframe(24, 0.05, { easing: 'linear' }),
    ];
    composition.layers = [layer];
    const compiled = compileDescriptor(composition).layers[0]!;
    runtime.presentation.mockClear();
    for (const frame of [0, 4, 8, 12, 18, 22, 24]) {
      const state = sampleCompiledLayerVisualState(compiled, frame);
      renderCaptureElementFrame({} as HTMLElement, compiled.element, state, (frame / 25) * 1000);
      expect(runtime.presentation).toHaveBeenLastCalledWith(
        expect.anything(),
        state,
        (frame / 25) * 1000,
      );
    }
    const first = runtime.presentation.mock.calls[0]![1];
    expect(first.paintTracks.clipLeft[0].value + first.paintTracks.clipRight[0].value).toBe(1);
    expect(runtime.presentation.mock.calls[4]![1].paintTracks.scale[0].value).toBeCloseTo(0.85);
  });
  it('applies the shared loop sample after binding, before drawing the exact capture timestamp', () => {
    const composition = createComposition({ frameRate: 25 });
    const layer = createLayerOfKind('rectangle');
    if (layer.element.type !== 'rectangle') throw Error('Expected rectangle');
    layer.element.fill = createShaderPaint({
      fragmentSource: `#pragma ograf tint color
const vec3 tint = vec3(1.0);
void mainImage(out vec4 c, in vec2 p) { c = vec4(tint, 1.0); }`,
    });
    layer.keyframes = composition.keyframes.map((keyframe, index) =>
      createLayerKeyframe(index * 12, defaultTransformForRole('rectangle', keyframe.role)),
    );
    layer.animationTracks['fill.parameters.tint.r'] = [
      createLayerPropertyKeyframe(0, 0),
      createLayerPropertyKeyframe(24, 1, { easing: 'linear' }),
    ];
    layer.loop = createLayerLoopClip({
      durationFrames: 25,
      activation: { type: 'lifecycle' },
      tracks: {
        'fill.parameters.tint.r': [
          createLayerPropertyKeyframe(0, 0.2),
          createLayerPropertyKeyframe(25, 0.4, { easing: 'linear' }),
        ],
      },
    });
    const field = createFieldDefinition('color', { key: 'tint', defaultValue: '#336699' });
    layer.bindings = [{ fieldId: field.id, targetProperty: 'fill.parameters.tint' }];
    composition.layers = [layer];
    composition.dataFields = [field];
    const descriptor = compileDescriptor(composition),
      compiled = descriptor.layers[0]!;
    const data = { tint: '#336699' },
      frame = 18;
    const state = sampleCompiledLayerVisualState(
      compiled,
      frame,
      compiledLoopElapsedFrames(descriptor, compiled, frame),
      data,
    );
    const element = resolveCaptureElement(compiled, data, composition);
    let rendered = element;
    const order: string[] = [];
    runtime.paint.mockImplementation((_host, tracks, sampledFrame) => {
      order.push('uniforms');
      rendered = applyShaderAnimationValues(
        element,
        sampleShaderAnimationValues(element, tracks, sampledFrame),
      );
    });
    runtime.time.mockImplementation((_host, _element, timestamp) => {
      order.push('draw');
      expect(timestamp).toBe(720);
      const tint = getElementShaderPaint(rendered)!.parameters.tint as number[];
      expect(tint[0]).toBeCloseTo(0.248);
      expect(tint.slice(1)).toEqual([0.4, 0.6]);
    });
    renderCaptureElementFrame({} as HTMLElement, element, state, 720);
    expect(order).toEqual(['uniforms', 'draw']);
    expect(getElementShaderPaint(element)!.parameters.tint).toEqual([0.2, 0.4, 0.6]);
    runtime.paint.mockReset();
    runtime.time.mockReset();
  });

  it('waits for the latest shader draw after layout settles before declaring capture ready', async () => {
    const events: string[] = [];
    let finishRedraw = () => {};
    let finalWaitStarted = () => {};
    const enteredFinalWait = new Promise<void>((resolve) => {
      finalWaitStarted = resolve;
    });
    runtime.ready.mockReset();
    runtime.ready.mockImplementationOnce(async () => {
      events.push('initial');
    });
    runtime.ready.mockImplementationOnce(() => {
      events.push('latest');
      finalWaitStarted();
      return new Promise<void>((resolve) => {
        finishRedraw = resolve;
      });
    });
    vi.stubGlobal('document', { fonts: { ready: Promise.resolve() } });
    vi.stubGlobal('window', { setTimeout: vi.fn(() => 0) });
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      events.push('layout');
      callback(0);
      return 0;
    });
    let settled = false;
    const capture = settleCaptureContent({
      querySelectorAll: () => [],
    } as unknown as HTMLElement).then(() => {
      settled = true;
    });
    await enteredFinalWait;
    expect(events).toEqual(['initial', 'layout', 'layout', 'latest']);
    expect(settled).toBe(false);
    finishRedraw();
    await capture;
    expect(settled).toBe(true);
  });
});

describe('measurement content resolution', () => {
  function fixture() {
    const composition = createComposition();
    const layer = createLayerOfKind('text');
    layer.element = createTextElement({
      content: 'Gold Medal',
      runs: [
        { text: 'Gold ', fontWeight: 400 },
        { text: 'Medal', fontWeight: 800 },
      ],
    });
    composition.layers = [layer];
    return { composition, layer };
  }
  it('preserves authored styled runs when no content value replaces them', () => {
    const { composition, layer } = fixture();
    expect(resolveTextMeasurementElement(composition, layer.id, 0)).toMatchObject({
      content: 'Gold Medal',
      runs: layer.element.type === 'text' ? layer.element.runs : [],
    });
  });
  it.each(['A much longer replacement', ''])(
    'measures explicit operator text %j rather than stale runs',
    (text) => {
      const { composition, layer } = fixture();
      expect(resolveTextMeasurementElement(composition, layer.id, 0, text)).toMatchObject({
        content: text,
        runs: [],
      });
      expect(layer.element).toHaveProperty('content', 'Gold Medal');
      expect(layer.element).toHaveProperty('runs.1.text', 'Medal');
    },
  );
  it('uses native default binding value maps and clears rich runs', () => {
    const { composition, layer } = fixture();
    const field = createFieldDefinition('text', { key: 'headline', defaultValue: 'raw' });
    composition.dataFields = [field];
    layer.bindings = [
      {
        fieldId: field.id,
        targetProperty: 'content',
        valueMap: { raw: 'Mapped operator headline' },
      },
    ];
    expect(resolveTextMeasurementElement(composition, layer.id, 0)).toMatchObject({
      content: 'Mapped operator headline',
      runs: [],
    });
    expect(layer.element).toHaveProperty('content', 'Gold Medal');
  });
  it('keeps the requested frame stroke width for text measurement', () => {
    const { composition, layer } = fixture();
    layer.animationTracks.strokeWidth = [
      createLayerPropertyKeyframe(0, 1),
      createLayerPropertyKeyframe(24, 5),
    ];
    const resolved = resolveTextMeasurementElement(composition, layer.id, 12);
    expect(frameTextForMeasurement(layer, resolved, 12).strokeWidth).toBe(3);
  });
  it('uses the rendered inline stroke width when an animation changed the text DOM', () => {
    const content = { style: { webkitTextStrokeWidth: '5px' } } as HTMLElement;
    expect(measuredTextStrokeWidth(content, 1)).toBe(5);
    expect(
      measuredTextStrokeWidth({ style: { webkitTextStrokeWidth: '0px' } } as HTMLElement, 3),
    ).toBe(0);
    expect(measuredTextStrokeWidth({ style: {} } as HTMLElement, 2)).toBe(2);
  });
  it('limits rendered measurement dependencies to layout ancestors and siblings', () => {
    const panel = createLayerOfKind('rectangle');
    const target = createLayerOfKind('text');
    const sibling = createLayerOfKind('text');
    const unrelated = createImageLayer();
    panel.autoLayout = { ...panel.autoLayout, direction: 'horizontal', hugWidth: true };
    target.parentId = panel.id;
    sibling.parentId = panel.id;
    const descriptor = compileDescriptor(
      createComposition({ layers: [panel, target, sibling, unrelated] }),
    );
    expect([...captureMeasurementLayerIds(descriptor.layers, target.id)].sort()).toEqual(
      [panel.id, target.id, sibling.id].sort(),
    );
  });
  it('skips hidden media/shader content but mounts hidden auto-size text needed by non-collapsing layout', () => {
    const parent = createLayerOfKind('rectangle');
    const hiddenShader = createLayerOfKind('rectangle');
    const hiddenImage = createImageLayer();
    const authoredHiddenShownByRule = createLayerOfKind('rectangle');
    const visibilityHost = createLayerOfKind('text');
    const hiddenAutoText = createLayerOfKind('text');
    const collapsedAutoText = createLayerOfKind('text');
    if (hiddenShader.element.type !== 'rectangle') throw Error('Expected rectangle');
    if (hiddenAutoText.element.type !== 'text' || collapsedAutoText.element.type !== 'text')
      throw Error('Expected text');
    hiddenShader.element.fill = createShaderPaint({
      fragmentSource: 'void mainImage(out vec4 c, in vec2 p) { c = vec4(1.0); }',
    });
    hiddenImage.isVisible = false;
    authoredHiddenShownByRule.isVisible = false;
    hiddenAutoText.isVisible = false;
    collapsedAutoText.isVisible = false;
    hiddenAutoText.element.autoFit = 'auto-size';
    collapsedAutoText.element.autoFit = 'auto-size';
    parent.autoLayout = { ...parent.autoLayout, direction: 'horizontal', collapseHidden: false };
    hiddenAutoText.parentId = parent.id;
    collapsedAutoText.parentId = parent.id;
    const collapsedParent = createLayerOfKind('rectangle');
    collapsedParent.autoLayout = {
      ...collapsedParent.autoLayout,
      direction: 'horizontal',
      collapseHidden: true,
    };
    collapsedAutoText.parentId = collapsedParent.id;
    const emptyField = createFieldDefinition('text', { key: 'status', defaultValue: '' });
    visibilityHost.visualRules = [
      createLayerVisualRule({
        id: 'hide-shader',
        fieldId: emptyField.id,
        operator: 'empty',
        actions: [{ type: 'visibility', visible: false, targetLayerId: hiddenShader.id }],
      }),
      createLayerVisualRule({
        id: 'show-authored-hidden-layer',
        fieldId: emptyField.id,
        operator: 'empty',
        actions: [
          { type: 'visibility', visible: true, targetLayerId: authoredHiddenShownByRule.id },
        ],
      }),
    ];
    const descriptor = compileDescriptor(
      createComposition({
        layers: [
          parent,
          hiddenShader,
          hiddenImage,
          authoredHiddenShownByRule,
          visibilityHost,
          hiddenAutoText,
          collapsedParent,
          collapsedAutoText,
        ],
        dataFields: [emptyField],
      }),
    );
    settleCaptureVisualRules(descriptor.layers, 30, { status: '' });
    const content = captureContentLayerIds(descriptor.layers, {});
    expect(content.has(hiddenShader.id)).toBe(false);
    expect(content.has(hiddenImage.id)).toBe(false);
    expect(content.has(authoredHiddenShownByRule.id)).toBe(true);
    expect(content.has(hiddenAutoText.id)).toBe(true);
    expect(content.has(collapsedAutoText.id)).toBe(false);
    expect(content.has(parent.id)).toBe(true);
  });
});

describe('settled capture rule state', () => {
  it('publishes data-rule visibility for a different layer at the requested data snapshot', () => {
    const composition = createComposition();
    const field = createFieldDefinition('text', { key: 'label', defaultValue: '' });
    const label = createLayerOfKind('text');
    const plate = createLayerOfKind('rectangle');
    label.visualRules = [
      createLayerVisualRule({
        id: 'hide-empty-status',
        fieldId: field.id,
        operator: 'empty',
        actions: [{ type: 'visibility', visible: false, targetLayerId: plate.id }],
      }),
    ];
    composition.layers = [label, plate];
    composition.dataFields = [field];
    const compiled = compileDescriptor(composition).layers;
    const [compiledLabel, compiledPlate] = compiled;

    settleCaptureVisualRules(compiled, composition.frameRate, { label: '' });
    expect(visualRuleLayerVisible(compiledLabel!, { label: '' })).toBe(true);
    expect(visualRuleLayerVisible(compiledPlate!, { label: '' })).toBe(false);

    settleCaptureVisualRules(compiled, composition.frameRate, { label: 'CANLI' });
    expect(visualRuleLayerVisible(compiledPlate!, { label: 'CANLI' })).toBe(true);
    expect(composition.layers[0]!.visualRules).toHaveLength(1);
  });
});

describe('capture auto-layout integration', () => {
  function layoutForTextWidth(textWidth: number) {
    const composition = createComposition();
    const anchor = createLayerOfKind('rectangle');
    const plate = createLayerOfKind('rectangle');
    const status = createLayerOfKind('text');
    plate.parentId = anchor.id;
    status.parentId = plate.id;
    anchor.autoLayout = {
      ...anchor.autoLayout,
      direction: 'vertical',
      align: 'end',
    };
    plate.autoLayout = {
      ...plate.autoLayout,
      direction: 'horizontal',
      hugWidth: true,
      paddingLeft: 14,
      paddingRight: 14,
    };
    if (status.element.type !== 'text') throw Error('Expected text layer');
    status.element.autoFit = 'auto-size';
    composition.layers = [anchor, plate, status];
    const requested = new Map([
      [anchor.id, { x: 918, y: 844, width: 200, height: 36 }],
      [plate.id, { x: 0, y: 0, width: 61, height: 36 }],
      [status.id, { x: 0, y: 0, width: 33, height: 18 }],
    ]);
    for (const layer of composition.layers) {
      const size = requested.get(layer.id)!;
      layer.keyframes = composition.keyframes.map((keyframe, index) =>
        createLayerKeyframe(
          index * 12,
          createDefaultTransform({
            ...defaultTransformForRole(layer.element.type, keyframe.role),
            ...size,
          }),
        ),
      );
    }
    const descriptor = compileDescriptor(composition);
    const states = new Map(
      descriptor.layers.map((layer) => [layer.id, sampleCompiledLayerVisualState(layer, 0)]),
    );
    const ownerDocument = {
      body: { appendChild: vi.fn(), removeChild: vi.fn() },
    };
    const textContent = {
      ownerDocument,
      getAttribute: () => null,
      cloneNode: () => ({
        style: {},
        getBoundingClientRect: () => ({ width: textWidth, height: 18 }),
        remove: vi.fn(),
      }),
    };
    const textHost = { children: [textContent] };
    const rendered = new Map<string, HTMLElement>(
      descriptor.layers.map((layer) => [
        layer.id,
        {
          style: {},
          querySelector: (selector: string) =>
            selector === '.layer-content-host' && layer.id === status.id ? textHost : null,
        } as unknown as HTMLElement,
      ]),
    );
    applyCaptureAutoLayout(descriptor, states, {}, rendered);
    return {
      anchor: states.get(anchor.id)!.transform,
      plate: states.get(plate.id)!.transform,
      status: states.get(status.id)!.transform,
      plateStyle: (rendered.get(plate.id) as unknown as { style: { width: string } }).style,
    };
  }

  it('hugs measured text width and keeps the plate on its anchor right edge', () => {
    for (const textWidth of [33, 45]) {
      const { anchor, plate, status, plateStyle } = layoutForTextWidth(textWidth);
      expect(plate.width).toBe(textWidth + 28);
      expect(plateStyle.width).toBe(`${textWidth + 28}px`);
      expect(plate.x + plate.width).toBe(anchor.x + anchor.width);
      expect(status.x).toBe(plate.x + 14);
    }
  });
});
