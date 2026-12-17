import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';
import {
  createProject,
  MAP_SLOT_BLOCK_FIELD_KEY,
  MAP_SLOT_STARTERS,
  mapSlotDerivedValues,
  mapSlotFieldErrors,
  mapSlotFunctionSource,
  mapSlotGeometry,
  mapSlotGeometrySpecOf,
  mapSlotReadyKey,
  materializeMapSlot,
  migrateProject,
  readMapSlotBlock,
  removeMapSlot,
  type Composition,
  type MapSlotOptions,
} from '@ograf-editor/scene-model';
import { validateManifest } from '@ograf-editor/validation';
import { assembleManifest } from './assembleManifest';
import { buildExportArtifactsWithRuntime } from './buildExportArtifacts';
import { compileDescriptor } from './compileDescriptor';

const fixture = (name: string) =>
  readFileSync(
    fileURLToPath(new URL(`../../../fixtures/broadcast-map/${name}`, import.meta.url)),
    'utf8',
  );
const pin = JSON.parse(fixture('PIN.json')) as { files: Record<string, string> };
const ajv = new Ajv2020({ strict: false, allErrors: true });
const validateBlock = ajv.compile(JSON.parse(fixture('x-broadcast-map.v1.schema.json')));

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

function slotProject() {
  const project = createProject();
  const composition = project.compositions[0]!;
  const made = materializeMapSlot(composition, options);
  return { project, composition, made };
}

function manifestOf(project: ReturnType<typeof createProject>, composition: Composition) {
  return assembleManifest(project, composition, compileDescriptor(composition));
}

