import { describe, expect, it } from 'vitest';
import {
  createFieldDefinition,
  createProject,
  createRectangleLayer,
  getLayerTransformAtFrame,
  MAP_SLOT_BLOCK_FIELD_KEY,
  MAP_SLOT_STARTERS,
  mapSlotGeometry,
  mapSlotDerivedValues,
  mapSlotFieldErrors,
  mapSlotFunctionSource,
  mapSlotGeometrySpecOf,
  materializeMapSlot,
  readMapSlotBlock,
  removeMapSlot,
  updateMapSlot,
  type Layer,
  type LayerTransform,
  type MapSlotOptions,
} from './index';

const options: MapSlotOptions = {
  box: [96, 626, 640, 400],
  overscan: 1.1,
  looks: ['weather-map/basemap'],
  focusAnchor: [456, 776],
  pictures: { wide: true },
  pins: 3,
  labels: 6,
  rings: 2,
  callout: { size: [362, 101], fixed: [530, 584] },
  feather: 12,
};

/** The canvas samples a layer's pose at frame 0 from its resolved tracks. */
function poseAt(layer: Layer) {
  return getLayerTransformAtFrame(layer, 0);
}

/** Same effect as a designer moving or resizing a layer on the canvas. */
function poseLayer(layer: Layer, patch: Partial<LayerTransform>): void {
  for (const keyframe of layer.keyframes) Object.assign(keyframe.transform, patch);
  for (const [property, value] of Object.entries(patch) as Array<[keyof LayerTransform, number]>) {
    for (const keyframe of layer.animationTracks[property] ?? []) keyframe.value = value;
  }
}

describe('removing a map slot', () => {
  it('leaves the other slot, its fields, Function and layers exactly as they were', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const first = materializeMapSlot(composition, options);
    const second = materializeMapSlot(composition, {
      box: [1100, 200, 600, 400],
      labels: 2,
      rings: 1,
      callout: { size: [240, 64] },
    });
    const otherSlot = structuredClone(readMapSlotBlock(composition)!.slots[1]!);
    const otherLayers = Object.values(second.layers).map((layerId) =>
      structuredClone(composition.layers.find((layer) => layer.id === layerId)!),
    );
    const otherFunction = structuredClone(
      composition.functions!.find((fn) => fn.id === second.functionId)!,
    );
    const otherFields = Object.values(second.fields).map((fieldId) =>
      structuredClone(composition.dataFields.find((field) => field.id === fieldId)!),
    );
    const otherFolder = structuredClone(
      composition.layout.timelineFolders.find((folder) => folder.id === second.timelineGroupId)!,
    );

    removeMapSlot(composition, first.slotId);

    const block = readMapSlotBlock(composition)!;
    expect(block.slots).toEqual([otherSlot]);
    expect(mapSlotFieldErrors(composition, block)).toEqual([]);
    for (const layer of otherLayers)
      expect(composition.layers.find((candidate) => candidate.id === layer.id)).toEqual(layer);
    expect(composition.functions).toEqual([otherFunction]);
    for (const field of otherFields)
      expect(composition.dataFields.find((candidate) => candidate.id === field.id)).toEqual(field);
    expect(composition.layout.timelineFolders).toContainEqual(otherFolder);

    removeMapSlot(composition, second.slotId);
    expect(readMapSlotBlock(composition)).toBeNull();
    expect(composition.dataFields.some((field) => field.key === MAP_SLOT_BLOCK_FIELD_KEY)).toBe(
      false,
    );
    expect(composition.functions).toBeUndefined();
    expect(composition.dataFields.some((field) => field.key === 'place')).toBe(false);
  });

  it('keeps a user place field and ungroups a user layer that shared the slot group', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const userPlace = createFieldDefinition('text', {
      key: 'place',
      label: 'Place',
      defaultValue: 'Studio',
    });
    composition.dataFields.push(userPlace);
    const made = materializeMapSlot(composition, options);
    const userLayer = createRectangleLayer();
    userLayer.groupId = made.groupId;
    composition.layers.push(userLayer);

    removeMapSlot(composition, made.slotId);

    expect(composition.dataFields.find((field) => field.id === userPlace.id)).toEqual(userPlace);
    expect(composition.layers.find((layer) => layer.id === userLayer.id)?.groupId).toBeNull();
    expect(composition.dataFields.some((field) => field.key === 'mapPlace')).toBe(false);
  });

  it('refuses while another layer masks a slot layer and changes nothing', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const made = materializeMapSlot(composition, options);
    const consumer = createRectangleLayer();
    consumer.mask = { sourceLayerId: made.layers.ground!, mode: 'alpha', inverted: false };
    composition.layers.push(consumer);
    const before = structuredClone(composition);

    expect(() => removeMapSlot(composition, made.slotId)).toThrow(/mask/i);
    expect(composition).toEqual(before);
  });
});

