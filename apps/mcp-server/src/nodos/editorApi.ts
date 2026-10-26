import * as flatbuffers from 'flatbuffers';

/**
 * The few Nodos Editor API messages Studio sends and reads, encoded as Nodos expects them. The Editor API is FlatBuffers
 * over one gRPC stream; field slots and union tags below are those of the Nodos schemas (nodos-dev/nodos,
 * Source/Framework/nosFlatBuffers/FBS), where a field's slot is its position in its table and a union takes two.
 */

export type NodosShowAs = 'PROPERTY' | 'OUTPUT_PIN' | 'INPUT_PIN';
export type NodosCanShowAs =
  | 'PROPERTY_ONLY'
  | 'OUTPUT_PIN_ONLY'
  | 'OUTPUT_PIN_OR_PROPERTY'
  | 'INPUT_PIN_ONLY'
  | 'INPUT_PIN_OR_PROPERTY'
  | 'INPUT_OUTPUT'
  | 'INPUT_OUTPUT_PROPERTY';
export type NodosPinType = 'string' | 'double' | 'int' | 'uint' | 'bool';

export interface NodosPresetPin {
  name: string;
  type_name: NodosPinType;
  display_name?: string;
  description?: string;
  show_as?: NodosShowAs;
  can_show_as?: NodosCanShowAs;
  data?: string | number | boolean;
}

/** A NodePresetDefinition: the preset's name, its node menu entry, and the node its class is made from. */
export interface NodosPresetDefinition {
  name: string;
  menu_info: { display_name: string; category: string };
  node: { class_name: string; display_name?: string; pins: NodosPresetPin[] };
}

const SHOW_AS: Record<NodosShowAs, number> = { PROPERTY: 1, OUTPUT_PIN: 2, INPUT_PIN: 4 };
const CAN_SHOW_AS: Record<NodosCanShowAs, number> = {
  PROPERTY_ONLY: 1,
  OUTPUT_PIN_ONLY: 2,
  OUTPUT_PIN_OR_PROPERTY: 3,
  INPUT_PIN_ONLY: 4,
  INPUT_PIN_OR_PROPERTY: 5,
  INPUT_OUTPUT: 6,
  INPUT_OUTPUT_PROPERTY: 7,
};

const FROM_EDITOR_CONNECTION_REQUEST = 3;
const FROM_EDITOR_SET_NODE_PRESETS_REQUEST = 67;
export const FROM_ENGINE_CLIENT_CONNECTED = 1;
export const FROM_ENGINE_RESPONSE = 44;

export type NodosRequestStatus = 'STARTED' | 'FAILED' | 'WARNING' | 'SUCCESS';
const REQUEST_STATUS: NodosRequestStatus[] = ['STARTED', 'FAILED', 'WARNING', 'SUCCESS'];

/** A pin value as Nodos stores it: a string as UTF-8 followed by a zero byte, numbers and booleans as C values. */
export function pinValueBytes(
  typeName: NodosPinType,
  value: string | number | boolean,
): Uint8Array {
  if (typeName === 'string') {
    const text = new TextEncoder().encode(String(value));
    const bytes = new Uint8Array(text.length + 1);
    bytes.set(text);
    return bytes;
  }
  const view = new DataView(
    new ArrayBuffer(typeName === 'double' ? 8 : typeName === 'bool' ? 1 : 4),
  );
  if (typeName === 'double') view.setFloat64(0, Number(value), true);
  else if (typeName === 'int') view.setInt32(0, Number(value), true);
  else if (typeName === 'uint') view.setUint32(0, Number(value), true);
  else view.setUint8(0, value ? 1 : 0);
  return new Uint8Array(view.buffer);
}

function uuidBytes(id: string): number[] {
  const hex = id.replace(/-/g, '');
  return Array.from({ length: 16 }, (_, i) => parseInt(hex.slice(i * 2, i * 2 + 2), 16));
}

/** nos.fb.UUID is a 16-byte struct, written in place; FlatBuffers writes structs back to front. */
function addUuidField(builder: flatbuffers.Builder, slot: number, id: string): void {
  builder.prep(1, 16);
  for (const byte of uuidBytes(id).reverse()) builder.writeInt8(byte);
  builder.addFieldStruct(slot, builder.offset(), 0);
}

function offsetVector(
  builder: flatbuffers.Builder,
  offsets: flatbuffers.Offset[],
): flatbuffers.Offset {
  builder.startVector(4, offsets.length, 4);
  for (const offset of [...offsets].reverse()) builder.addOffset(offset);
  return builder.endVector();
}

function createPin(builder: flatbuffers.Builder, pin: NodosPresetPin): flatbuffers.Offset {
  const name = builder.createString(pin.name);
  const typeName = builder.createString(pin.type_name);
  const displayName = pin.display_name ? builder.createString(pin.display_name) : 0;
  const description = pin.description ? builder.createString(pin.description) : 0;
  const data =
    pin.data === undefined ? 0 : builder.createByteVector(pinValueBytes(pin.type_name, pin.data));
  // nos.fb.Pin: name 1, type_name 2, show_as 3, can_show_as 4, data 7, description 23, display_name 24.
  builder.startObject(25);
  builder.addFieldOffset(1, name, 0);
  builder.addFieldOffset(2, typeName, 0);
  if (pin.show_as) builder.addFieldInt32(3, SHOW_AS[pin.show_as], 0);
  if (pin.can_show_as) builder.addFieldInt32(4, CAN_SHOW_AS[pin.can_show_as], 0);
  if (data) builder.addFieldOffset(7, data, 0);
  if (description) builder.addFieldOffset(23, description, 0);
  if (displayName) builder.addFieldOffset(24, displayName, 0);
  return builder.endObject();
}