describe('map slot authoring', () => {
  it('pins the contract schemas it tests against', () => {
    for (const [file, sha] of Object.entries(pin.files))
      expect(createHash('sha256').update(fixture(file)).digest('hex'), file).toBe(sha);
  });

  it('declares a v1 block that the pinned schema accepts and every field it names', () => {
    const { composition } = slotProject();
    const block = readMapSlotBlock(composition)!;
    expect(validateBlock(block), JSON.stringify(validateBlock.errors)).toBe(true);
    expect(mapSlotFieldErrors(composition, block)).toEqual([]);
    const slot = block.slots[0]!;
    expect(slot).toMatchObject({
      id: 'main',
      box: [96, 626, 640, 400],
      dpr: 1,
      overscan: 1.1,
      layers: { base: 'mapUrl', wide: 'mapWideUrl' },
      fields: { scaleRatio: 'mapScaleRatio', attribution: 'mapCredit' },
      pins: { pool: 3, fields: { x: 'mapPin{n}X', y: 'mapPin{n}Y', on: 'mapPin{n}On' } },
      labels: { pool: 6, font: { id: 'barlow-condensed-extrabold', size: 20 } },
      rings: { pool: 2 },
      callout: { size: [362, 101], fixed: [530, 584] },
    });
  });

  it('exports the block as the mapSlot default, valid for EBU, with fill fields hidden', () => {
    const { project, composition } = slotProject();
    const manifest = manifestOf(project, composition);
    expect(validateManifest(manifest)).toEqual({ valid: true, errors: [] });
    expect(Object.keys(manifest).filter((key) => key.startsWith('x-'))).toEqual([]);
    const properties = manifest.schema!.properties as Record<string, Record<string, unknown>>;
    expect(JSON.stringify(properties[MAP_SLOT_BLOCK_FIELD_KEY]!.default)).toBe(
      JSON.stringify(readMapSlotBlock(composition)),
    );
    expect(properties[MAP_SLOT_BLOCK_FIELD_KEY]!.hidden).toBe(true);
    expect(properties.mapUrl).toMatchObject({ type: 'string', default: '', hidden: true });
    expect(properties.mapPin1X).toMatchObject({ type: 'number', default: 456, hidden: true });
    expect(properties.mapLabel6On).toMatchObject({ type: 'number', default: 0 });
    expect(properties.place).toMatchObject({ type: 'string', default: 'Place' });
    expect(properties.place!.hidden).toBeUndefined();
    // Function-written geometry stays inside the template.
    expect(properties.mapPin1BoxX).toBeUndefined();
    expect(properties.mapLeaderW).toBeUndefined();
  });

  it('survives a save and reopen: same manifest, same geometry Function', () => {
    const { project, composition } = slotProject();
    const reopened = migrateProject(JSON.parse(JSON.stringify(project)) as typeof project);
    const again = reopened.compositions[0]!;
    expect(manifestOf(reopened, again)).toEqual(manifestOf(project, composition));
    expect(again.functions).toEqual(composition.functions);
    expect(mapSlotGeometrySpecOf(again.functions![0]!)).toEqual(
      mapSlotGeometrySpecOf(composition.functions![0]!),
    );
    expect(mapSlotFieldErrors(again, readMapSlotBlock(again)!)).toEqual([]);
  });

  it('binds pictures, pools and the callout to the declared fields', () => {
    const { composition, made } = slotProject();
    const keyOf = (fieldId: string) => composition.dataFields.find((f) => f.id === fieldId)?.key;
    const layer = (role: string) => composition.layers.find((l) => l.id === made.layers[role])!;
    const bound = (role: string) =>
      Object.fromEntries(layer(role).bindings.map((b) => [b.targetProperty, keyOf(b.fieldId)]));
    expect(bound('picture')).toEqual({ src: 'mapUrl' });
    expect(bound('widePicture')).toEqual({ src: 'mapWideUrl' });
    expect(layer('picture').keyframes[0]!.transform).toMatchObject({
      x: 64,
      y: 606,
      width: 704,
      height: 440,
    });
    expect(bound('label4')).toEqual({
      content: 'mapLabel4Text',
      'layer.x': 'mapLabel4X',
      'layer.y': 'mapLabel4Y',
      'layer.opacity': 'mapLabel4On',
    });
    expect(bound('pin2')).toMatchObject({ 'layer.opacity': 'mapPin2On', 'layer.x': 'mapPin2BoxX' });
    expect(bound('leader')).toMatchObject({ 'layer.rotation': 'mapLeaderAngle' });
    expect(layer('picture').parentId).toBe(made.layers.ground);
    expect(layer('ground').clipChildren).toBe(true);
  });

  it('runs the same geometry in the exported Function and on the canvas', () => {
    const { composition } = slotProject();
    const fn = composition.functions!.at(-1)!;
    const spec = mapSlotGeometrySpecOf(fn)!;
    expect(fn.source).toBe(mapSlotFunctionSource(spec));
    const data = {
      mapPin1X: 456,
      mapPin1Y: 776,
      mapPin2X: 300.5,
      mapPin2Y: 700,
      mapRing1R: 182.9,
      mapLeaderLen: 118.6,
      mapCalloutX: 530,
      mapCalloutY: 584,
    };
    const run = new Function(`return ${fn.source}`)() as (context: {
      state: unknown;
      data: Record<string, unknown>;
    }) => { data: Record<string, number> };
    const exported = run({ state: fn.initialState, data }).data;
    expect(exported).toEqual(mapSlotGeometry(spec, data));
    expect(exported).toMatchObject({
      mapPin1BoxX: 447,
      mapPin2BoxY: 691,
      mapRing1X: 456 - 182.9,
      mapRing1D: 365.8,
      mapLeaderW: 127.6,
      mapLeaderOn: 1,
      mapPlaceX: 546,
    });
    const byId = mapSlotDerivedValues(composition, data);
    expect(byId[fn.outputs.mapLeaderW!]).toBe(127.6);
    expect(Object.keys(byId).sort()).toEqual(Object.values(fn.outputs).sort());
  });

  it('removes a slot without touching the other, then removes the block field with the last', () => {
    const project = createProject();
    const composition = project.compositions[0]!;
    const first = materializeMapSlot(composition, options);
    const second = materializeMapSlot(composition, {
      box: [1100, 200, 600, 400],
      labels: 2,
      callout: { size: [240, 64] },
    });
    // As the store does: a Function makes the template real-time only.
    project.supportsNonRealTime = false;

    removeMapSlot(composition, first.slotId);
    const block = readMapSlotBlock(composition)!;
    expect(block.slots.map((slot) => slot.id)).toEqual([second.slotId]);
    expect(mapSlotFieldErrors(composition, block)).toEqual([]);
    expect(
      buildExportArtifactsWithRuntime(project, composition, 'class GraphicElement {}').errors,
    ).toEqual([]);

    removeMapSlot(composition, second.slotId);
    expect(readMapSlotBlock(composition)).toBeNull();
    expect(composition.dataFields.some((field) => field.key === MAP_SLOT_BLOCK_FIELD_KEY)).toBe(
      false,
    );
  });

  it('adds a second slot to the same block with its own fields', () => {
    const { composition } = slotProject();
    materializeMapSlot(composition, {
      box: [1100, 200, 600, 400],
      labels: 2,
      callout: { size: [240, 64] },
    });
    const block = readMapSlotBlock(composition)!;
    expect(block.slots.map((slot) => slot.id)).toEqual(['main', 'main2']);
    expect(block.slots[1]!.layers).toEqual({ base: 'map2Url' });
    expect(validateBlock(block)).toBe(true);
    expect(mapSlotFieldErrors(composition, block)).toEqual([]);
    expect(composition.dataFields.filter((f) => f.key.startsWith('mapSlot'))).toHaveLength(1);
    const keys = composition.dataFields.map((f) => f.key);
    expect(keys.filter((k) => /^(place|map2Place)$/.test(k)).sort()).toEqual([
      'map2Place',
      'place',
    ]);
  });
});