describe('updating a map slot from its layers', () => {
  it('rewrites the declaration, the Function and the dependent layer poses in place', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const made = materializeMapSlot(composition, {
      ...options,
      box: [100, 100, 400, 300],
      overscan: 1.2,
      pins: 2,
      labels: 2,
      rings: 1,
      callout: { size: [200, 80] },
      feather: 6,
    });
    const block = readMapSlotBlock(composition)!;
    const slot = block.slots[0]!;
    const fieldsBefore = composition.dataFields.map((field) => [field.id, field.key]);
    const functionBefore = structuredClone(composition.functions![0]!);
    const layer = (role: string) =>
      composition.layers.find((item) => item.id === made.layers[role])!;
    const ground = layer('ground');
    const pin1 = layer('pin1');
    const pin2 = layer('pin2');
    const plate = layer('callout');
    const name1 = layer('label1');
    const name2 = layer('label2');
    const picture = layer('picture');
    const credit = layer('credit');
    const name2Style = structuredClone(name2.element);
    const pictureElement = structuredClone(picture.element);

    poseLayer(ground, { x: 150.4, y: 120.6, width: 500.2, height: 360.7 });
    poseLayer(pin1, { width: 40, height: 40 });
    poseLayer(plate, { width: 260, height: 90 });
    if (name1.element.type === 'text') {
      name1.element.fontSize = 26;
      name1.element.lineHeight = 1.1;
      name1.element.letterSpacing = 1.3;
      name1.element.textTransform = 'uppercase';
    }

    updateMapSlot(composition, made.slotId);

    expect(slot.box).toEqual([150, 121, 500, 361]);
    expect(slot.pins!.radius).toBe(20);
    expect(slot.callout!.size).toEqual([260, 90]);
    expect(slot.labels!.font).toMatchObject({
      id: 'barlow-condensed-extrabold',
      size: 26,
      lineHeight: 1.1,
      casing: 'upper',
    });
    expect(slot.labels!.font.trackingEm).toBeCloseTo(0.05);
    expect(slot.keepOut).toEqual([[400, 454, 242, 20]]);
    expect(slot.id).toBe('main');
    expect(slot.looks).toEqual(options.looks);
    expect(slot.overscan).toBe(1.2);
    expect(slot.feather).toBe(6);
    expect(composition.dataFields.map((field) => [field.id, field.key])).toEqual(fieldsBefore);
    expect(name2.element).toEqual(name2Style);
    expect(picture.element).toEqual(pictureElement);

    const fn = composition.functions![0]!;
    expect(fn.id).toBe(functionBefore.id);
    expect(fn.inputs).toEqual(functionBefore.inputs);
    expect(fn.outputs).toEqual(functionBefore.outputs);
    const spec = mapSlotGeometrySpecOf(fn)!;
    expect(spec.radius).toBe(20);
    expect(fn.source).toBe(mapSlotFunctionSource(spec));

    expect(poseAt(ground)).toMatchObject({ x: 150, y: 121, width: 500, height: 361 });
    expect(poseAt(picture)).toMatchObject({ x: 100, y: 85, width: 600, height: 433 });
    expect(poseAt(credit)).toMatchObject({ x: 400, y: 454, width: 242, height: 20 });
    expect(poseAt(pin1)).toMatchObject({ width: 40, height: 40 });
    expect(poseAt(pin2)).toMatchObject({ width: 40, height: 40 });
    expect(poseAt(plate)).toMatchObject({ width: 260, height: 90 });
    // Every store the canvas may read carries the same pose.
    for (const layerItem of [ground, picture, credit, pin1, pin2, plate]) {
      const pose = poseAt(layerItem);
      for (const property of ['x', 'y', 'width', 'height'] as const) {
        for (const key of layerItem.animationTracks[property] ?? [])
          expect(key.value).toBe(pose[property]);
        for (const keyframe of layerItem.keyframes)
          expect(keyframe.transform[property]).toBe(pose[property]);
      }
    }

    const values = mapSlotDerivedValues(composition, { mapPin1X: 500, mapPin1Y: 300 });
    expect(values[fn.outputs.mapPin1BoxX!]).toBe(480);
    expect(values[fn.outputs.mapPin1BoxY!]).toBe(280);
  });

  it('throws without changing anything when the ground layer is gone', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const made = materializeMapSlot(composition, options);
    composition.layers = composition.layers.filter((layer) => layer.id !== made.layers.ground!);
    const before = structuredClone(composition);

    expect(() => updateMapSlot(composition, made.slotId)).toThrow(/ground layer/);
    expect(composition).toEqual(before);

    const withFunction = createProject();
    const other = withFunction.compositions[0]!;
    const otherMade = materializeMapSlot(other, options);
    delete other.functions;
    const otherBefore = structuredClone(other);
    expect(() => updateMapSlot(other, otherMade.slotId)).toThrow(/geometry Function/);
    expect(other).toEqual(otherBefore);
  });
});