function createPreset(
  builder: flatbuffers.Builder,
  preset: NodosPresetDefinition,
): flatbuffers.Offset {
  const pins = offsetVector(
    builder,
    preset.node.pins.map((pin) => createPin(builder, pin)),
  );
  const className = builder.createString(preset.node.class_name);
  const nodeDisplayName = preset.node.display_name
    ? builder.createString(preset.node.display_name)
    : 0;
  // nos.fb.Node: class_name 2, pins 4, display_name 16.
  builder.startObject(17);
  builder.addFieldOffset(2, className, 0);
  builder.addFieldOffset(4, pins, 0);
  if (nodeDisplayName) builder.addFieldOffset(16, nodeDisplayName, 0);
  const node = builder.endObject();

  const menuName = builder.createString(preset.menu_info.display_name);
  const menuCategory = builder.createString(preset.menu_info.category);
  // nos.fb.NodeMenuInfo: display_name 0, category 1.
  builder.startObject(2);
  builder.addFieldOffset(0, menuName, 0);
  builder.addFieldOffset(1, menuCategory, 0);
  const menuInfo = builder.endObject();

  const name = builder.createString(preset.name);
  // nos.fb.NodePresetDefinition: name 0, menu_info 1, node 2.
  builder.startObject(3);
  builder.addFieldOffset(0, name, 0);
  builder.addFieldOffset(1, menuInfo, 0);
  builder.addFieldOffset(2, node, 0);
  return builder.endObject();
}

function finishFromEditor(
  builder: flatbuffers.Builder,
  eventType: number,
  event: flatbuffers.Offset,
  requestId: string,
): Uint8Array {
  // nos.editor.FromEditor: event type 0, event 1, request_id 2.
  builder.startObject(3);
  builder.addFieldInt8(0, eventType, 0);
  builder.addFieldOffset(1, event, 0);
  addUuidField(builder, 2, requestId);
  builder.finish(builder.endObject());
  return builder.asUint8Array();
}

export function encodeConnectionRequest(clientName: string, requestId: string): Uint8Array {
  const builder = new flatbuffers.Builder(256);
  const name = builder.createString(clientName);
  // nos.editor.ConnectionRequest: client_name 0.
  builder.startObject(2);
  builder.addFieldOffset(0, name, 0);
  return finishFromEditor(builder, FROM_EDITOR_CONNECTION_REQUEST, builder.endObject(), requestId);
}

export function encodeSetNodePresetsRequest(
  presets: NodosPresetDefinition[],
  requestId: string,
): Uint8Array {
  const builder = new flatbuffers.Builder(4096);
  const offsets = offsetVector(
    builder,
    presets.map((preset) => createPreset(builder, preset)),
  );
  // nos.editor.SetNodePresetsRequest: presets 0.
  builder.startObject(1);
  builder.addFieldOffset(0, offsets, 0);
  return finishFromEditor(
    builder,
    FROM_EDITOR_SET_NODE_PRESETS_REQUEST,
    builder.endObject(),
    requestId,
  );
}

function formatUuid(bytes: Uint8Array): string {
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

/** The byte position of a table field, or 0 when the field is absent. */
function fieldPosition(bb: flatbuffers.ByteBuffer, table: number, slot: number): number {
  const offset = bb.__offset(table, 4 + slot * 2);
  return offset ? table + offset : 0;
}

function readUuid(bb: flatbuffers.ByteBuffer, table: number, slot: number): string | null {
  const position = fieldPosition(bb, table, slot);
  if (!position) return null;
  const id = formatUuid(bb.bytes().subarray(position, position + 16));
  return id === '00000000-0000-0000-0000-000000000000' ? null : id;
}

export interface NodosEngineMessage {
  eventType: number;
  /** The request that caused this message, when one did. */
  instigatorId: string | null;
  response?: { status: NodosRequestStatus; message: string };
}

export function decodeFromEngine(bytes: Uint8Array): NodosEngineMessage {
  const bb = new flatbuffers.ByteBuffer(bytes);
  const root = bb.readInt32(bb.position()) + bb.position();
  // nos.editor.FromEngine: event type 0, event 1, instigator_id 2.
  const typePosition = fieldPosition(bb, root, 0);
  const eventType = typePosition ? bb.readUint8(typePosition) : 0;
  const message: NodosEngineMessage = { eventType, instigatorId: readUuid(bb, root, 2) };
  const eventPosition = fieldPosition(bb, root, 1);
  if (eventType === FROM_ENGINE_RESPONSE && eventPosition) {
    const response = bb.__indirect(eventPosition);
    // nos.editor.Response: message 1, status 2. MessageReceived: message 0. nos.Message: text 1.
    const statusPosition = fieldPosition(bb, response, 2);
    let text = '';
    const receivedPosition = fieldPosition(bb, response, 1);
    if (receivedPosition) {
      const received = bb.__indirect(receivedPosition);
      const logPosition = fieldPosition(bb, received, 0);
      if (logPosition) {
        const log = bb.__indirect(logPosition);
        const textPosition = fieldPosition(bb, log, 1);
        if (textPosition) text = bb.__string(textPosition) as string;
      }
    }
    message.response = {
      status: REQUEST_STATUS[statusPosition ? bb.readInt8(statusPosition) : 0] ?? 'STARTED',
      message: text,
    };
  }
  return message;
}
