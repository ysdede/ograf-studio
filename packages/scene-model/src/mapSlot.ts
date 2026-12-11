import { createAnimationTracksFromLegacyLayer } from './layerAnimation';
import {
  createDefaultTransform,
  createEllipseElement,
  createFieldDefinition,
  createImageElement,
  createLayerEffects,
  createLayerOfKind,
  createLayerSemantics,
  createRectangleElement,
  createTextElement,
  type NewLayerKind,
} from './factory';
import { createId } from './id';
import { buildLayerMotionKeyframes } from './motionPresets';
import { MAX_LOGIC_FUNCTIONS } from './logicFunctions';
import type {
  Composition,
  FieldDefinition,
  FieldValue,
  Layer,
  LayerBinding,
  LayerTransform,
  LogicFunctionDefinition,
  LogicJsonValue,
} from './types';

/**
 * Map slots for the broadcast map server (contract x-broadcast-map v1). The template owns the look;
 * the server fills declared fields with pictures and positions. The block travels as the default
 * of one exposed object field, because the EBU manifest schema admits only `v_` top-level keys.
 */
export const MAP_SLOT_CONTRACT = 'x-broadcast-map/1';
export const MAP_SLOT_BLOCK_FIELD_KEY = 'mapSlot';
/** Layer tag naming the slot a generated layer belongs to. */
export const MAP_SLOT_TAG = 'map-slot:';
export const MAP_SLOT_LIMITS = { pins: 32, labels: 64, rings: 8, slots: 8 } as const;

export type MapRect = [number, number, number, number];
export type MapPoint = [number, number];

export interface MapSlotLabelFont {
  /** Studio typography for the name layers. */
  family: string;
  weight: number;
  size: number;
  trackingEm?: number;
  lineHeight?: number;
  casing?: 'none' | 'upper';
  /** A font the server knows (GET /v1/ograf/fonts). Ignored when advances is given. */
  id?: string;
  /** Per-character advance in 1/1000 em, as Studio draws the family. */
  advances?: Record<string, number>;
}

export interface MapSlotOptions {
  slotId?: string;
  /** Field-name prefix for every generated field; a free one is chosen when taken. */
  fieldPrefix?: string;
  name?: string;
  box: MapRect;
  overscan?: number;
  looks?: string[];
  focusAnchor?: MapPoint;
  pictures?: { wide?: boolean; regions?: boolean; routes?: boolean };
  pins?: number;
  pinRadius?: number;
  labels?: number;
  labelFont?: MapSlotLabelFont;
  rings?: number;
  callout?: { size: [number, number]; fixed?: MapPoint; maxLeader?: number } | null;
  credit?: boolean;
  feather?: number;
  keepOut?: MapRect[];
}

/** The x-broadcast-map v1 slot object (schemas/x-broadcast-map.v1.schema.json). */
export interface MapSlotDeclaration {
  id: string;
  box: MapRect;
  dpr: 1;
  overscan?: number;
  looks?: string[];
  focus?: { anchor?: MapPoint };
  layers?: Partial<Record<'base' | 'wide' | 'regions' | 'routes', string>>;
  fields?: Partial<Record<'scaleRatio' | 'attribution' | 'focusX' | 'focusY', string>>;
  pins?: { pool: number; radius?: number; fields: { x: string; y: string; on: string } };
  labels?: {
    pool: number;
    fields: { text: string; x: string; y: string; on: string } & Record<string, string>;
    font: Omit<MapSlotLabelFont, 'family' | 'weight'>;
    placement?: string[];
    offset?: number;
    minGap?: number;
    pinClear?: number;
  };
  callout?: {
    size: [number, number];
    chip?: [number, number];
    fixed?: MapPoint;
    maxLeader?: number;
    fields: { x: string; y: string } & Record<string, string>;
  };
  rings?: { pool: number; fields: { r: string; on: string } };
  keepOut?: MapRect[];
  feather?: number;
  safe?: MapRect;
}

export interface MapSlotBlock {
  version: 1;
  slots: MapSlotDeclaration[];
}

export interface MaterializedMapSlot {
  slotId: string;
  name: string;
  groupId: string;
  timelineGroupId: string;
  blockFieldId: string;
  functionId: string;
  layers: Record<string, string>;
  fields: Record<string, string>;
}

/** The authored geometry a Function derives from fill values (pin centres, radii, leader). */
export interface MapSlotGeometrySpec {
  radius: number;
  anchor: MapPoint;
  leaderThickness: number;
  calloutPad: number;
  pins: Array<{ x: string; y: string; boxX: string; boxY: string }>;
  rings: Array<{ r: string; x: string; y: string; d: string }>;
  leader: { len: string; x: string; y: string; w: string; on: string } | null;
  calloutText: { x: string; y: string; outX: string; outY: string } | null;
}

