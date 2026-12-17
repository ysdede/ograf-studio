import { createAnimationTracksFromLegacyLayer, getLayerTransformAtFrame } from './layerAnimation';
import { assertMaskSourcesRemovable } from './masking';
import { assertModifierSourcesRemovable } from './modifierReferences';
import { syncCompositionShaderParameterFields } from './shaderFields';
import { pruneVisualRuleReferences, rehomeVisualRuleGroupOwners } from './visualRules';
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
import { createLayerVisualRule } from './visualRules';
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
  /**
   * Ring labels the map server places on each ring line; the texts are the canvas defaults until a
   * fill writes the real ones ("10 KM"). One per ring.
   */
  ringLabels?: string[];
  /** The server's label text, with {km} for the distance (default "{km} KM"). */
  ringLabelFormat?: string;
  callout?: {
    size: [number, number];
    fixed?: MapPoint;
    maxLeader?: number;
    /** Kicker chip above the plate's top-left corner; `text` is the default of the operator's field. */
    kicker?: { size: [number, number]; text?: string };
    /** A second, smaller line under the place (the operator's `sub` field). */
    sub?: boolean;
    /** Upper-case place text; defaults to the name font's casing. */
    caps?: boolean;
  } | null;
  credit?: boolean;
  feather?: number;
  /**
   * `soft` fades the map to alpha over the `feather` band (default 32 px) instead of a hard
   * rectangle; the server keeps names out of that band.
   */
  edge?: 'hard' | 'soft';
  keepOut?: MapRect[];
  /** Colours of the generated layers; `ground: 'transparent'` leaves the map over the picture behind. */
  colors?: Partial<MapSlotColors>;
  /**
   * Adds `mapReady` (0 by default): the slot stays hidden until a prepared fill sets it to 1, so an
   * unfilled or failed map never goes to air. Map desks set it from the fill's `prepared`.
   */
  readyGate?: boolean;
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
  rings?: {
    pool: number;
    fields: {
      r: string;
      on: string;
      text?: string;
      x?: string;
      y?: string;
      w?: string;
      labelOn?: string;
    };
    label?: {
      font: Omit<MapSlotLabelFont, 'family' | 'weight'>;
      format?: string;
      angles?: number[];
    };
  };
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
  /**
   * A ring's circle box, and its label layer's x (`lx`). With `ax` and `aw` (the server's label
   * box left and width) the layer centres on that box; without them (slots made before the
   * contract had ring labels) the label sits on the ring's top and `ly` is its y.
   */
  rings: Array<{
    r: string;
    x: string;
    y: string;
    d: string;
    lx?: string;
    ly?: string;
    ax?: string;
    aw?: string;
  }>;
  /** Ring label layer [w, h] and the slot's top edge (used by the older on-top placement). */
  ringLabel?: [number, number, number];
  /** Callout layers other than the place text, offset from the callout's top-left corner. */
  calloutParts?: Array<{ dx: number; dy: number; outX: string; outY: string }>;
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
    if (ring.lx && ring.ax && ring.aw && spec.ringLabel) {
      out[ring.lx] = num(data[ring.ax]) + num(data[ring.aw]) / 2 - spec.ringLabel[0] / 2;
    } else if (ring.lx && ring.ly && spec.ringLabel) {
      const onTop = cy - r + 6 >= spec.ringLabel[2] + 4;
      const lean = onTop ? 0 : r * Math.SQRT1_2;
      out[ring.lx] = cx - lean - spec.ringLabel[0] / 2;
      out[ring.ly] = onTop ? cy - r + 6 : cy - lean + 6;
    }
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
    for (const part of spec.calloutParts || []) {
      out[part.outX] = num(data[spec.calloutText.x]) + part.dx;
      out[part.outY] = num(data[spec.calloutText.y]) + part.dy;
    }
  }
  return out;
};

/**
 * mapSlotGeometry as plain JavaScript for the generated Function. It is written out rather than
 * taken from mapSlotGeometry.toString(): a compiler may wrap that text in helpers (esbuild's
 * __name under tsx) that the Function sandbox lacks, and the source would differ between hosts.
 * A test keeps the two in step.
 */
export const MAP_SLOT_GEOMETRY_SOURCE = `(spec, data) => {
    const num = (value) => {
      const n = Number(value);
      return Number.isFinite(n) ? n : 0;
    };
    const out = {};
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
      if (ring.lx && ring.ax && ring.aw && spec.ringLabel) {
        out[ring.lx] = num(data[ring.ax]) + num(data[ring.aw]) / 2 - spec.ringLabel[0] / 2;
      } else if (ring.lx && ring.ly && spec.ringLabel) {
        const onTop = cy - r + 6 >= spec.ringLabel[2] + 4;
        const lean = onTop ? 0 : r * Math.SQRT1_2;
        out[ring.lx] = cx - lean - spec.ringLabel[0] / 2;
        out[ring.ly] = onTop ? cy - r + 6 : cy - lean + 6;
      }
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
      for (const part of spec.calloutParts || []) {
        out[part.outX] = num(data[spec.calloutText.x]) + part.dx;
        out[part.outY] = num(data[spec.calloutText.y]) + part.dy;
      }
    }
    return out;
  }`;