describe('map slot starters and the ready gate', () => {
  it.each(MAP_SLOT_STARTERS.map((starter) => [starter.id, starter] as const))(
    '%s builds a valid, exportable slot',
    (_id, starter) => {
      const project = createProject();
      const composition = project.compositions[0]!;
      materializeMapSlot(composition, { name: 'Map', ...starter.options });
      const block = readMapSlotBlock(composition)!;
      expect(validateBlock(block), JSON.stringify(validateBlock.errors)).toBe(true);
      expect(mapSlotFieldErrors(composition, block)).toEqual([]);
      expect(block.slots[0]!.looks).toEqual(starter.options.looks);
      expect(validateManifest(manifestOf(project, composition))).toEqual({
        valid: true,
        errors: [],
      });
      const ground = composition.layers.find((layer) => layer.name === 'Map · Ground')!;
      if (starter.options.colors?.ground)
        expect(ground.element).toMatchObject({ fill: starter.options.colors.ground });
    },
  );

  it('hides the slot until a prepared fill sets mapReady to 1', () => {
    const { project, composition, made } = slotProject();
    const slot = readMapSlotBlock(composition)!.slots[0]!;
    expect(mapSlotReadyKey(composition, slot)).toBe('mapReady');
    const ready = composition.dataFields.find((field) => field.key === 'mapReady')!;
    expect(ready.defaultValue).toBe(0);
    const ground = composition.layers.find((layer) => layer.id === made.layers.ground)!;
    expect(ground.visualRules).toHaveLength(1);
    expect(ground.visualRules[0]).toMatchObject({
      fieldId: ready.id,
      operator: 'not-equals',
      value: 1,
      hostGroupId: ground.groupId,
      actions: [{ type: 'visibility', visible: false }],
    });
    // The operator sees it (Lino sets it by hand); desks set it from the fill's prepared.
    const properties = manifestOf(project, composition).schema!.properties as Record<
      string,
      Record<string, unknown>
    >;
    expect(properties.mapReady).toMatchObject({ type: 'number', default: 0 });
    expect(properties.mapReady!.hidden).toBeUndefined();
  });

  it('leaves the gate out on request', () => {
    const composition = createProject().compositions[0]!;
    const made = materializeMapSlot(composition, { ...options, readyGate: false });
    expect(mapSlotReadyKey(composition, readMapSlotBlock(composition)!.slots[0]!)).toBeNull();
    const ground = composition.layers.find((layer) => layer.id === made.layers.ground)!;
    expect(ground.visualRules).toEqual([]);
  });
});