describe('map slot field-name clashes', () => {
  it('avoids every key the slot creates, not just a seven-name sample', () => {
    const baseline = createProject();
    const baselineMade = materializeMapSlot(baseline.compositions[0]!, options);
    const createdKeys = Object.keys(baselineMade.fields);
    expect(createdKeys).toContain('mapPin1BoxX');
    expect(createdKeys).toContain('mapPlaceX');
    expect(createdKeys).toContain('place');

    for (const taken of createdKeys) {
      const project = createProject();
      const composition = project.compositions[0]!;
      composition.dataFields.push(
        createFieldDefinition('text', { key: taken, label: 'Taken', defaultValue: '' }),
      );
      const made = materializeMapSlot(composition, options);
      for (const createdKey of Object.keys(made.fields)) {
        expect(createdKey, `pre-existing ${taken}`).not.toBe(taken);
      }
      const keys = composition.dataFields.map((field) => field.key);
      expect(new Set(keys).size).toBe(keys.length);
      expect(mapSlotFieldErrors(composition, readMapSlotBlock(composition)!)).toEqual([]);
    }
  });
});

describe('the recipe extras on a slot', () => {
  type Composition = ReturnType<typeof createProject>['compositions'][number];
  const kit: MapSlotOptions = {
    ...options,
    box: [96, 600, 640, 420],
    pins: 1,
    labels: 5,
    rings: 2,
    callout: {
      size: [280, 104],
      maxLeader: 160,
      kicker: { size: [120, 28], text: 'BREAKING' },
      sub: true,
    },
    ringLabels: ['10 KM', '20 KM'],
    edge: 'soft',
    feather: 96,
  };
  const layerOf = (
    composition: Composition,
    made: ReturnType<typeof materializeMapSlot>,
    role: string,
  ) => composition.layers.find((layer) => layer.id === made.layers[role])!;
  const expectPose = (layer: Layer, x: number, y: number, width: number, height: number) => {
    const pose = poseAt(layer);
    expect(pose.x).toBeCloseTo(x, 0);
    expect(pose.y).toBeCloseTo(y, 0);
    expect(pose.width).toBeCloseTo(width, 0);
    expect(pose.height).toBeCloseTo(height, 0);
  };

  it('removes the ready, ring label, sub-label and kicker fields with the slot', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    materializeMapSlot(composition, kit);
    const keys = () => composition.dataFields.map((field) => field.key);
    expect(keys()).toEqual(
      expect.arrayContaining(['mapReady', 'mapRing1Label', 'mapRing2Label', 'sub', 'kicker']),
    );
    expect(
      composition.dataFields.find((field) => field.key === 'mapRing1Label')?.defaultValue,
    ).toBe('10 KM');

    removeMapSlot(composition, 'main');

    for (const key of [
      'mapReady',
      'mapRing1Label',
      'mapRing1LabelX',
      'mapRing2Label',
      'sub',
      'mapSubY',
      'kicker',
      'mapKickerX',
    ])
      expect(keys()).not.toContain(key);
  });

  it('declares server-placed ring labels and binds each label to its own fields', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const made = materializeMapSlot(composition, { ...kit, ringLabelFormat: '{km} km' });
    const rings = readMapSlotBlock(composition)!.slots[0]!.rings!;
    expect(rings.fields).toEqual({
      r: 'mapRing{n}R',
      on: 'mapRing{n}On',
      text: 'mapRing{n}Label',
      x: 'mapRing{n}LabelX',
      y: 'mapRing{n}LabelY',
      w: 'mapRing{n}LabelW',
      labelOn: 'mapRing{n}LabelOn',
    });
    expect(rings.label).toEqual({
      font: {
        id: 'barlow-condensed-extrabold',
        size: 16,
        trackingEm: 0.06,
        lineHeight: 1,
        casing: 'upper',
      },
      format: '{km} km',
    });
    const field = (key: string) => composition.dataFields.find((entry) => entry.key === key)!;
    for (const key of [
      'mapRing1Label',
      'mapRing1LabelX',
      'mapRing1LabelY',
      'mapRing1LabelW',
      'mapRing1LabelOn',
    ])
      expect(field(key).operatorHidden, key).toBe(true);
    expect(field('mapRing1Label').defaultValue).toBe('10 KM');
    expect(field('mapRing1LabelBoxX').exposeToOgraf).toBe(false);
    expect(mapSlotFieldErrors(composition, readMapSlotBlock(composition)!)).toEqual([]);

    const keyOf = (id: string) => composition.dataFields.find((entry) => entry.id === id)?.key;
    const bound = (role: string) =>
      Object.fromEntries(
        layerOf(composition, made, role).bindings!.map((b) => [b.targetProperty, keyOf(b.fieldId)]),
      );
    expect(bound('ring1')['layer.opacity']).toBe('mapRing1On');
    expect(bound('ring1Label')).toEqual({
      content: 'mapRing1Label',
      'layer.x': 'mapRing1LabelBoxX',
      'layer.y': 'mapRing1LabelY',
      'layer.opacity': 'mapRing1LabelOn',
    });

    // The layer is wider than the server's measured box and centres on it.
    const spec = mapSlotGeometrySpecOf(composition.functions![0]!)!;
    const out = mapSlotGeometry(spec, {
      mapPin1X: 400,
      mapPin1Y: 800,
      mapRing1R: 50,
      mapRing1LabelX: 300,
      mapRing1LabelW: 60,
    });
    expect(out.mapRing1LabelBoxX).toBe(300 + 30 - spec.ringLabel![0] / 2);
    expect(Object.keys(composition.functions![0]!.inputs)).toEqual(
      expect.arrayContaining(['mapRing1LabelX', 'mapRing1LabelW']),
    );
  });

  it('leaves a sub-label field the user already had', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const userSub = createFieldDefinition('text', {
      key: 'sub',
      label: 'Sub',
      defaultValue: 'Mine',
    });
    composition.dataFields.push(userSub);
    materializeMapSlot(composition, kit);
    expect(composition.dataFields.some((field) => field.key === 'mapSub')).toBe(true);

    removeMapSlot(composition, 'main');

    expect(composition.dataFields.find((field) => field.id === userSub.id)).toEqual(userSub);
    expect(composition.dataFields.some((field) => field.key === 'mapSub')).toBe(false);
  });

  it('masks a soft-edged slot with a blurred ellipse and keeps the credit inside it', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const made = materializeMapSlot(composition, kit);
    const edge = layerOf(composition, made, 'edge');
    const ground = layerOf(composition, made, 'ground');
    const credit = layerOf(composition, made, 'credit');
    const slot = readMapSlotBlock(composition)!.slots[0]!;

    expect(edge.element.type).toBe('ellipse');
    expect(edge.isMaskOnly).toBe(true);
    expectPose(edge, 173, 650, 486, 319);
    expect(edge.effects.blur).toBe(22);
    expect(ground.mask).toEqual({ sourceLayerId: edge.id, mode: 'alpha', inverted: false });
    expectPose(credit, 256, 877, 320, 20);
    expect(slot.feather).toBe(96);
    expect(slot.keepOut).toContainEqual([256, 877, 320, 20]);

    poseLayer(ground, { x: 200, y: 500, width: 640, height: 420 });
    updateMapSlot(composition, made.slotId);
    expectPose(credit, 360, 777, 320, 20);
    expect(readMapSlotBlock(composition)!.slots[0]!.keepOut).toContainEqual([360, 777, 320, 20]);
  });

  it('takes the callout size from the plate, not from the kicker chip', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const made = materializeMapSlot(composition, kit);
    poseLayer(layerOf(composition, made, 'callout'), { width: 300, height: 100 });
    poseLayer(layerOf(composition, made, 'kicker'), { width: 400, height: 80 });

    updateMapSlot(composition, made.slotId);

    expect(readMapSlotBlock(composition)!.slots[0]!.callout!.size).toEqual([300, 100]);
  });
});

