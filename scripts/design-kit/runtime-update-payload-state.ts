import { isDeepStrictEqual } from 'node:util';

export interface RuntimeUpdateDataCase<
  T extends Record<string, unknown> = Record<string, unknown>,
> {
  name: string;
  expectedSchema?: string;
  payload: T;
}

/**
 * Mirrors GraphicElement.#applyData for one update: supplied root keys replace
 * the previous root value, while every omitted root is retained. This is not a
 * recursive merge or a GDD/schema validator.
 */
export function mergeRuntimeUpdateRoots<T extends Record<string, unknown>>(
  previous: T,
  rawUpdate: Record<string, unknown>,
): Record<string, unknown> {
  return { ...previous, ...rawUpdate };
}

/** Selects the first valid case whose merged root-update state differs semantically. */
export function findDistinctValidUpdateCase<T extends Record<string, unknown>>(
  dataCases: readonly RuntimeUpdateDataCase<T>[] | undefined,
  initialPayload: Record<string, unknown>,
): RuntimeUpdateDataCase<T> | undefined {
  return dataCases?.find(
    (item) =>
      item.expectedSchema === 'valid' &&
      !isDeepStrictEqual(mergeRuntimeUpdateRoots(initialPayload, item.payload), initialPayload),
  );
}

/** Public GDD defaults from the exported manifest, including rewritten asset paths.
 * Never send authoring asset IDs to Graphic.load. No child defaults are synthesized.
 */
export function exportedManifestDefaults(
  schema: unknown,
  expectedDataFieldCount?: number,
): Record<string, unknown> {
  // OGraf permits omitting schema for a native composition without operator fields.
  // A known empty field list is required: do not hide missing schemas for dataful graphics.
  if (schema === undefined && expectedDataFieldCount === 0) return {};
  if (!schema || typeof schema !== 'object')
    throw new Error('Exported manifest data schema missing.');
  const properties = (schema as Record<string, unknown>).properties;
  if (!properties || typeof properties !== 'object' || Array.isArray(properties))
    throw new Error('Exported manifest data schema properties missing.');
  return Object.fromEntries(
    Object.entries(properties).flatMap(([key, value]) => {
      if (!value || typeof value !== 'object' || !Object.hasOwn(value, 'default')) return [];
      return [[key, structuredClone((value as Record<string, unknown>).default)]];
    }),
  );
}
