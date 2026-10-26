import { create } from 'zustand';
import {
  createFieldDefinition,
  type FieldDefinition,
  type FieldType,
  type FieldValue,
} from '@ograf-editor/scene-model';
import { requestNodosTypes } from './agentBridge';

/** A field's type in a Nodos struct or table, with kinds named as in FlatBuffers' reflection.BaseType. */
export interface NodosFieldType {
  base: string;
  element: string;
  object?: string;
  enum?: string;
  fixedLength: number;
}

export interface NodosObjectType {
  name: string;
  isStruct: boolean;
  attributes: Record<string, string>;
  fields: { name: string; type: NodosFieldType; deprecated: boolean; dynamic: boolean }[];
}

export interface NodosEnumType {
  name: string;
  isUnion: boolean;
  values: string[];
}

/** The structs, tables and enums of a Nodos engine, as Studio's server reads them from it. */
export interface NodosTypeList {
  objects: NodosObjectType[];
  enums: NodosEnumType[];
}

export type NodosTypesResult = ({ ok: true } & NodosTypeList) | { ok: false; message: string };

/** The engine types a data field can take, by name, and why there are none when Nodos could not be reached. */
export const useNodosTypes = create<{
  objects: Map<string, NodosObjectType>;
  enums: Map<string, NodosEnumType>;
  /** Sorted, the types a field can take. */
  choices: string[];
  message: string;
}>(() => ({ objects: new Map(), enums: new Map(), choices: [], message: '' }));

const INTEGERS = new Set(['Byte', 'UByte', 'Short', 'UShort', 'Int', 'UInt', 'Long', 'ULong']);

/** Whether an OGraf field can hold the type's values: no unions, dynamic fields or resources such as textures. */
function isFieldShaped(
  type: NodosFieldType,
  objects: Map<string, NodosObjectType>,
  seen = new Set<string>(),
): boolean {
  const kind = type.base === 'Vector' || type.base === 'Array' ? type.element : type.base;
  if (kind === 'Union' || kind === 'UType' || kind === 'Vector' || kind === 'Vector64')
    return false;
  if (kind !== 'Obj') return true;
  const object = type.object ? objects.get(type.object) : undefined;
  return !!object && isObjectFieldShaped(object, objects, seen);
}
function isObjectFieldShaped(
  object: NodosObjectType,
  objects: Map<string, NodosObjectType>,
  seen = new Set<string>(),
): boolean {
  if (seen.has(object.name)) return false;
  seen.add(object.name);
  const fields = object.fields.filter((field) => !field.deprecated);
  const shaped =
    !('resource' in object.attributes) &&
    fields.length > 0 &&
    fields.every((field) => !field.dynamic && isFieldShaped(field.type, objects, seen));
  seen.delete(object.name);
  return shaped;
}

/** Fetches the types of the Nodos engine at `address` for data fields to choose from. */
export async function loadNodosTypes(address: string): Promise<void> {
  const result = await requestNodosTypes(address);
  if (result.ok) setNodosTypes(result);
  else
    useNodosTypes.setState({
      objects: new Map(),
      enums: new Map(),
      choices: [],
      message: result.message,
    });
}

/** Takes the engine's types, as Studio's server sends them whenever the engine does. */
export function setNodosTypes(types: NodosTypeList): void {
  const objects = new Map(types.objects.map((object) => [object.name, object]));
  const enums = new Map(
    types.enums.filter((entry) => !entry.isUnion).map((entry) => [entry.name, entry]),
  );
  // nos.Dict is what a plain object becomes anyway.
  const choices = [
    ...[...objects.values()]
      .filter((object) => object.name !== 'nos.Dict' && isObjectFieldShaped(object, objects))
      .map((object) => object.name),
    ...enums.keys(),
  ].sort();
  useNodosTypes.setState({ objects, enums, choices, message: '' });
}

/** The OGraf field a Nodos type's values fit, for one field of a struct or table. */
function fieldForType(key: string, type: NodosFieldType): FieldDefinition {
  const { objects, enums } = useNodosTypes.getState();
  const fixed =
    type.base === 'Array' ? { minItems: type.fixedLength, maxItems: type.fixedLength } : null;
  if (type.base === 'Vector' || type.base === 'Array') {
    const items = fieldForType('item', {
      ...type,
      base: type.element,
      element: 'None',
      fixedLength: 0,
    });
    return createFieldDefinition('array', {
      key,
      label: key,
      items,
      defaultValue: fixed ? Array.from({ length: type.fixedLength }, () => items.defaultValue) : [],
      ...(fixed ? { constraints: fixed } : {}),
    });
  }
  if (type.enum && enums.has(type.enum)) return selectField(key, enums.get(type.enum)!);
  if (type.base === 'Obj' && type.object && objects.has(type.object))
    return objectField(key, objects.get(type.object)!);
  const fieldType: FieldType =
    type.base === 'Bool'
      ? 'boolean'
      : INTEGERS.has(type.base)
        ? 'integer'
        : type.base === 'Float' || type.base === 'Double'
          ? 'number'
          : 'text';
  return createFieldDefinition(fieldType, { key, label: key });
}

function selectField(key: string, enumeration: NodosEnumType): FieldDefinition {
  const options = enumeration.values.map((value) => ({ value, label: value }));
  return createFieldDefinition('select', {
    key,
    label: key,
    options,
    defaultValue: options[0]?.value ?? '',
  });
}

function objectField(key: string, object: NodosObjectType): FieldDefinition {
  const properties = object.fields
    .filter((field) => !field.deprecated)
    .map((field) => fieldForType(field.name, field.type));
  const defaultValue: Record<string, FieldValue> = Object.fromEntries(
    properties.map((property) => [property.key, property.defaultValue]),
  );
  return createFieldDefinition('object', { key, label: key, properties, defaultValue });
}

/**
 * The structure a field takes from a Nodos type: a struct or table becomes an object of its fields, an enum a select
 * of its values. Fields keep their key and label; the rest follows the type.
 */
export function fieldStructureForNodosType(
  typeName: string,
  key: string,
): Pick<
  FieldDefinition,
  | 'type'
  | 'options'
  | 'constraints'
  | 'fileExtensions'
  | 'defaultValue'
  | 'properties'
  | 'items'
  | 'nodosType'
> {
  const { objects, enums } = useNodosTypes.getState();
  const field = enums.has(typeName)
    ? selectField(key, enums.get(typeName)!)
    : objectField(key, objects.get(typeName)!);
  return {
    type: field.type,
    options: field.options,
    constraints: field.constraints,
    fileExtensions: [],
    defaultValue: field.defaultValue,
    properties: field.properties,
    items: field.items,
    nodosType: typeName,
  };
}