/**
 * Self-contained on purpose: its source text is embedded in the generated Logic Function, and the
 * editor canvas (which runs no Functions) calls it directly for the same values.
 */
export const mapSlotGeometry = (spec: MapSlotGeometrySpec, data: Record<string, unknown>) => {
  const num = (value: unknown) => {
    const n = Number(value);
    return Number.isFinite(n) ? n : 0;
  };
  const out: Record<string, number> = {};
  for (const pin of spec.pins) {
    out[pin.boxX] = num(data[pin.x]) - spec.radius;
    out[pin.boxY] = num(data[pin.y]) - spec.radius;
  }
  const first = spec.pins[0];
  const cx = first ? num(data[first.x]) : spec.anchor[0];
  const cy = first ? num(data[first.y]) : spec.anchor[1];
  for (const ring of spec.rings) {
    const r = Math.max(0, num(data[ring.r]));
    out[ring.x] = cx - r;
    out[ring.y] = cy - r;
    out[ring.d] = 2 * r;
  }
  if (spec.leader) {
    const len = Math.max(0, num(data[spec.leader.len]));
    out[spec.leader.x] = cx;
    out[spec.leader.y] = cy - spec.leaderThickness / 2;
    out[spec.leader.w] = len > 0 ? len + spec.radius : 0;
    out[spec.leader.on] = len > 0 ? 1 : 0;
  }
  if (spec.calloutText) {
    out[spec.calloutText.outX] = num(data[spec.calloutText.x]) + spec.calloutPad;
    out[spec.calloutText.outY] = num(data[spec.calloutText.y]) + spec.calloutPad;
  }
  return out;
};

export function mapSlotFunctionSource(spec: MapSlotGeometrySpec): string {
  return `(() => {
  const spec = ${JSON.stringify(spec)};
  const geometry = ${mapSlotGeometry.toString()};
  return ({ state, data }) => ({ state: state || {}, data: geometry(spec, data || {}), wakeAt: null });
})()`;
}

export function isMapSlotBlock(value: unknown): value is MapSlotBlock {
  return (
    !!value &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    (value as { version?: unknown }).version === 1 &&
    Array.isArray((value as { slots?: unknown }).slots)
  );
}

export function mapSlotBlockField(composition: Composition): FieldDefinition | undefined {
  return composition.dataFields.find(
    (field) => field.type === 'object' && isMapSlotBlock(field.defaultValue),
  );
}

export function readMapSlotBlock(composition: Composition): MapSlotBlock | null {
  const field = mapSlotBlockField(composition);
  return field && isMapSlotBlock(field.defaultValue) ? field.defaultValue : null;
}

const DEFAULT_FONT: MapSlotLabelFont = {
  family: 'Barlow Condensed',
  weight: 800,
  size: 20,
  trackingEm: 0.03,
  lineHeight: 1,
  casing: 'none',
  id: 'barlow-condensed-extrabold',
};

const COLORS = {
  ground: '#1f2a36',
  pin: '#e8483b',
  pinRing: '#ffffff',
  ring: '#ffffff99',
  label: '#ffffff',
  leader: '#e8483b',
  plate: '#10161f',
  plateText: '#ffffff',
  credit: '#ffffffcc',
};

const clampInt = (value: number | undefined, min: number, max: number, fallback: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value! : fallback)));
const round2 = (value: number) => Math.round(value * 100) / 100;

function freeSlotId(block: MapSlotBlock | null, requested: string | undefined): string {
  const base = (requested ?? 'main')
    .toLowerCase()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^[^a-z0-9]+/, '')
    .slice(0, 28);
  const taken = new Set(block?.slots.map((slot) => slot.id) ?? []);
  const root = base || 'main';
  let id = root;
  for (let n = 2; taken.has(id); n++) id = `${root}${n}`;
  return id;
}

function freePrefix(composition: Composition, requested: string | undefined, probe: string[]) {
  const base = (requested ?? 'map').replace(/[^A-Za-z0-9_]+/g, '').replace(/^\d/, '_$&') || 'map';
  const keys = new Set(composition.dataFields.map((field) => field.key));
  for (let n = 1; ; n++) {
    const prefix = n === 1 ? base : `${base}${n}`;
    if (!probe.some((suffix) => keys.has(`${prefix}${suffix}`))) return prefix;
  }
}

