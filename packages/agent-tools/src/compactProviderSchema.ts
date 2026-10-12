const SINGLE_SCHEMA_KEYS = new Set([
  'additionalProperties',
  'additionalItems',
  'unevaluatedProperties',
  'unevaluatedItems',
  'contains',
  'propertyNames',
  'not',
  'if',
  'then',
  'else',
  'contentSchema',
]);
const SCHEMA_MAP_KEYS = new Set([
  'properties',
  'patternProperties',
  'definitions',
  '$defs',
  'dependentSchemas',
]);
const SCHEMA_ARRAY_KEYS = new Set(['allOf', 'anyOf', 'oneOf', 'prefixItems']);

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Lossless provider-only compaction of generated draft-7 schemas. Canonical Zod validation is
 * untouched. Short reference labels have no public meaning, and string const/enum values already
 * imply their type. Object property names are always strings. Walk schema keywords only:
 * defaults, examples, const and enum are user DATA.
 */
export function compactProviderSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const copy = structuredClone(schema);
  const definitions = isRecord(copy.definitions) ? copy.definitions : undefined;
  const names = new Map(
    Object.keys(definitions ?? {}).map((name, index) => [name, `s${index.toString(36)}`]),
  );

  const visit = (value: unknown, references: Map<string, string>, root = false): unknown => {
    if (!isRecord(value)) return value;
    // A nested resource owns its fragment references; they do not address the outer definitions.
    const localReferences =
      !root && typeof value.$id === 'string' ? new Map<string, string>() : references;
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && typeof child === 'string') {
        const match = /^#\/definitions\/([^/]+)(.*)$/.exec(child);
        if (match) {
          const name = match[1]!.replace(/~1/g, '/').replace(/~0/g, '~');
          const renamed = localReferences.get(name);
          if (renamed !== undefined) value[key] = `#/definitions/${renamed}${match[2]}`;
        }
      } else if (SCHEMA_MAP_KEYS.has(key) && isRecord(child)) {
        value[key] = Object.fromEntries(
          Object.entries(child).map(([name, entry]) => [
            root && key === 'definitions' ? names.get(name)! : name,
            visit(entry, localReferences),
          ]),
        );
      } else if (SCHEMA_ARRAY_KEYS.has(key) && Array.isArray(child)) {
        value[key] = child.map((entry) => visit(entry, localReferences));
      } else if (key === 'items') {
        value[key] = Array.isArray(child)
          ? child.map((entry) => visit(entry, localReferences))
          : visit(child, localReferences);
      } else if (key === 'propertyNames' && isRecord(child)) {
        // propertyNames evaluates the object KEY itself, which is necessarily a string in JSON.
        if (child.type === 'string') delete child.type;
        const propertySchema = visit(child, localReferences) as Record<string, unknown>;
        if (Object.keys(propertySchema).length === 0) delete value[key];
        else value[key] = propertySchema;
      } else if (SINGLE_SCHEMA_KEYS.has(key)) {
        value[key] = visit(child, localReferences);
      } else if (key === 'dependencies' && isRecord(child)) {
        value[key] = Object.fromEntries(
          Object.entries(child).map(([name, entry]) => [
            name,
            Array.isArray(entry) ? entry : visit(entry, localReferences),
          ]),
        );
      }
    }
    if (
      value.type === 'string' &&
      (typeof value.const === 'string' ||
        (Array.isArray(value.enum) &&
          value.enum.length > 0 &&
          value.enum.every((entry) => typeof entry === 'string')))
    )
      delete value.type;
    return value;
  };
  return visit(copy, names, true) as Record<string, unknown>;
}
