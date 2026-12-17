import { describe, expect, it } from 'vitest';
import {
  createFieldDefinition,
  createCornerRadii,
  createDefaultTransform,
  createLayerKeyframe,
  createLayerOfKind,
  createLayerPropertyKeyframe,
  createProject,
  addEffect,
  updateEffect,
} from '@ograf-editor/scene-model';
import { renderCompositionFrameSvg } from './renderFrame';

describe('renderCompositionFrameSvg', () => {
  it('renders the evaluated layer pose as a self-contained SVG preview', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('text');
    if (layer.element.type !== 'text') throw new Error('Expected a text layer.');
    layer.element.content = 'Agent preview';
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 120,
        y: 240,
        width: 600,
        height: 100,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    composition.layers.push(layer);

    const result = renderCompositionFrameSvg(project, composition.id, 0);

    expect(result.svg).toContain('Agent preview');
    expect(result.svg).toContain('translate(120 240)');
    expect(result.svg).toContain('width="1920"');
  });

  it('renders box-shadow with the runtime CSS rectangle paint stage, not an SVG blur approximation', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('rectangle');
    if (layer.element.type !== 'rectangle') throw new Error('Expected a rectangle layer.');
    layer.element.fill = '#17324d';
    layer.element.borderRadius = createCornerRadii(20);
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 96,
        y: 820,
        width: 1050,
        height: 156,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    layer.effects.stack = [];
    addEffect(layer, 'box-shadow', {
      enabled: true,
      params: { offsetX: 0, offsetY: 5, blur: 18, spread: 0, color: '#000000', opacity: 0.14 },
    });
    composition.layers.push(layer);

    const { svg } = renderCompositionFrameSvg(project, composition.id, 0);

    expect(svg).toContain('width:1050px;height:156px;');
    expect(svg).toContain('x="-42" y="-42" width="1134" height="240"');
    expect(svg).toContain('border-radius:20px 20px 20px 20px;');
    expect(svg).toContain('box-shadow:0px 5px 18px 0px rgba(0, 0, 0, 0.14);');
    expect(svg).not.toContain('<feDropShadow');
  });

  it('leaves the element body and any SVG paint defs untouched when the box-shadow stage is bypassed', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('rectangle');
    if (layer.element.type !== 'rectangle') throw new Error('Expected a rectangle layer.');
    layer.element.borderRadius = createCornerRadii(20);
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 10,
        y: 10,
        width: 100,
        height: 50,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    layer.effects.stack = [];
    const shadow = addEffect(layer, 'box-shadow', { enabled: true });
    updateEffect(layer, shadow.id, { enabled: false });
    composition.layers.push(layer);
    const { svg } = renderCompositionFrameSvg(project, composition.id, 0);
    expect(svg).not.toContain('box-shadow');
    expect(svg).not.toContain('<foreignObject');
    expect(svg).toContain('<path d=');
  });

  it('keeps the element body behind an enabled box-shadow and the reveal clip on a rectangle', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('rectangle');
    if (layer.element.type !== 'rectangle') throw new Error('Expected a rectangle layer.');
    layer.element.fill = '#17324d';
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 10,
        y: 10,
        width: 100,
        height: 50,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    layer.animationTracks.clipLeft = [createLayerPropertyKeyframe(0, 0.25, { easing: 'linear' })];
    layer.effects.stack = [];
    addEffect(layer, 'box-shadow', { enabled: true });
    composition.layers.push(layer);
    const { svg } = renderCompositionFrameSvg(project, composition.id, 0);
    const shadowAt = svg.indexOf('box-shadow:'),
      bodyAt = svg.indexOf('fill="#17324d"');
    expect(shadowAt).toBeGreaterThan(-1);
    expect(bodyAt).toBeGreaterThan(shadowAt);
    expect(svg).toMatch(/<clipPath id="reveal-[^"]+">/);
    expect(svg).toMatch(/<g clip-path="url\(#reveal-[^)]+\)"><path d=/);
  });

  it('projects CSS box-shadow alpha-mask content through a nested SVG image boundary', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const source = createLayerOfKind('rectangle');
    const target = createLayerOfKind('rectangle');
    if (source.element.type !== 'rectangle') throw new Error('Expected rectangle source.');
    source.element.fill = '#111111';
    source.element.borderRadius = createCornerRadii(20);
    source.keyframes = [
      createLayerKeyframe(0, {
        x: 100,
        y: 100,
        width: 100,
        height: 50,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    source.effects.stack = [];
    addEffect(source, 'box-shadow', {
      enabled: true,
      params: { offsetX: 0, offsetY: 5, blur: 18, spread: 0, color: '#000000', opacity: 0.14 },
    });
    target.mask = { sourceLayerId: source.id, mode: 'alpha', inverted: false };
    target.keyframes = [
      createLayerKeyframe(0, {
        x: 100,
        y: 100,
        width: 100,
        height: 50,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    composition.layers.push(source, target);

    const { svg } = renderCompositionFrameSvg(project, composition.id, 0);
    expect(svg).toContain('<image x="-42" y="-42" width="184" height="134"');
    expect(svg).toContain('href="data:image/svg+xml,%3Csvg');
    const href = /href="data:image\/svg\+xml,([^\"]+)"/.exec(svg)?.[1];
    expect(href && decodeURIComponent(href)).toContain('<foreignObject');
  });

  it('samples the path width in the graphic and its alpha masks but excludes it from geometric masks', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const path = createLayerOfKind('path');
    const target = createLayerOfKind('rectangle');
    for (const layer of [path, target])
      layer.keyframes = [createLayerKeyframe(0, createDefaultTransform())];
    if (path.element.type !== 'path') throw new Error('Expected a path.');
    path.element.strokeColor = '#123456';
    path.animationTracks.strokeWidth = [
      createLayerPropertyKeyframe(0, 1.7, { easing: 'linear' }),
      createLayerPropertyKeyframe(8, 3, { easing: 'linear' }),
    ];
    target.mask = { mode: 'alpha', sourceLayerId: path.id, inverted: false };
    composition.layers.push(path, target);
    const svg = () => renderCompositionFrameSvg(project, composition.id, 4).svg;
    expect(svg().match(/stroke="#123456" stroke-width="2.35"/g)).toHaveLength(2);
    target.mask.mode = 'path';
    expect(svg().match(/stroke="#123456" stroke-width="2.35"/g)).toHaveLength(1);
  });

  it('renders sampled text stroke behind the SVG glyph fill', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('text');
    if (layer.element.type !== 'text') throw new Error('Expected a text layer.');
    layer.element.content = 'Outlined';
    layer.element.strokeColor = '#101820';
    layer.element.strokeWidth = 0;
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 100,
        y: 100,
        width: 400,
        height: 80,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    layer.animationTracks.strokeWidth = [
      createLayerPropertyKeyframe(0, 0, { easing: 'linear' }),
      createLayerPropertyKeyframe(10, 8, { easing: 'linear' }),
    ];
    composition.layers.push(layer);

    const { svg } = renderCompositionFrameSvg(project, composition.id, 5);

    expect(svg).toContain('stroke="#101820"');
    expect(svg).toContain('stroke-width="4"');
    expect(svg).toContain('paint-order="stroke fill"');
  });

  it('renders the deterministic typewriter prefix for the requested frame', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('text');
    if (layer.element.type !== 'text') throw new Error('Expected a text layer.');
    layer.element.content = 'ABCD';
    layer.element.textAnimation = {
      ...layer.element.textAnimation,
      type: 'typewriter',
      durationFrames: 10,
      cursor: 'none',
    };
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 0,
        y: 0,
        width: 400,
        height: 80,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    composition.layers.push(layer);

    const { svg } = renderCompositionFrameSvg(project, composition.id, 5);
    expect(svg).toContain('AB');
    expect(svg).not.toContain('ABCD');
  });

  it('samples image sequences from the composition clock and clamps the frame range', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('image-sequence');
    if (layer.element.type !== 'image-sequence') throw new Error('Expected an image sequence.');
    layer.element.frames = ['/first.png', '/second.png'];
    layer.element.fps = composition.frameRate;
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 0,
        y: 0,
        width: 100,
        height: 100,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    composition.layers.push(layer);

    expect(renderCompositionFrameSvg(project, composition.id, 1).svg).toContain('/second.png');
    expect(renderCompositionFrameSvg(project, composition.id, 999).frame).toBe(24);
  });

  it('renders a delayed sequence and samples Source Frame keys on the timeline', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const layer = createLayerOfKind('image-sequence');
    if (layer.element.type !== 'image-sequence') throw new Error('Expected an image sequence.');
    layer.element.frames = ['/first.png', '/second.png', '/third.png'];
    layer.element.fps = composition.frameRate;
    layer.element.startFrame = 4;
    layer.keyframes = [createLayerKeyframe(0, createDefaultTransform())];
    composition.layers.push(layer);

    expect(renderCompositionFrameSvg(project, composition.id, 3).svg).toContain('/first.png');
    expect(renderCompositionFrameSvg(project, composition.id, 5).svg).toContain('/second.png');

    layer.animationTracks.sourceFrame = [
      createLayerPropertyKeyframe(0, 3, { easing: 'linear' }),
      createLayerPropertyKeyframe(8, 1, { easing: 'linear' }),
    ];
    expect(renderCompositionFrameSvg(project, composition.id, 0).svg).toContain('/third.png');
    expect(renderCompositionFrameSvg(project, composition.id, 4).svg).toContain('/second.png');
    expect(renderCompositionFrameSvg(project, composition.id, 8).svg).toContain('/first.png');
  });

  it('renders gradient fills and rounded clip-parent masks', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const parent = createLayerOfKind('rectangle');
    const child = createLayerOfKind('rectangle');
    parent.clipChildren = true;
    child.parentId = parent.id;
    child.blendMode = 'multiply';
    if (parent.element.type !== 'rectangle' || child.element.type !== 'rectangle') {
      throw new Error('Expected rectangle layers.');
    }
    parent.element.borderRadius = createCornerRadii(6);
    child.element.fill = {
      type: 'linear',
      angle: 90,
      stops: [
        { offset: 0, color: '#ffffff', opacity: 0.34 },
        { offset: 1, color: '#00133f', opacity: 0.42 },
      ],
    };
    child.animationTracks['fill.stops[0].offset'] = [
      createLayerPropertyKeyframe(0, 0, { easing: 'linear' }),
      createLayerPropertyKeyframe(10, 0.5, { easing: 'linear' }),
    ];
    parent.keyframes = [
      createLayerKeyframe(0, {
        x: 20,
        y: 20,
        width: 100,
        height: 100,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    child.keyframes = [
      createLayerKeyframe(0, {
        x: 0,
        y: 0,
        width: 160,
        height: 160,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    composition.layers.push(parent, child);

    const { svg } = renderCompositionFrameSvg(project, composition.id, 5);

    expect(svg).toContain('linear-gradient(90deg');
    expect(svg).toContain('25%');
    expect(svg).toContain('<clipPath');
    expect(svg).toContain('<path d="M');
    expect(svg).toContain(' Q ');
    expect(svg).toContain('style="isolation:isolate"');
    expect(svg).toContain('style="mix-blend-mode:multiply"');
  });

  it('renders default runtime collection items with item-relative bindings and offsets', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const field = createFieldDefinition('array', {
      key: 'leaderboard',
      constraints: { minItems: 0, maxItems: 4 },
      items: createFieldDefinition('object', {
        key: 'item',
        properties: [createFieldDefinition('text', { key: 'name' })],
        defaultValue: { name: '' },
      }),
      defaultValue: [{ name: 'Ada' }, { name: 'Lin' }],
    });
    const layer = createLayerOfKind('text');
    layer.groupId = 'row';
    layer.bindings = [{ fieldId: field.id, targetProperty: 'content', sourcePath: ['name'] }];
    layer.keyframes = [
      createLayerKeyframe(0, {
        x: 100,
        y: 50,
        width: 300,
        height: 64,
        rotation: 0,
        opacity: 1,
        transformOriginX: 0.5,
        transformOriginY: 0.5,
      }),
    ];
    composition.layers = [layer];
    composition.dataFields = [field];
    composition.runtimeCollections = [
      {
        id: 'rows',
        name: 'Rows',
        fieldId: field.id,
        prototypeLayerIds: [layer.id],
        offsetPerItem: { x: 0, y: 72 },
        capacity: 4,
        overflow: 'truncate',
      },
    ];

    const { svg } = renderCompositionFrameSvg(project, composition.id, 0);
    expect(svg).toContain('Ada');
    expect(svg).toContain('Lin');
    expect(svg).toContain('translate(100 50)');
    expect(svg).toContain('translate(100 122)');
  });
});