describe('map slot geometry source', () => {
  it.each(MAP_SLOT_STARTERS.map((starter) => starter.id))(
    'computes in the Function exactly what the canvas computes for %s',
    (id) => {
      const composition = createProject().compositions[0]!;
      const starter = MAP_SLOT_STARTERS.find((entry) => entry.id === id)!;
      materializeMapSlot(composition, starter.options);
      const fn = composition.functions![0]!;
      expect(fn.source).not.toMatch(/__name|__defProp|_ts_/);
      const spec = mapSlotGeometrySpecOf(fn)!;
      const run = new Function(`return ${fn.source};`)() as (context: {
        state: unknown;
        data: Record<string, unknown>;
      }) => { data: Record<string, number> };
      const cases: Array<[number, number, number, number]> = [
        [960, 540, 120, 90],
        [300, 40, 400, 0],
        [-20, 900, 0, 200],
      ];
      for (const [x, y, r, len] of cases) {
        const data: Record<string, unknown> = {};
        for (const pin of spec.pins) Object.assign(data, { [pin.x]: x, [pin.y]: y });
        for (const ring of spec.rings) {
          data[ring.r] = r;
          if (ring.ax && ring.aw) Object.assign(data, { [ring.ax]: x - 31, [ring.aw]: 62 });
        }
        if (spec.leader) data[spec.leader.len] = len;
        if (spec.calloutText)
          Object.assign(data, { [spec.calloutText.x]: x + 40, [spec.calloutText.y]: y - 200 });
        expect(run({ state: {}, data }).data).toEqual(mapSlotGeometry(spec, data));
      }
    },
  );
});