function slotLayer(
  composition: Composition,
  kind: NewLayerKind,
  name: string,
  groupId: string,
  role: Layer['semantics']['role'],
  pose: LayerTransform,
): Layer {
  const layer = createLayerOfKind(kind);
  layer.name = name;
  layer.groupId = groupId;
  layer.semantics = createLayerSemantics({ role, tags: ['map-slot'] });
  layer.keyframes = buildLayerMotionKeyframes({
    composition,
    onAir: pose,
    style: 'none',
    entrance: 'none',
    exit: 'none',
    entranceDurationFrames: 2,
    exitDurationFrames: 2,
  });
  layer.animationTracks = createAnimationTracksFromLegacyLayer(layer);
  return layer;
}

/**
 * Adds one map slot: the x-broadcast-map declaration (in the `mapSlot` field's default), a field
 * for every declared name with "nothing filled" defaults, image layers bound to the picture URL
 * fields, pools of pins, names and rings, an optional callout with its leader, and one Logic
 * Function that turns fill centres and radii into layer boxes.
 */
export function materializeMapSlot(
  composition: Composition,
  options: MapSlotOptions,
): MaterializedMapSlot {
  const existingField = mapSlotBlockField(composition);
  const existingBlock = existingField
    ? (existingField.defaultValue as unknown as MapSlotBlock)
    : null;
  if (existingBlock && existingBlock.slots.length >= MAP_SLOT_LIMITS.slots)
    throw new Error(`A template can declare at most ${MAP_SLOT_LIMITS.slots} map slots.`);
  if ((composition.functions?.length ?? 0) >= MAX_LOGIC_FUNCTIONS)
    throw new Error(
      `A map slot needs one Function; this template already has ${MAX_LOGIC_FUNCTIONS}.`,
    );

  const [bx, by, bw, bh] = options.box.map((value) => Math.round(value)) as MapRect;
  if (!(bw >= 16 && bh >= 16)) throw new Error('A map slot box must be at least 16 × 16 px.');
  const box: MapRect = [bx, by, bw, bh];
  const overscan = Math.min(1.5, Math.max(1, options.overscan ?? 1));
  const anchor: MapPoint = options.focusAnchor
    ? [Math.round(options.focusAnchor[0]), Math.round(options.focusAnchor[1])]
    : [Math.round(bx + bw / 2), Math.round(by + bh / 2)];
  const pinCount = clampInt(options.pins, 0, MAP_SLOT_LIMITS.pins, 1);
  const labelCount = clampInt(options.labels, 0, MAP_SLOT_LIMITS.labels, 6);
  const ringCount = clampInt(options.rings, 0, MAP_SLOT_LIMITS.rings, 0);
  const radius = Math.min(64, Math.max(1, options.pinRadius ?? 9));
  const font = { ...DEFAULT_FONT, ...options.labelFont };
  // The default font id names Barlow Condensed 800; it must not attach to another family.
  if (
    !options.labelFont?.id &&
    (font.family !== DEFAULT_FONT.family || font.weight !== DEFAULT_FONT.weight)
  )
    delete font.id;
  const pictures = { wide: false, regions: false, routes: false, ...options.pictures };
  const callout = options.callout ?? null;
  const credit = options.credit !== false;
  const slotId = freeSlotId(existingBlock, options.slotId);
  const name = options.name?.trim() || (slotId === 'main' ? 'Map' : `Map ${slotId}`);
  const prefix = freePrefix(composition, options.fieldPrefix, [
    'Url',
    'WideUrl',
    'Pin1X',
    'Label1Text',
    'Ring1R',
    'CalloutX',
    'Credit',
  ]);
  const key = (suffix: string) => `${prefix}${suffix}`;
  const pool = (part: string) => `${prefix}${part}{n}`;
  const nth = (pattern: string, n: number) => pattern.replace('{n}', String(n));
  // The operator's place text: map desks follow a field named `place`, so the first slot takes it.
  const placeKey = composition.dataFields.some((field) => field.key === 'place')
    ? key('Place')
    : 'place';

  const groupId = createId('group');
  const timelineGroupId = createId('timeline-group');
  const fields: FieldDefinition[] = [];
  const fieldIds: Record<string, string> = {};
  const addField = (
    fieldKey: string,
    label: string,
    type: 'text' | 'number',
    defaultValue: FieldValue,
    flags: { hidden?: boolean; internal?: boolean } = {},
  ) => {
    const field = createFieldDefinition(type, {
      key: fieldKey,
      label,
      defaultValue,
      ...(flags.internal ? { exposeToOgraf: false } : {}),
      ...(flags.hidden ? { operatorHidden: true } : {}),
    });
    fields.push(field);
    fieldIds[fieldKey] = field.id;
    return field;
  };
  const fill = (fieldKey: string, label: string, type: 'text' | 'number', value: FieldValue) =>
    addField(fieldKey, label, type, value, { hidden: true });
  const derived = (fieldKey: string, label: string, value: number) =>
    addField(fieldKey, label, 'number', value, { internal: true });
  const bind = (fieldKey: string, targetProperty: string): LayerBinding => ({
    fieldId: fieldIds[fieldKey]!,
    targetProperty,
  });

  // ---- declaration ----
  const slot: MapSlotDeclaration = { id: slotId, box, dpr: 1 };
  if (overscan !== 1) slot.overscan = overscan;
  if (options.looks?.length) slot.looks = [...options.looks];
  slot.focus = { anchor };
  slot.layers = { base: key('Url') };
  if (pictures.wide) slot.layers.wide = key('WideUrl');
  if (pictures.regions) slot.layers.regions = key('RegionsUrl');
  if (pictures.routes) slot.layers.routes = key('RoutesUrl');
  const scalars: NonNullable<MapSlotDeclaration['fields']> = {};
  if (pictures.wide) scalars.scaleRatio = key('ScaleRatio');
  if (credit) scalars.attribution = key('Credit');
  if (Object.keys(scalars).length) slot.fields = scalars;
  if (pinCount)
    slot.pins = {
      pool: pinCount,
      radius,
      fields: { x: pool('Pin') + 'X', y: pool('Pin') + 'Y', on: pool('Pin') + 'On' },
    };
  const lineHeight = font.lineHeight ?? 1;
  const tracking = font.trackingEm ?? 0;
  if (labelCount) {
    const declaredFont: NonNullable<MapSlotDeclaration['labels']>['font'] = {
      ...(font.advances ? { advances: font.advances } : font.id ? { id: font.id } : {}),
      size: font.size,
      trackingEm: tracking,
      lineHeight,
      casing: font.casing ?? 'none',
    };
    slot.labels = {
      pool: labelCount,
      fields: {
        text: pool('Label') + 'Text',
        x: pool('Label') + 'X',
        y: pool('Label') + 'Y',
        on: pool('Label') + 'On',
      },
      font: declaredFont,
      placement: ['center'],
      minGap: 16,
    };
  }
  if (callout) {
    slot.callout = {
      size: [Math.round(callout.size[0]), Math.round(callout.size[1])],
      ...(callout.fixed ? { fixed: callout.fixed } : {}),
      maxLeader: callout.maxLeader ?? 150,
      fields: {
        x: key('CalloutX'),
        y: key('CalloutY'),
        leaderAngle: key('LeaderAngle'),
        leaderLen: key('LeaderLen'),
        on: key('CalloutOn'),
      },
    };
  }
  if (ringCount)
    slot.rings = { pool: ringCount, fields: { r: pool('Ring') + 'R', on: pool('Ring') + 'On' } };
  const margin = 8;
  const creditRect: MapRect = [
    bx + Math.round(bw / 2),
    by + bh - margin - 20,
    Math.round(bw / 2) - margin,
    20,
  ];
  // The pinned schema wants rects at least 1 px wide and at most 16 of them.
  const keepOut = [
    ...(options.keepOut ?? []),
    ...(credit && creditRect[2] >= 1 ? [creditRect] : []),
  ];
  if (keepOut.length > 16) throw new Error('A map slot takes at most 16 keep-out areas.');
  if (keepOut.length) slot.keepOut = keepOut;
  if (options.feather) slot.feather = options.feather;

  // Unfilled names are off; their authored spots list the pool inside the box for the designer.
  const labelHeight = round2(font.size * lineHeight);
  const labelStep = Math.ceil(labelHeight * 1.4);
  const labelRows = Math.max(1, Math.floor((bh - 16) / labelStep));
  const labelHome = (n: number): MapPoint => [
    bx + 8 + Math.floor((n - 1) / labelRows) * Math.round(bw / 3),
    by + 8 + ((n - 1) % labelRows) * labelStep,
  ];
  // ---- fields: fill outputs, hidden from the operator; defaults are "nothing filled" ----
  fill(key('Url'), `${name} picture`, 'text', '');
  if (pictures.wide) fill(key('WideUrl'), `${name} wide picture`, 'text', '');
  if (pictures.regions) fill(key('RegionsUrl'), `${name} regions`, 'text', '');
  if (pictures.routes) fill(key('RoutesUrl'), `${name} routes`, 'text', '');
  if (pictures.wide) fill(key('ScaleRatio'), `${name} push-in ratio`, 'number', 40);
  if (credit) fill(key('Credit'), `${name} credit`, 'text', '');
  for (let n = 1; n <= pinCount; n++) {
    fill(nth(slot.pins!.fields.x, n), `${name} pin ${n} x`, 'number', anchor[0]);
    fill(nth(slot.pins!.fields.y, n), `${name} pin ${n} y`, 'number', anchor[1]);
    fill(nth(slot.pins!.fields.on, n), `${name} pin ${n} on`, 'number', 0);
  }
  for (let n = 1; n <= labelCount; n++) {
    const f = slot.labels!.fields;
    fill(nth(f.text, n), `${name} name ${n}`, 'text', '');
    fill(nth(f.x, n), `${name} name ${n} x`, 'number', labelHome(n)[0]);
    fill(nth(f.y, n), `${name} name ${n} y`, 'number', labelHome(n)[1]);
    fill(nth(f.on, n), `${name} name ${n} on`, 'number', 0);
  }
  for (let n = 1; n <= ringCount; n++) {
    fill(nth(slot.rings!.fields.r, n), `${name} ring ${n} radius`, 'number', 0);
    fill(nth(slot.rings!.fields.on, n), `${name} ring ${n} on`, 'number', 0);
  }
  const plate = callout
    ? {
        x: callout.fixed?.[0] ?? Math.round(bx + bw - callout.size[0] - margin),
        y: callout.fixed?.[1] ?? Math.round(by + margin),
        w: Math.round(callout.size[0]),
        h: Math.round(callout.size[1]),
      }
    : null;
  if (plate) {
    fill(key('CalloutX'), `${name} callout x`, 'number', plate.x);
    fill(key('CalloutY'), `${name} callout y`, 'number', plate.y);
    fill(key('LeaderAngle'), `${name} leader angle`, 'number', 0);
    fill(key('LeaderLen'), `${name} leader length`, 'number', 0);
    fill(key('CalloutOn'), `${name} callout on`, 'number', 1);
    addField(placeKey, `${name} place`, 'text', 'Place');
  }

  // ---- derived geometry (internal fields written by the Function) ----
  const spec: MapSlotGeometrySpec = {
    radius,
    anchor,
    leaderThickness: 3,
    calloutPad: 16,
    pins: [],
    rings: [],
    leader: null,
    calloutText: null,
  };
  for (let n = 1; n <= pinCount; n++) {
    const boxX = key(`Pin${n}BoxX`);
    const boxY = key(`Pin${n}BoxY`);
    derived(boxX, `${name} pin ${n} box x`, anchor[0] - radius);
    derived(boxY, `${name} pin ${n} box y`, anchor[1] - radius);
    spec.pins.push({
      x: nth(slot.pins!.fields.x, n),
      y: nth(slot.pins!.fields.y, n),
      boxX,
      boxY,
    });
  }
  for (let n = 1; n <= ringCount; n++) {
    const x = key(`Ring${n}X`);
    const y = key(`Ring${n}Y`);
    const d = key(`Ring${n}D`);
    derived(x, `${name} ring ${n} x`, anchor[0]);
    derived(y, `${name} ring ${n} y`, anchor[1]);
    derived(d, `${name} ring ${n} size`, 0);
    spec.rings.push({ r: nth(slot.rings!.fields.r, n), x, y, d });
  }
  if (plate) {
    spec.leader = {
      len: key('LeaderLen'),
      x: key('LeaderX'),
      y: key('LeaderY'),
      w: key('LeaderW'),
      on: key('LeaderOn'),
    };
    derived(spec.leader.x, `${name} leader x`, anchor[0]);
    derived(spec.leader.y, `${name} leader y`, anchor[1] - spec.leaderThickness / 2);
    derived(spec.leader.w, `${name} leader width`, 0);
    derived(spec.leader.on, `${name} leader on`, 0);
    spec.calloutText = {
      x: key('CalloutX'),
      y: key('CalloutY'),
      outX: key('PlaceX'),
      outY: key('PlaceY'),
    };
    derived(spec.calloutText.outX, `${name} place x`, plate.x + spec.calloutPad);
    derived(spec.calloutText.outY, `${name} place y`, plate.y + spec.calloutPad);
  }

  // ---- layers, bottom to top ----
  const layers: Layer[] = [];
  const layerIds: Record<string, string> = {};
  const add = (role: string, layer: Layer) => {
    layers.push(layer);
    layerIds[role] = layer.id;
    return layer;
  };
  const pose = (x: number, y: number, width: number, height: number, extra = {}) =>
    createDefaultTransform({ x, y, width, height, ...extra });

  const ground = add(
    'ground',
    slotLayer(composition, 'rectangle', `${name} · Ground`, groupId, 'background', pose(...box)),
  );
  ground.element = createRectangleElement({ fill: COLORS.ground });
  ground.clipChildren = true;
  const pw = Math.round(bw * overscan);
  const ph = Math.round(bh * overscan);
  const picturePose = pose(bx + bw / 2 - pw / 2, by + bh / 2 - ph / 2, pw, ph);
  const picture = (role: string, label: string, fieldKey: string) => {
    const layer = add(
      role,
      slotLayer(composition, 'image', `${name} · ${label}`, groupId, 'image', picturePose),
    );
    layer.element = createImageElement({ src: null, fit: 'fill' });
    layer.parentId = ground.id;
    layer.bindings = [bind(fieldKey, 'src')];
  };
  if (pictures.wide) picture('widePicture', 'Wide picture', key('WideUrl'));
  picture('picture', 'Picture', key('Url'));
  if (pictures.regions) picture('regions', 'Regions', key('RegionsUrl'));
  if (pictures.routes) picture('routes', 'Routes', key('RoutesUrl'));
  spec.rings.forEach((ring, index) => {
    const n = index + 1;
    const layer = add(
      `ring${n}`,
      slotLayer(
        composition,
        'ellipse',
        `${name} · Ring ${n}`,
        groupId,
        'decorative',
        pose(anchor[0], anchor[1], 0, 0),
      ),
    );
    layer.element = createEllipseElement({
      fill: 'transparent',
      strokeColor: COLORS.ring,
      strokeWidth: 2,
    });
    layer.parentId = ground.id;
    layer.bindings = [
      bind(ring.x, 'layer.x'),
      bind(ring.y, 'layer.y'),
      bind(ring.d, 'layer.width'),
      bind(ring.d, 'layer.height'),
      bind(nth(slot.rings!.fields.on, n), 'layer.opacity'),
    ];
  });
  if (plate && spec.leader) {
    const leader = add(
      'leader',
      slotLayer(
        composition,
        'rectangle',
        `${name} · Leader`,
        groupId,
        'decorative',
        pose(anchor[0], anchor[1] - spec.leaderThickness / 2, 0, spec.leaderThickness, {
          transformOriginX: 0,
          transformOriginY: 0.5,
        }),
      ),
    );
    leader.element = createRectangleElement({ fill: COLORS.leader });
    leader.bindings = [
      bind(spec.leader.x, 'layer.x'),
      bind(spec.leader.y, 'layer.y'),
      bind(spec.leader.w, 'layer.width'),
      bind(key('LeaderAngle'), 'layer.rotation'),
      bind(spec.leader.on, 'layer.opacity'),
    ];
  }
  spec.pins.forEach((pin, index) => {
    const n = index + 1;
    const layer = add(
      `pin${n}`,
      slotLayer(
        composition,
        'ellipse',
        `${name} · Pin ${n}`,
        groupId,
        'decorative',
        pose(anchor[0] - radius, anchor[1] - radius, 2 * radius, 2 * radius),
      ),
    );
    layer.element = createEllipseElement({
      fill: COLORS.pin,
      strokeColor: COLORS.pinRing,
      strokeWidth: 3,
    });
    layer.bindings = [
      bind(pin.boxX, 'layer.x'),
      bind(pin.boxY, 'layer.y'),
      bind(nth(slot.pins!.fields.on, n), 'layer.opacity'),
    ];
  });
  for (let n = 1; n <= labelCount; n++) {
    const f = slot.labels!.fields;
    const layer = add(
      `label${n}`,
      slotLayer(
        composition,
        'text',
        `${name} · Name ${n}`,
        groupId,
        'label',
        pose(...labelHome(n), bw, labelHeight),
      ),
    );
    layer.element = createTextElement({
      content: '',
      color: COLORS.label,
      fontFamily: font.family,
      fontWeight: font.weight,
      fontSize: font.size,
      lineHeight,
      letterSpacing: round2(tracking * font.size),
      textTransform: font.casing === 'upper' ? 'uppercase' : 'none',
      textAlign: 'left',
      verticalAlign: 'top',
      autoFit: 'fixed',
      overflowPolicy: 'visible',
    });
    layer.effects = createLayerEffects({
      dropShadowEnabled: true,
      dropShadowColor: '#000000',
      dropShadowOpacity: 0.8,
      dropShadowOffsetX: 0,
      dropShadowOffsetY: 1,
      dropShadowBlur: 3,
    });
    layer.bindings = [
      bind(nth(f.text, n), 'content'),
      bind(nth(f.x, n), 'layer.x'),
      bind(nth(f.y, n), 'layer.y'),
      bind(nth(f.on, n), 'layer.opacity'),
    ];
  }
  if (credit) {
    const layer = add(
      'credit',
      slotLayer(composition, 'text', `${name} · Credit`, groupId, 'label', pose(...creditRect)),
    );
    layer.element = createTextElement({
      content: '',
      color: COLORS.credit,
      fontFamily: font.family,
      fontWeight: 500,
      fontSize: 13,
      lineHeight: 1,
      textAlign: 'right',
      verticalAlign: 'middle',
      autoFit: 'fixed',
      overflowPolicy: 'clip',
    });
    layer.bindings = [bind(key('Credit'), 'content')];
  }
  if (plate && spec.calloutText) {
    const plateLayer = add(
      'callout',
      slotLayer(
        composition,
        'rectangle',
        `${name} · Callout`,
        groupId,
        'container',
        pose(plate.x, plate.y, plate.w, plate.h),
      ),
    );
    plateLayer.element = createRectangleElement({ fill: COLORS.plate });
    plateLayer.bindings = [
      bind(key('CalloutX'), 'layer.x'),
      bind(key('CalloutY'), 'layer.y'),
      bind(key('CalloutOn'), 'layer.opacity'),
    ];
    const pad = spec.calloutPad;
    const text = add(
      'place',
      slotLayer(
        composition,
        'text',
        `${name} · Place`,
        groupId,
        'headline',
        pose(plate.x + pad, plate.y + pad, plate.w - 2 * pad, plate.h - 2 * pad),
      ),
    );
    text.element = createTextElement({
      content: 'Place',
      color: COLORS.plateText,
      fontFamily: font.family,
      fontWeight: font.weight,
      fontSize: Math.max(12, Math.min(48, Math.round((plate.h - 2 * pad) * 0.6))),
      verticalAlign: 'middle',
      autoFit: 'shrink-to-fit',
      overflowPolicy: 'clip',
    });
    text.bindings = [
      bind(placeKey, 'content'),
      bind(spec.calloutText.outX, 'layer.x'),
      bind(spec.calloutText.outY, 'layer.y'),
      bind(key('CalloutOn'), 'layer.opacity'),
    ];
  }

  // ---- the block field (one per template; a later slot appends to it) ----
  let blockField = existingField;
  if (blockField && existingBlock) {
    blockField.defaultValue = {
      ...existingBlock,
      slots: [...existingBlock.slots, slot],
    } as unknown as FieldValue;
  } else {
    let blockKey = MAP_SLOT_BLOCK_FIELD_KEY;
    for (let n = 2; composition.dataFields.some((field) => field.key === blockKey); n++)
      blockKey = `${MAP_SLOT_BLOCK_FIELD_KEY}${n}`;
    blockField = createFieldDefinition('object', {
      key: blockKey,
      label: 'Map slots',
      description: `${MAP_SLOT_CONTRACT} declaration for the broadcast map server.`,
      defaultValue: { version: 1, slots: [slot] } as unknown as FieldValue,
      properties: [],
      operatorHidden: true,
    });
    composition.dataFields.push(blockField);
  }

  const geometryFunction: LogicFunctionDefinition = {
    type: 'javascript',
    version: 1,
    id: createId('function'),
    name: `${name} geometry`,
    enabled: true,
    source: mapSlotFunctionSource(spec),
    inputs: Object.fromEntries(
      [
        ...spec.pins.flatMap((pin) => [pin.x, pin.y]),
        ...spec.rings.map((ring) => ring.r),
        ...(spec.leader ? [spec.leader.len] : []),
        ...(spec.calloutText ? [spec.calloutText.x, spec.calloutText.y] : []),
      ].map((fieldKey) => [fieldKey, fieldIds[fieldKey]!]),
    ),
    outputs: Object.fromEntries(
      Object.keys(mapSlotGeometry(spec, {})).map((fieldKey) => [fieldKey, fieldIds[fieldKey]!]),
    ),
    actions: [],
    initialState: { mapSlotGeometry: structuredClone(spec) as unknown as LogicJsonValue },
    timeoutMs: 100,
  };

  for (const layer of layers) {
    layer.semantics.tags.push(`${MAP_SLOT_TAG}${slotId}`);
    // Tracks carry the effect values too: build them once the effects are final.
    layer.animationTracks = createAnimationTracksFromLegacyLayer(layer);
  }
  composition.dataFields.push(...fields);
  composition.layers.push(...layers);
  if (Object.keys(geometryFunction.outputs).length)
    composition.functions = [...(composition.functions ?? []), geometryFunction];
  composition.layout.timelineFolders.push({
    id: timelineGroupId,
    name,
    color: '#3aa0c8',
    layerIds: layers.map((layer) => layer.id),
  });
  return {
    slotId,
    name,
    groupId,
    timelineGroupId,
    blockFieldId: blockField.id,
    functionId: Object.keys(geometryFunction.outputs).length ? geometryFunction.id : '',
    layers: layerIds,
    fields: fieldIds,
  };
}