export function mapSlotFunctionSource(spec: MapSlotGeometrySpec): string {
  return `(() => {
  const spec = ${JSON.stringify(spec)};
  const geometry = ${MAP_SLOT_GEOMETRY_SOURCE};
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

export interface MapSlotColors {
  ground: string;
  pin: string;
  pinRing: string;
  ring: string;
  label: string;
  /** Shadow behind names: dark under light names, light under dark ones. */
  labelHalo: string;
  leader: string;
  plate: string;
  plateText: string;
  kicker: string;
  kickerText: string;
  ringLabel: string;
  credit: string;
}

export const MAP_SLOT_COLORS: MapSlotColors = {
  ground: '#1f2a36',
  pin: '#e8483b',
  pinRing: '#ffffff',
  ring: '#ffffff99',
  label: '#ffffff',
  labelHalo: '#000000',
  leader: '#e8483b',
  plate: '#10161f',
  plateText: '#ffffff',
  kicker: '#d73431',
  kickerText: '#ffffff',
  ringLabel: '#ffffff',
  credit: '#ffffffcc',
};

const clampInt = (value: number | undefined, min: number, max: number, fallback: number) =>
  Math.min(max, Math.max(min, Math.round(Number.isFinite(value) ? value! : fallback)));
const round2 = (value: number) => Math.round(value * 100) / 100;

const MAP_SLOT_MARGIN = 8;

/**
 * The credit strip: along the box's bottom edge, or bottom-centre inside the opaque core of a
 * feathered edge, where a corner would fade away. Its keep-out rect and layer share this pose.
 */
function mapSlotCreditRect(box: MapRect, feathered = false): MapRect {
  const [x, y, width, height] = box;
  if (feathered)
    return [
      x + Math.round(width * 0.25),
      y + Math.round(height * 0.66),
      Math.round(width * 0.5),
      20,
    ];
  return [
    x + Math.round(width / 2),
    y + height - MAP_SLOT_MARGIN - 20,
    Math.round(width / 2) - MAP_SLOT_MARGIN,
    20,
  ];
}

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

/** Sanitized root of the field-name prefix; later candidates append a number to it. */
function mapSlotPrefixRoot(requested: string | undefined): string {
  return (requested ?? 'map').replace(/[^A-Za-z0-9_]+/g, '').replace(/^\d/, '_$&') || 'map';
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

interface MapSlotBuildInput {
  slotId: string;
  name: string;
  prefix: string;
  placeKey: string;
  box: MapRect;
  overscan: number;
  anchor: MapPoint;
  pinCount: number;
  labelCount: number;
  ringCount: number;
  radius: number;
  font: MapSlotLabelFont;
  pictures: { wide: boolean; regions: boolean; routes: boolean };
  callout: MapSlotOptions['callout'];
  credit: boolean;
  looks: string[] | undefined;
  keepOut: MapRect[];
  creditRect: MapRect;
  feather: number;
  ringLabelOptions: string[] | undefined;
  ringLabelFormat: string | undefined;
  edge: MapSlotOptions['edge'];
  colors: MapSlotColors;
  readyGate: boolean;
}

interface BuiltMapSlot {
  slot: MapSlotDeclaration;
  fields: FieldDefinition[];
  layers: Layer[];
  fieldIds: Record<string, string>;
  layerIds: Record<string, string>;
  groupId: string;
  timelineGroupId: string;
  fn: LogicFunctionDefinition;
}

/**
 * Builds a slot's declaration, fields, layers and Function without touching the composition.
 * A clashing prefix discards the whole build, so the clash check can read the fields it made.
 */
function buildMapSlot(composition: Composition, input: MapSlotBuildInput): BuiltMapSlot {
  const {
    slotId,
    name,
    prefix,
    placeKey,
    box,
    overscan,
    anchor,
    pinCount,
    labelCount,
    ringCount,
    radius,
    font,
    pictures,
    callout,
    colors,
    readyGate,
    credit,
    keepOut,
    creditRect,
    feather,
    ringLabelOptions,
    ringLabelFormat,
    edge: edgeKind,
    looks,
  } = input;
  const [bx, by, bw, bh] = box;
  const key = (suffix: string) => `${prefix}${suffix}`;
  const pool = (part: string) => `${prefix}${part}{n}`;
  const nth = (pattern: string, n: number) => pattern.replace('{n}', String(n));
  // The operator's text: map desks follow fields named `place`, so the first slot takes it.
  const operatorKey = (plain: string, suffix: string) =>
    composition.dataFields.some((field) => field.key === plain) ? key(suffix) : plain;
  const kickerKey = operatorKey('kicker', 'Kicker');
  const subKey = operatorKey('sub', 'Sub');
  const ringLabels = (ringLabelOptions ?? []).slice(0, ringCount);
  // A format alone still labels every ring; the texts are then empty until a fill.
  if (ringLabelFormat && ringCount) while (ringLabels.length < ringCount) ringLabels.push('');
  const ringLabelsOn = ringLabels.length > 0;
  const ringLabelHeight = Math.round(Math.max(12, font.size * 0.8));
  const ringLabelWidth = Math.round(ringLabelHeight * 6);
  const edgeSoft = edgeKind === 'soft';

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
  if (looks?.length) slot.looks = [...looks];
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
      ...(callout.kicker
        ? {
            chip: [Math.round(callout.kicker.size[0]), Math.round(callout.kicker.size[1])] as [
              number,
              number,
            ],
          }
        : {}),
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
  if (ringCount) {
    slot.rings = { pool: ringCount, fields: { r: pool('Ring') + 'R', on: pool('Ring') + 'On' } };
    if (ringLabelsOn) {
      Object.assign(slot.rings.fields, {
        text: pool('Ring') + 'Label',
        x: pool('Ring') + 'LabelX',
        y: pool('Ring') + 'LabelY',
        w: pool('Ring') + 'LabelW',
        labelOn: pool('Ring') + 'LabelOn',
      });
      slot.rings.label = {
        font: {
          ...(font.advances ? { advances: font.advances } : font.id ? { id: font.id } : {}),
          size: ringLabelHeight,
          trackingEm: 0.06,
          lineHeight: 1,
          casing: 'upper',
        },
        ...(ringLabelFormat ? { format: ringLabelFormat } : {}),
      };
    }
  }
  if (keepOut.length) slot.keepOut = keepOut;
  if (feather) slot.feather = feather;

  // Unfilled names are off; their authored spots list the pool inside the box for the designer.
  const labelHeight = round2(font.size * lineHeight);
  const labelStep = Math.ceil(labelHeight * 1.4);
  const labelRows = Math.max(1, Math.floor((bh - 16) / labelStep));
  const labelHome = (n: number): MapPoint => [
    bx + 8 + Math.floor((n - 1) / labelRows) * Math.round(bw / 3),
    by + 8 + ((n - 1) % labelRows) * labelStep,
  ];
  // ---- fields: fill outputs, GDD hidden (Studio forms and Hub labels skip them); defaults are "nothing filled" ----
  if (readyGate) addField(key('Ready'), `${name} ready`, 'number', 0);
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
    const f = slot.rings!.fields;
    fill(nth(f.r, n), `${name} ring ${n} radius`, 'number', 0);
    fill(nth(f.on, n), `${name} ring ${n} on`, 'number', 0);
    if (!ringLabelsOn) continue;
    fill(nth(f.text!, n), `${name} ring ${n} label`, 'text', ringLabels[n - 1] ?? '');
    fill(nth(f.x!, n), `${name} ring ${n} label x`, 'number', anchor[0] - ringLabelWidth / 2);
    fill(nth(f.y!, n), `${name} ring ${n} label y`, 'number', anchor[1]);
    fill(nth(f.w!, n), `${name} ring ${n} label width`, 'number', ringLabelWidth);
    fill(nth(f.labelOn!, n), `${name} ring ${n} label on`, 'number', 0);
  }
  const plate = callout
    ? {
        x: callout.fixed?.[0] ?? Math.round(bx + bw - callout.size[0] - MAP_SLOT_MARGIN),
        y: callout.fixed?.[1] ?? Math.round(by + MAP_SLOT_MARGIN),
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
    if (callout?.sub) addField(subKey, `${name} sub-label`, 'text', '');
    if (callout?.kicker) addField(kickerKey, `${name} kicker`, 'text', callout.kicker.text ?? '');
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
    const ring: MapSlotGeometrySpec['rings'][number] = { r: nth(slot.rings!.fields.r, n), x, y, d };
    if (ringLabelsOn) {
      ring.lx = key(`Ring${n}LabelBoxX`);
      ring.ax = nth(slot.rings!.fields.x!, n);
      ring.aw = nth(slot.rings!.fields.w!, n);
      derived(ring.lx, `${name} ring ${n} label box x`, anchor[0] - ringLabelWidth / 2);
    }
    spec.rings.push(ring);
  }
  if (ringLabelsOn) spec.ringLabel = [ringLabelWidth, ringLabelHeight, by];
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
    const part = (role: string, dx: number, dy: number) => {
      const out = { dx, dy, outX: key(`${role}X`), outY: key(`${role}Y`) };
      derived(out.outX, `${name} ${role.toLowerCase()} x`, plate.x + dx);
      derived(out.outY, `${name} ${role.toLowerCase()} y`, plate.y + dy);
      (spec.calloutParts ??= []).push(out);
    };
    if (callout?.kicker) part('Kicker', 0, -Math.round(callout.kicker.size[1]));
    if (callout?.sub)
      part(
        'Sub',
        spec.calloutPad,
        spec.calloutPad + Math.round((plate.h - 2 * spec.calloutPad) * 0.62),
      );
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
  ground.element = createRectangleElement({ fill: colors.ground });
  ground.clipChildren = true;
  if (readyGate)
    ground.visualRules = [
      createLayerVisualRule({
        name: `${name} waits for its fill`,
        hostGroupId: groupId,
        fieldId: fieldIds[key('Ready')]!,
        operator: 'not-equals',
        value: 1,
        actions: [{ type: 'visibility', visible: false }],
      }),
    ];
  // The soft edge is the kit's: a blurred ellipse over 76% of the box, so the map fades to
  // alpha on every side. `feather` is the band the server keeps names out of.
  const edge =
    edgeSoft && feather
      ? add(
          'edge',
          slotLayer(
            composition,
            'ellipse',
            `${name} · Edge`,
            groupId,
            'decorative',
            pose(bx + bw * 0.12, by + bh * 0.12, bw * 0.76, bh * 0.76),
          ),
        )
      : null;
  if (edge) {
    edge.element = createEllipseElement({ fill: '#ffffff' });
    edge.effects = createLayerEffects({ blur: Math.max(1, Math.round(bh * 0.052)) });
    edge.isMaskOnly = true;
    if (colors.ground !== 'transparent')
      ground.mask = { sourceLayerId: edge.id, mode: 'alpha', inverted: false };
  }
  const softEdge = (layer: Layer) => {
    if (edge) layer.mask = { sourceLayerId: edge.id, mode: 'alpha', inverted: false };
  };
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
    softEdge(layer);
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
      strokeColor: colors.ring,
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
    softEdge(layer);
    if (!ring.lx || !ring.ax || !spec.ringLabel) return;
    const f = slot.rings!.fields;
    const label = add(
      `ring${n}Label`,
      slotLayer(
        composition,
        'text',
        `${name} · Ring ${n} label`,
        groupId,
        'label',
        pose(anchor[0] - spec.ringLabel[0] / 2, anchor[1], spec.ringLabel[0], spec.ringLabel[1]),
      ),
    );
    label.element = createTextElement({
      content: ringLabels[index] ?? '',
      color: colors.ringLabel,
      fontFamily: font.family,
      fontWeight: font.weight,
      fontSize: ringLabelHeight,
      lineHeight: 1,
      letterSpacing: round2(0.06 * ringLabelHeight),
      textTransform: 'uppercase',
      textAlign: 'center',
      verticalAlign: 'top',
      autoFit: 'fixed',
      overflowPolicy: 'visible',
    });
    label.bindings = [
      bind(nth(f.text!, n), 'content'),
      bind(ring.lx, 'layer.x'),
      bind(nth(f.y!, n), 'layer.y'),
      bind(nth(f.labelOn!, n), 'layer.opacity'),
    ];
    softEdge(label);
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
    leader.element = createRectangleElement({ fill: colors.leader });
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
      fill: colors.pin,
      strokeColor: colors.pinRing,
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
      color: colors.label,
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
      dropShadowColor: colors.labelHalo,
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
      color: colors.credit,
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
    plateLayer.element = createRectangleElement({ fill: colors.plate });
    plateLayer.bindings = [
      bind(key('CalloutX'), 'layer.x'),
      bind(key('CalloutY'), 'layer.y'),
      bind(key('CalloutOn'), 'layer.opacity'),
    ];
    const pad = spec.calloutPad;
    const inner = plate.h - 2 * pad;
    const placeHeight = callout?.sub ? Math.round(inner * 0.62) : inner;
    const text = add(
      'place',
      slotLayer(
        composition,
        'text',
        `${name} · Place`,
        groupId,
        'headline',
        pose(plate.x + pad, plate.y + pad, plate.w - 2 * pad, placeHeight),
      ),
    );
    text.element = createTextElement({
      content: 'Place',
      color: colors.plateText,
      fontFamily: font.family,
      fontWeight: font.weight,
      fontSize: Math.max(12, Math.min(64, Math.round(placeHeight * (callout?.sub ? 0.95 : 0.6)))),
      letterSpacing: round2(0.02 * placeHeight),
      textTransform: (callout?.caps ?? font.casing === 'upper') ? 'uppercase' : 'none',
      verticalAlign: callout?.sub ? 'bottom' : 'middle',
      autoFit: 'shrink-to-fit',
      overflowPolicy: 'clip',
    });
    text.bindings = [
      bind(placeKey, 'content'),
      bind(spec.calloutText.outX, 'layer.x'),
      bind(spec.calloutText.outY, 'layer.y'),
      bind(key('CalloutOn'), 'layer.opacity'),
    ];
    const partOf = (role: string) => spec.calloutParts!.find((p) => p.outX === key(`${role}X`))!;
    if (callout?.sub) {
      const subPart = partOf('Sub');
      const sub = add(
        'sub',
        slotLayer(
          composition,
          'text',
          `${name} · Sub-label`,
          groupId,
          'subheadline',
          pose(plate.x + subPart.dx, plate.y + subPart.dy, plate.w - 2 * pad, inner - placeHeight),
        ),
      );
      sub.element = createTextElement({
        content: '',
        color: colors.plateText,
        fontFamily: font.family,
        fontWeight: Math.min(700, font.weight),
        fontSize: Math.max(12, Math.round((inner - placeHeight) * 0.8)),
        lineHeight: 1,
        verticalAlign: 'middle',
        autoFit: 'shrink-to-fit',
        overflowPolicy: 'clip',
      });
      sub.bindings = [
        bind(subKey, 'content'),
        bind(subPart.outX, 'layer.x'),
        bind(subPart.outY, 'layer.y'),
        bind(key('CalloutOn'), 'layer.opacity'),
      ];
    }
    if (callout?.kicker) {
      const kickerPart = partOf('Kicker');
      const [cw, ch] = callout.kicker.size.map((value) => Math.round(value)) as [number, number];
      const chip = add(
        'kicker',
        slotLayer(
          composition,
          'rectangle',
          `${name} · Kicker`,
          groupId,
          'container',
          pose(plate.x, plate.y - ch, cw, ch),
        ),
      );
      chip.element = createRectangleElement({ fill: colors.kicker });
      const chipText = add(
        'kickerText',
        slotLayer(
          composition,
          'text',
          `${name} · Kicker text`,
          groupId,
          'label',
          pose(plate.x, plate.y - ch, cw, ch),
        ),
      );
      chipText.element = createTextElement({
        content: callout.kicker.text ?? '',
        color: colors.kickerText,
        fontFamily: font.family,
        fontWeight: font.weight,
        fontSize: Math.round(ch * 0.62),
        lineHeight: 1,
        letterSpacing: round2(0.12 * ch * 0.62),
        textTransform: 'uppercase',
        textAlign: 'center',
        verticalAlign: 'middle',
        autoFit: 'shrink-to-fit',
        overflowPolicy: 'clip',
      });
      for (const layer of [chip, chipText])
        layer.bindings = [
          ...(layer === chipText ? [bind(kickerKey, 'content')] : []),
          bind(kickerPart.outX, 'layer.x'),
          bind(kickerPart.outY, 'layer.y'),
          bind(key('CalloutOn'), 'layer.opacity'),
        ];
      // An empty kicker hides the chip.
      chip.visualRules = [
        createLayerVisualRule({
          name: `${name} kicker off`,
          fieldId: fieldIds[kickerKey]!,
          operator: 'empty',
          actions: [
            { type: 'visibility', visible: false },
            { type: 'visibility', visible: false, targetLayerId: chipText.id },
          ],
        }),
      ];
    }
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
        ...spec.rings.flatMap((ring) => [
          ring.r,
          ...(ring.ax && ring.aw ? [ring.ax, ring.aw] : []),
        ]),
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
  return {
    slot,
    fields,
    layers,
    fieldIds,
    layerIds,
    groupId,
    timelineGroupId,
    fn: geometryFunction,
  };
}

/**
 * Builds a slot under the first free prefix. The clash check reads the fields the build actually
 * made, so it covers every key the slot creates without a second, drift-prone name list.
 */
function buildFreeMapSlot(
  composition: Composition,
  input: Omit<MapSlotBuildInput, 'prefix' | 'placeKey'>,
  requestedPrefix: string | undefined,
): BuiltMapSlot {
  const root = mapSlotPrefixRoot(requestedPrefix);
  const existingKeys = new Set(composition.dataFields.map((field) => field.key));
  // The operator's place text: map desks follow a field named `place`, so the first slot takes it
  // unless the template already had one.
  const placeTaken = existingKeys.has('place');
  for (let n = 1; ; n++) {
    const prefix = n === 1 ? root : `${root}${n}`;
    const built = buildMapSlot(composition, {
      ...input,
      prefix,
      placeKey: placeTaken ? `${prefix}Place` : 'place',
    });
    if (!built.fields.some((field) => existingKeys.has(field.key))) return built;
  }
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
  const colors: MapSlotColors = { ...MAP_SLOT_COLORS, ...options.colors };
  const slotId = freeSlotId(existingBlock, options.slotId);
  const name = options.name?.trim() || (slotId === 'main' ? 'Map' : `Map ${slotId}`);
  const feather = Math.min(
    400,
    Math.max(0, Math.round(options.feather ?? (options.edge === 'soft' ? 32 : 0))),
  );
  const creditRect = mapSlotCreditRect(box, options.edge === 'soft' && feather > 0);
  // The pinned schema wants rects at least 1 px wide and at most 16 of them.
  const keepOut = [
    ...(options.keepOut ?? []),
    ...(credit && creditRect[2] >= 1 ? [creditRect] : []),
  ];
  if (keepOut.length > 16) throw new Error('A map slot takes at most 16 keep-out areas.');

  const built = buildFreeMapSlot(
    composition,
    {
      slotId,
      name,
      box,
      overscan,
      anchor,
      pinCount,
      labelCount,
      ringCount,
      radius,
      font,
      pictures,
      callout,
      credit,
      colors,
      readyGate: options.readyGate !== false,
      looks: options.looks,
      keepOut,
      creditRect,
      edge: options.edge,
      ringLabelOptions: options.ringLabels,
      ringLabelFormat: options.ringLabelFormat,
      feather,
    },
    options.fieldPrefix,
  );

  // ---- the block field (one per template; a later slot appends to it) ----
  let blockField = existingField;
  if (blockField && existingBlock) {
    blockField.defaultValue = {
      ...existingBlock,
      slots: [...existingBlock.slots, built.slot],
    } as unknown as FieldValue;
  } else {
    let blockKey = MAP_SLOT_BLOCK_FIELD_KEY;
    for (let n = 2; composition.dataFields.some((field) => field.key === blockKey); n++)
      blockKey = `${MAP_SLOT_BLOCK_FIELD_KEY}${n}`;
    blockField = createFieldDefinition('object', {
      key: blockKey,
      label: 'Map slots',
      description: `${MAP_SLOT_CONTRACT} declaration for the broadcast map server.`,
      defaultValue: { version: 1, slots: [built.slot] } as unknown as FieldValue,
      properties: [],
      operatorHidden: true,
    });
    composition.dataFields.push(blockField);
  }

  composition.dataFields.push(...built.fields);
  composition.layers.push(...built.layers);
  if (Object.keys(built.fn.outputs).length)
    composition.functions = [...(composition.functions ?? []), built.fn];
  composition.layout.timelineFolders.push({
    id: built.timelineGroupId,
    name,
    color: '#3aa0c8',
    layerIds: built.layers.map((layer) => layer.id),
  });
  return {
    slotId,
    name,
    groupId: built.groupId,
    timelineGroupId: built.timelineGroupId,
    blockFieldId: blockField.id,
    functionId: Object.keys(built.fn.outputs).length ? built.fn.id : '',
    layers: built.layerIds,
    fields: built.fieldIds,
  };
}

function mapSlotOrThrow(
  composition: Composition,
  slotId: string,
): { block: MapSlotBlock; slot: MapSlotDeclaration } {
  const block = readMapSlotBlock(composition);
  const slot = block?.slots.find((entry) => entry.id === slotId);
  if (!block || !slot) throw new Error(`Map slot "${slotId}" is missing.`);
  return { block, slot };
}

/** The slot's generated layers, from their semantics tag. */
function mapSlotLayersOf(composition: Composition, slotId: string): Layer[] {
  return composition.layers.filter((layer) => mapSlotIdOfLayer(layer) === slotId);
}

/** The slot's geometry Function: identified by the field names its spec shares with the slot. */
function mapSlotFunctionOf(
  composition: Composition,
  slot: MapSlotDeclaration,
): LogicFunctionDefinition | null {
  const declared = new Set(mapSlotDeclaredFields(slot).map((entry) => entry.key));
  if (declared.size === 0) return null;
  for (const fn of composition.functions ?? []) {
    const spec = mapSlotGeometrySpecOf(fn);
    if (!spec) continue;
    const keys = [
      ...spec.pins.flatMap((pin) => [pin.x, pin.y]),
      ...spec.rings.map((ring) => ring.r),
      ...(spec.leader ? [spec.leader.len] : []),
      ...(spec.calloutText ? [spec.calloutText.x, spec.calloutText.y] : []),
    ];
    if (keys.some((fieldKey) => declared.has(fieldKey))) return fn;
  }
  return null;
}

/** The internal geometry keys a declaration implies, even when its Function was deleted. */
function mapSlotGeometryKeysOf(slot: MapSlotDeclaration): string[] {
  const base = slot.layers?.base;
  if (!base?.endsWith('Url')) return [];
  const prefix = base.slice(0, -'Url'.length);
  const keys: string[] = [];
  // Ready and ring labels are operator fields the recipe adds beside the declaration.
  keys.push(`${prefix}Ready`);
  for (let n = 1; n <= (slot.pins?.pool ?? 0); n++)
    keys.push(`${prefix}Pin${n}BoxX`, `${prefix}Pin${n}BoxY`);
  for (let n = 1; n <= (slot.rings?.pool ?? 0); n++)
    keys.push(
      `${prefix}Ring${n}X`,
      `${prefix}Ring${n}Y`,
      `${prefix}Ring${n}D`,
      `${prefix}Ring${n}Label`,
      `${prefix}Ring${n}LabelX`,
      `${prefix}Ring${n}LabelY`,
      `${prefix}Ring${n}LabelBoxX`,
    );
  if (slot.callout)
    keys.push(
      `${prefix}LeaderX`,
      `${prefix}LeaderY`,
      `${prefix}LeaderW`,
      `${prefix}LeaderOn`,
      `${prefix}PlaceX`,
      `${prefix}PlaceY`,
      `${prefix}SubX`,
      `${prefix}SubY`,
      `${prefix}KickerX`,
      `${prefix}KickerY`,
    );
  return keys;
}

/**
 * Every field the slot created, read from persisted project state only: its declaration, its
 * geometry Function and its place layer. Never from the transient MaterializedMapSlot result.
 */
function mapSlotFieldOwnership(
  composition: Composition,
  slot: MapSlotDeclaration,
  layers: readonly Layer[],
  fn: LogicFunctionDefinition | null,
): { keys: Set<string>; ids: Set<string> } {
  const keys = new Set(mapSlotDeclaredFields(slot).map((entry) => entry.key));
  for (const fieldKey of mapSlotGeometryKeysOf(slot)) keys.add(fieldKey);
  const ids = new Set<string>();
  if (fn) {
    for (const fieldId of Object.values(fn.inputs)) ids.add(fieldId);
    for (const fieldId of Object.values(fn.outputs)) ids.add(fieldId);
    const spec = mapSlotGeometrySpecOf(fn);
    if (spec) {
      for (const pin of spec.pins) {
        keys.add(pin.boxX);
        keys.add(pin.boxY);
      }
      for (const ring of spec.rings) {
        keys.add(ring.x);
        keys.add(ring.y);
        keys.add(ring.d);
        if (ring.lx) keys.add(ring.lx);
        if (ring.ly) keys.add(ring.ly);
      }
      if (spec.leader) {
        for (const fieldKey of [spec.leader.x, spec.leader.y, spec.leader.w, spec.leader.on])
          keys.add(fieldKey);
      }
      if (spec.calloutText) {
        keys.add(spec.calloutText.outX);
        keys.add(spec.calloutText.outY);
      }
    }
  }
  // Operator text (place, sub-label, kicker) is bound to its field but is not part of the
  // declaration. The slot took the bare key when it was free, otherwise `<prefix>Key`; own the
  // one its layers bind, so a field the user already had stays.
  const keyById = new Map(composition.dataFields.map((field) => [field.id, field.key]));
  const bound = new Set(
    layers.flatMap((layer) => layer.bindings.map((binding) => keyById.get(binding.fieldId) ?? '')),
  );
  const base = slot.layers?.base;
  const prefix = base?.endsWith('Url') ? base.slice(0, -'Url'.length) : '';
  for (const [plain, suffix] of [
    ['place', 'Place'],
    ['sub', 'Sub'],
    ['kicker', 'Kicker'],
  ] as const) {
    const prefixed = `${prefix}${suffix}`;
    if (bound.has(prefixed)) keys.add(prefixed);
    else if (bound.has(plain)) keys.add(plain);
  }
  return { keys, ids };
}

/**
 * Removes one map slot and everything it created in a single mutation. References the way
 * `removeLayer` handles them: consumers of masks or modifiers refuse the remove unchanged,
 * surviving children lose their parent and path sources, and visual rules lose dead targets.
 * Layers that merely shared the slot's group survive, ungrouped.
 */
export function removeMapSlot(composition: Composition, slotId: string): void {
  const { block, slot } = mapSlotOrThrow(composition, slotId);
  const layers = mapSlotLayersOf(composition, slotId);
  const removed = new Set(layers.map((layer) => layer.id));
  const groups = new Set(layers.flatMap((layer) => (layer.groupId ? [layer.groupId] : [])));
  const layerSlot = new Map(
    composition.layers.map((layer): [string, string | null] => [layer.id, mapSlotIdOfLayer(layer)]),
  );
  assertMaskSourcesRemovable(composition, removed);
  assertModifierSourcesRemovable(composition, removed);

  const fn = mapSlotFunctionOf(composition, slot);
  const { keys, ids } = mapSlotFieldOwnership(composition, slot, layers, fn);
  const removedFields = new Set(
    composition.dataFields
      .filter((field) => ids.has(field.id) || keys.has(field.key))
      .map((field) => field.id),
  );
  const blockField = mapSlotBlockField(composition);

  rehomeVisualRuleGroupOwners(composition.layers, removed);
  composition.layers = composition.layers.filter((layer) => !removed.has(layer.id));
  for (const layer of composition.layers) {
    if (layer.parentId && removed.has(layer.parentId)) layer.parentId = null;
    if (layer.motionPath && removed.has(layer.motionPath.sourceLayerId)) layer.motionPath = null;
    if (layer.textPath && removed.has(layer.textPath.sourceLayerId)) layer.textPath = null;
    if (layer.groupId && groups.has(layer.groupId)) layer.groupId = null;
  }
  // A folder holding this slot's layers and no other slot's is the slot's folder: remove it
  // wholly. Folders shared with other slots keep their members and lose only this slot's.
  composition.layout.timelineFolders = composition.layout.timelineFolders.filter((folder) => {
    const slotIds = folder.layerIds.flatMap((layerId) => {
      const owner = layerSlot.get(layerId);
      return owner ? [owner] : [];
    });
    if (
      folder.layerIds.some((layerId) => removed.has(layerId)) &&
      slotIds.every((id) => id === slotId)
    )
      return false;
    const kept = folder.layerIds.filter((layerId) => !removed.has(layerId));
    if (kept.length === 0) return false;
    if (kept.length === folder.layerIds.length) return true;
    folder.layerIds = kept;
    return true;
  });
  const remainingFunctions = (composition.functions ?? []).filter((entry) => entry !== fn);
  if (remainingFunctions.length) composition.functions = remainingFunctions;
  else delete composition.functions;

  block.slots = block.slots.filter((entry) => entry !== slot);
  if (block.slots.length === 0 && blockField)
    composition.dataFields = composition.dataFields.filter((field) => field.id !== blockField.id);
  composition.dataFields = composition.dataFields.filter((field) => !removedFields.has(field.id));
  for (const connection of composition.dataConnections)
    connection.mappings = connection.mappings.filter(
      (mapping) => !removedFields.has(mapping.fieldId),
    );
  composition.runtimeCollections = composition.runtimeCollections.filter(
    (collection) => !removedFields.has(collection.fieldId),
  );
  for (const layer of composition.layers)
    layer.bindings = layer.bindings.filter((binding) => !removedFields.has(binding.fieldId));
  syncCompositionShaderParameterFields(composition);
  pruneVisualRuleReferences(composition);
}

function sameRect(a: MapRect, b: MapRect): boolean {
  return a[0] === b[0] && a[1] === b[1] && a[2] === b[2] && a[3] === b[3];
}

/** Writes a static pose into the legacy keyframes and the resolved tracks that read them. */
function setMapSlotLayerPose(layer: Layer, pose: Partial<LayerTransform>): void {
  for (const keyframe of layer.keyframes) Object.assign(keyframe.transform, pose);
  layer.animationTracks = createAnimationTracksFromLegacyLayer(layer);
}

function mapSlotLayerWithBinding(
  layers: readonly Layer[],
  keyById: ReadonlyMap<string, string>,
  fieldKey: string,
): Layer | undefined {
  return layers.find((layer) =>
    layer.bindings.some((binding) => keyById.get(binding.fieldId) === fieldKey),
  );
}

/**
 * Re-materializes a slot from its own generated layers: the box from the ground layer, the pin
 * radius from pin 1, the callout size from the plate and the label font from name 1. Ids, keys,
 * looks, overscan, focus, pools, feather, fixed callout, keep-outs and field defaults stay.
 * Throws before mutating when the ground layer, or a declared Function, is gone.
 */
export function updateMapSlot(composition: Composition, slotId: string): void {
  const { slot } = mapSlotOrThrow(composition, slotId);
  const layers = mapSlotLayersOf(composition, slotId);
  const ground = layers.find((layer) => layer.semantics.role === 'background');
  if (!ground) throw new Error(`Map slot "${slotId}" has no ground layer.`);
  const fn = mapSlotFunctionOf(composition, slot);
  if ((slot.pins || slot.rings || slot.callout) && !fn)
    throw new Error(`Map slot "${slotId}" has no geometry Function.`);

  const groundPose = getLayerTransformAtFrame(ground, 0);
  const box: MapRect = [
    Math.round(groundPose.x),
    Math.round(groundPose.y),
    Math.round(groundPose.width),
    Math.round(groundPose.height),
  ];
  if (!(box[2] >= 16 && box[3] >= 16))
    throw new Error('A map slot box must be at least 16 × 16 px.');
  const [bx, by, bw, bh] = box;
  const overscan = slot.overscan ?? 1;
  const keyById = new Map(composition.dataFields.map((field) => [field.id, field.key]));
  const nth = (pattern: string, n: number) => pattern.replace('{n}', String(n));

  // The plate is the layer bound to the callout's x; the kicker chip has the same role.
  const plate = slot.callout
    ? mapSlotLayerWithBinding(layers, keyById, slot.callout.fields.x)
    : undefined;
  const platePose = plate ? getLayerTransformAtFrame(plate, 0) : null;
  // Pin layers bind the derived box keys and their own on/off key, never the fill centre fields.
  const pinLayer = (n: number) =>
    slot.pins ? mapSlotLayerWithBinding(layers, keyById, nth(slot.pins.fields.on, n)) : undefined;
  const pin1 = pinLayer(1);
  const pin1Pose = pin1 ? getLayerTransformAtFrame(pin1, 0) : null;
  const radius = pin1Pose ? Math.min(64, Math.max(1, pin1Pose.width / 2)) : undefined;
  const name1 = slot.labels
    ? mapSlotLayerWithBinding(layers, keyById, nth(slot.labels.fields.text, 1))
    : undefined;
  const name1Element = name1 && name1.element.type === 'text' ? name1.element : null;
  const ringLabel1 =
    slot.rings?.label && slot.rings.fields.text
      ? mapSlotLayerWithBinding(layers, keyById, nth(slot.rings.fields.text, 1))
      : undefined;
  const ringLabel1Element =
    ringLabel1 && ringLabel1.element.type === 'text' ? ringLabel1.element : null;
  const ringLabel1Pose = ringLabel1 ? getLayerTransformAtFrame(ringLabel1, 0) : null;
  const pictureLayers = [
    slot.layers?.base,
    slot.layers?.wide,
    slot.layers?.regions,
    slot.layers?.routes,
  ].flatMap((fieldKey) => {
    if (!fieldKey) return [];
    const layer = mapSlotLayerWithBinding(layers, keyById, fieldKey);
    return layer ? [layer] : [];
  });
  const creditLayer = slot.fields?.attribution
    ? mapSlotLayerWithBinding(layers, keyById, slot.fields.attribution)
    : undefined;
  // A mask-only layer in the slot is the soft edge: the credit then sits inside its opaque core.
  const softEdge = layers.some((layer) => layer.isMaskOnly);
  const creditRect = mapSlotCreditRect(box, softEdge);
  const credit = Boolean(slot.fields?.attribution);

  // ---- commit ----
  const oldCreditRect = mapSlotCreditRect(slot.box, softEdge);
  slot.box = box;
  if (slot.pins && radius !== undefined) slot.pins.radius = radius;
  if (slot.callout && platePose)
    slot.callout.size = [Math.round(platePose.width), Math.round(platePose.height)];
  const textFont = (element: {
    fontSize: number;
    lineHeight: number;
    letterSpacing: number;
    textTransform?: string;
  }) => ({
    size: element.fontSize,
    lineHeight: element.lineHeight,
    // Letter spacing is stored in px; four decimals keep an unchanged slot byte-identical.
    trackingEm:
      element.fontSize > 0 ? Math.round((element.letterSpacing / element.fontSize) * 1e4) / 1e4 : 0,
    casing: (element.textTransform === 'uppercase' ? 'upper' : 'none') as 'upper' | 'none',
  });
  if (slot.labels && name1Element)
    slot.labels.font = { ...slot.labels.font, ...textFont(name1Element) };
  if (slot.rings?.label && ringLabel1Element)
    slot.rings.label.font = { ...slot.rings.label.font, ...textFont(ringLabel1Element) };
  const keepOut = slot.keepOut;
  if (keepOut) {
    const index = keepOut.findIndex((rect) => sameRect(rect, oldCreditRect));
    if (index >= 0) {
      if (credit && creditRect[2] >= 1) keepOut[index] = creditRect;
      else keepOut.splice(index, 1);
    } else if (credit && creditRect[2] >= 1) keepOut.push(creditRect);
    if (keepOut.length === 0) delete slot.keepOut;
  } else if (credit && creditRect[2] >= 1) slot.keepOut = [creditRect];

  if (fn) {
    const spec = mapSlotGeometrySpecOf(fn);
    if (spec) {
      if (slot.pins && radius !== undefined) spec.radius = radius;
      if (spec.ringLabel && ringLabel1Pose)
        spec.ringLabel = [Math.round(ringLabel1Pose.width), Math.round(ringLabel1Pose.height), by];
      const state =
        fn.initialState && typeof fn.initialState === 'object' && !Array.isArray(fn.initialState)
          ? (fn.initialState as Record<string, LogicJsonValue>)
          : {};
      fn.initialState = {
        ...state,
        mapSlotGeometry: spec as unknown as LogicJsonValue,
      };
      fn.source = mapSlotFunctionSource(spec);
    }
  }

  setMapSlotLayerPose(ground, { x: bx, y: by, width: bw, height: bh });
  const pictureWidth = Math.round(bw * overscan);
  const pictureHeight = Math.round(bh * overscan);
  for (const layer of pictureLayers)
    setMapSlotLayerPose(layer, {
      x: bx + bw / 2 - pictureWidth / 2,
      y: by + bh / 2 - pictureHeight / 2,
      width: pictureWidth,
      height: pictureHeight,
    });
  if (creditLayer)
    setMapSlotLayerPose(creditLayer, {
      x: creditRect[0],
      y: creditRect[1],
      width: creditRect[2],
      height: creditRect[3],
    });
  if (slot.pins && radius !== undefined)
    for (let n = 1; n <= slot.pins.pool; n++) {
      const layer = pinLayer(n);
      if (layer) setMapSlotLayerPose(layer, { width: 2 * radius, height: 2 * radius });
    }
  if (plate && slot.callout)
    setMapSlotLayerPose(plate, {
      width: slot.callout.size[0],
      height: slot.callout.size[1],
    });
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
    for (const [role, pattern] of Object.entries(slot.rings.fields))
      pool(pattern, slot.rings.pool, role === 'text' ? 'string' : 'number');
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

/** The slot's readiness field (`mapReady` for the first slot), when the template has one. */
export function mapSlotReadyKey(composition: Composition, slot: MapSlotDeclaration): string | null {
  const key = slot.layers?.base?.replace(/Url$/, 'Ready');
  return key && composition.dataFields.some((field) => field.key === key) ? key : null;
}
