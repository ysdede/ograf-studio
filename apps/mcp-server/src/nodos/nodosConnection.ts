import {
  BaseType,
  EditorConnection,
  nos,
  type RequestResult,
  type TypeSchema,
} from '@nodos/editor-sdk';

export type NodosResult = RequestResult;

export type NodosShowAs = 'PROPERTY' | 'OUTPUT_PIN' | 'INPUT_PIN';
export type NodosCanShowAs =
  | 'PROPERTY_ONLY'
  | 'OUTPUT_PIN_ONLY'
  | 'OUTPUT_PIN_OR_PROPERTY'
  | 'INPUT_PIN_ONLY'
  | 'INPUT_PIN_OR_PROPERTY'
  | 'INPUT_OUTPUT'
  | 'INPUT_OUTPUT_PROPERTY';

export interface NodosPresetPin {
  name: string;
  /** Any Nodos type: a scalar, string, nos.Dict, an engine struct, table or enum, or an array [T] of one. */
  type_name: string;
  display_name?: string;
  description?: string;
  show_as?: NodosShowAs;
  can_show_as?: NodosCanShowAs;
  /** The value as JSON data, written as the pin's type. */
  data?: unknown;
}

/** A NodePresetDefinition as the editor sends it: the preset's name, its node menu entry, and its class's node. */
export interface NodosPresetDefinition {
  name: string;
  menu_info: { display_name: string; category: string };
  node: { class_name: string; display_name?: string; pins: NodosPresetPin[] };
}

/** A field's type as the editor gets it, with kinds by name. */
export interface NodosTypeDescription {
  base: string;
  element: string;
  object?: string;
  enum?: string;
  fixedLength: number;
}

/** The engine's structs, tables and enums, as the editor gets them to offer as field types. */
export interface NodosTypeList {
  objects: {
    name: string;
    isStruct: boolean;
    attributes: Record<string, string>;
    fields: { name: string; type: NodosTypeDescription; deprecated: boolean; dynamic: boolean }[];
  }[];
  enums: { name: string; isUnion: boolean; values: string[] }[];
}

/** The preset as the Editor API's object, with each pin's value written as its type. Throws when a value does not fit. */
export function nodosPresetObject(
  preset: NodosPresetDefinition,
  types: TypeSchema,
): nos.fb.NodePresetDefinitionT {
  const pins = preset.node.pins.map((pin) => {
    const object = new nos.fb.PinT();
    object.name = pin.name;
    object.typeName = pin.type_name;
    if (pin.display_name) object.displayName = pin.display_name;
    if (pin.description) object.description = pin.description;
    if (pin.show_as) object.showAs = nos.fb.ShowAs[pin.show_as];
    if (pin.can_show_as) object.canShowAs = nos.fb.CanShowAs[pin.can_show_as];
    if (pin.data !== undefined)
      object.data = [...types.write(pin.type_name, pin.data as Parameters<TypeSchema['write']>[1])];
    return object;
  });
  const node = new nos.fb.NodeT();
  node.className = preset.node.class_name;
  if (preset.node.display_name) node.displayName = preset.node.display_name;
  node.pins = pins;
  return new nos.fb.NodePresetDefinitionT(
    preset.name,
    new nos.fb.NodeMenuInfoT(preset.menu_info.display_name, preset.menu_info.category),
    node,
  );
}

function typeList(types: TypeSchema): NodosTypeList {
  const describe = (type: {
    base: BaseType;
    element: BaseType;
    object?: string;
    enum?: string;
    fixedLength: number;
  }) => ({
    ...type,
    base: BaseType[type.base],
    element: BaseType[type.element],
  });
  return {
    objects: [...types.objects.values()].map((object) => ({
      name: object.name,
      isStruct: object.isStruct,
      attributes: object.attributes,
      fields: object.fields.map((field) => ({
        name: field.name,
        type: describe(field.type),
        deprecated: field.deprecated,
        dynamic: field.dynamicTypeField !== undefined,
      })),
    })),
    enums: [...types.enums.values()].map((enumeration) => ({
      name: enumeration.name,
      isUnion: enumeration.isUnion,
      values: enumeration.values.map((value) => value.name),
    })),
  };
}

/** Keeps one connection to the Nodos engine last used, and opens a new one when the address changes or it ends. */
export class NodosConnection {
  #connection: EditorConnection | null = null;
  /** Called with the engine's types each time the engine sends them: on connecting, and when its modules change them. */
  onTypes: ((address: string, types: NodosTypeList) => void) | null = null;

  /** The connection to Nodos at this address once it is made, or why it could not be. */
  async #connect(address: string): Promise<EditorConnection | NodosResult> {
    if (this.#connection?.closed || this.#connection?.address !== address) {
      this.#connection?.close();
      this.#connection = new EditorConnection(address, 'OGraf Studio');
      this.#connection.onTypes((types) => this.onTypes?.(address, typeList(types)));
    }
    const connection = this.#connection;
    try {
      await connection.connected;
      return connection;
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  async setPresets(address: string, presets: NodosPresetDefinition[]): Promise<NodosResult> {
    const connection = await this.#connect(address);
    if (!(connection instanceof EditorConnection)) return connection;
    try {
      return await connection.setNodePresets(
        presets.map((preset) => nodosPresetObject(preset, connection.types)),
      );
    } catch (error) {
      return { ok: false, message: error instanceof Error ? error.message : String(error) };
    }
  }

  /** The structs, tables and enums of the Nodos engine at this address. */
  async types(address: string): Promise<({ ok: true } & NodosTypeList) | NodosResult> {
    const connection = await this.#connect(address);
    if (!(connection instanceof EditorConnection)) return connection;
    return { ok: true, ...typeList(connection.types) };
  }

  close(): void {
    this.#connection?.close();
    this.#connection = null;
  }
}