/** The geometry spec of a map-slot Function, or null for any other Function. */
export function mapSlotGeometrySpecOf(fn: LogicFunctionDefinition): MapSlotGeometrySpec | null {
  const state = fn.initialState;
  if (!state || typeof state !== 'object' || Array.isArray(state)) return null;
  const spec = (state as Record<string, unknown>).mapSlotGeometry as
    MapSlotGeometrySpec | undefined;
  return spec && Array.isArray(spec.pins) && Array.isArray(spec.rings) ? spec : null;
}

/**
 * The values the map-slot Functions derive from fill data (keyed by field key), keyed by field
 * id. The editor canvas runs no Functions, so a canvas preview applies these itself.
 */
export function mapSlotDerivedValues(
  composition: Composition,
  data: Record<string, unknown>,
): Record<string, number> {
  const values: Record<string, number> = {};
  const byId = new Map(composition.dataFields.map((field) => [field.id, field]));
  for (const fn of composition.functions ?? []) {
    const spec = mapSlotGeometrySpecOf(fn);
    if (!spec || !fn.enabled) continue;
    const input: Record<string, unknown> = {};
    for (const [alias, fieldId] of Object.entries(fn.inputs)) {
      const field = byId.get(fieldId);
      if (field) input[alias] = data[field.key] ?? field.defaultValue;
    }
    for (const [alias, value] of Object.entries(mapSlotGeometry(spec, input))) {
      const fieldId = fn.outputs[alias];
      if (fieldId) values[fieldId] = value;
    }
  }
  return values;
}

/** Every field name a slot declares, with the JSON type the contract gives it. */
export function mapSlotDeclaredFields(
  slot: MapSlotDeclaration,
): Array<{ key: string; type: 'string' | 'number' }> {
  const out: Array<{ key: string; type: 'string' | 'number' }> = [];
  const add = (key: string | undefined, type: 'string' | 'number') => {
    if (key) out.push({ key, type });
  };
  const pool = (pattern: string | undefined, size: number, type: 'string' | 'number') => {
    if (!pattern) return;
    for (let n = 1; n <= size; n++) add(pattern.replace('{n}', String(n)), type);
  };
  for (const key of Object.values(slot.layers ?? {})) add(key, 'string');
  const scalars = slot.fields ?? {};
  add(scalars.scaleRatio, 'number');
  add(scalars.attribution, 'string');
  add(scalars.focusX, 'number');
  add(scalars.focusY, 'number');
  if (slot.pins)
    for (const pattern of Object.values(slot.pins.fields)) pool(pattern, slot.pins.pool, 'number');
  if (slot.labels)
    for (const [role, pattern] of Object.entries(slot.labels.fields))
      pool(pattern, slot.labels.pool, role === 'text' || role === 'anchor' ? 'string' : 'number');
  if (slot.callout) for (const key of Object.values(slot.callout.fields)) add(key, 'number');
  if (slot.rings)
    for (const pattern of Object.values(slot.rings.fields))
      pool(pattern, slot.rings.pool, 'number');
  return out;
}

/**
 * Studio's own check of a block against the template's fields: each declared name must be an
 * exposed field of the contract's type. The map server's validate-slot remains the authority.
 */
export function mapSlotFieldErrors(composition: Composition, block: MapSlotBlock): string[] {
  const errors: string[] = [];
  const byKey = new Map(composition.dataFields.map((field) => [field.key, field]));
  const jsonType = (field: FieldDefinition) =>
    ['number', 'integer', 'percentage', 'duration-ms'].includes(field.type) ? 'number' : 'string';
  for (const slot of block.slots)
    for (const { key, type } of mapSlotDeclaredFields(slot)) {
      const field = byKey.get(key);
      if (!field) errors.push(`Slot ${slot.id}: field ${key} is missing.`);
      else if (field.exposeToOgraf === false)
        errors.push(`Slot ${slot.id}: field ${key} must be exposed to OGraf.`);
      else if (jsonType(field) !== type)
        errors.push(`Slot ${slot.id}: field ${key} must be a ${type}.`);
    }
  return errors;
}

/** The slot id a generated layer belongs to, from its semantics tag. */
export function mapSlotIdOfLayer(layer: Pick<Layer, 'semantics'>): string | null {
  const tag = layer.semantics.tags.find((entry) => entry.startsWith(MAP_SLOT_TAG));
  return tag ? tag.slice(MAP_SLOT_TAG.length) : null;
}
