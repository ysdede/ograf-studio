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

const RESOURCE_KEYS = new Set([
  '$id',
  '$anchor',
  '$dynamicAnchor',
  '$dynamicRef',
  '$recursiveAnchor',
  '$recursiveRef',
]);
const pointerPart = (value: string) => value.replaceAll('~', '~0').replaceAll('/', '~1');

/** Enumerate schema positions only. Annotation/const/enum/default payloads are never schemas. */
function schemaChildren(value: Record<string, unknown>): Array<{
  holder: Record<string, unknown> | unknown[];
  key: string | number;
  schema: Record<string, unknown>;
  path: string;
}> {
  const children: ReturnType<typeof schemaChildren> = [];
  const append = (
    holder: Record<string, unknown> | unknown[],
    key: string | number,
    child: unknown,
    path: string,
  ) => {
    if (isRecord(child)) children.push({ holder, key, schema: child, path });
  };
  for (const [key, child] of Object.entries(value)) {
    if (SCHEMA_MAP_KEYS.has(key) && isRecord(child)) {
      for (const [name, entry] of Object.entries(child))
        append(child, name, entry, `/${key}/${pointerPart(name)}`);
    } else if ((SCHEMA_ARRAY_KEYS.has(key) || key === 'items') && Array.isArray(child)) {
      child.forEach((entry, index) => append(child, index, entry, `/${key}/${index}`));
    } else if (SINGLE_SCHEMA_KEYS.has(key) || key === 'items') {
      append(value, key, child, `/${key}`);
    } else if (key === 'dependencies' && isRecord(child)) {
      for (const [name, entry] of Object.entries(child))
        if (!Array.isArray(entry)) append(child, name, entry, `/${key}/${pointerPart(name)}`);
    }
  }
  return children;
}

/**
 * Move repeated, byte-identical schemas to the SAME root resource. References retain their base
 * URI; nested ID/anchor/dynamic scopes are deliberately opaque. Never replace a node addressed by
 * an existing pointer (or its ancestors), since a pointer may address a descendant schema rather
 * than merely follow a replacement $ref. Small nodes stay inline when reference overhead costs more.
 */
function deduplicateSchemas(root: Record<string, unknown>): void {
  const protectedPaths = new Set<string>();
  const findPointers = (node: Record<string, unknown>, path = '') => {
    if (path && [...RESOURCE_KEYS].some((key) => Object.hasOwn(node, key))) return;
    if (typeof node.$ref === 'string' && node.$ref.startsWith('#/')) {
      try {
        const pointer = decodeURIComponent(node.$ref.slice(1));
        const segments = pointer.split('/');
        for (let length = 2; length <= segments.length; length++)
          protectedPaths.add(segments.slice(0, length).join('/'));
      } catch {
        /* Invalid existing references are left untouched, not repaired. */
      }
    }
    for (const child of schemaChildren(node)) findPointers(child.schema, path + child.path);
  };
  findPointers(root);
  const normalize = (node: Record<string, unknown>, path = '') => {
    if (path && [...RESOURCE_KEYS].some((key) => Object.hasOwn(node, key))) return;
    for (const child of schemaChildren(node)) {
      const childPath = path + child.path;
      normalize(child.schema, childPath);
      const allOf = child.schema.allOf;
      if (
        !protectedPaths.has(childPath) &&
        Object.keys(child.schema).length === 1 &&
        Array.isArray(allOf) &&
        allOf.length === 1 &&
        isRecord(allOf[0]) &&
        ![...RESOURCE_KEYS].some((key) => Object.hasOwn(allOf[0]!, key))
      ) {
        (child.holder as Record<string | number, unknown>)[child.key] = allOf[0];
      }
    }
    if (typeof node.$ref === 'string') return;
    for (const keyword of ['anyOf', 'oneOf']) {
      const branches = node[keyword];
      if (
        !Array.isArray(branches) ||
        branches.length < 2 ||
        protectedPaths.has(`${path}/${keyword}`) ||
        branches.some(
          (branch) =>
            !isRecord(branch) ||
            typeof branch.$ref === 'string' ||
            [...RESOURCE_KEYS].some((key) => Object.hasOwn(branch, key)),
        )
      )
        continue;
      const schemas = branches as Record<string, unknown>[];
      const type = schemas[0]!.type;
      if (
        typeof type === 'string' &&
        schemas.every((branch) => branch.type === type) &&
        (node.type === undefined || node.type === type)
      ) {
        node.type = type;
        for (const branch of schemas) delete branch.type;
      }
      const first = schemas[0]!.required;
      if (Array.isArray(first) && first.every((item) => typeof item === 'string')) {
        const common = first.filter((item) =>
          schemas.every(
            (branch) => Array.isArray(branch.required) && branch.required.includes(item),
          ),
        );
        if (common.length) {
          node.required = [
            ...new Set([...(Array.isArray(node.required) ? node.required : []), ...common]),
          ];
          for (const branch of schemas) {
            const required = (branch.required as string[]).filter((item) => !common.includes(item));
            if (required.length) branch.required = required;
            else delete branch.required;
          }
        }
      }
    }
  };
  normalize(root);
  type Candidate = {
    holder: Record<string, unknown> | unknown[];
    key: string | number;
    node: Record<string, unknown>;
  };
  const groups = new Map<string, Candidate[]>();
  const gather = (node: Record<string, unknown>, path = ''): boolean => {
    if (path && [...RESOURCE_KEYS].some((key) => Object.hasOwn(node, key))) return false;
    let movable = ![...RESOURCE_KEYS].some((key) => Object.hasOwn(node, key));
    for (const child of schemaChildren(node)) {
      const childPath = path + child.path;
      const childMovable = gather(child.schema, childPath);
      movable &&= childMovable;
      // Existing named definitions remain stable destinations for public fragment pointers.
      if (
        !childMovable ||
        protectedPaths.has(childPath) ||
        /^\/(definitions|\$defs)\/[^/]+$/.test(childPath)
      )
        continue;
      const signature = JSON.stringify(child.schema);
      // Even a short constrained scalar can save space when used by many operations. The
      // cost calculation below includes every reference and the new definition; unconstrained
      // scalar types remain inline because a reference is longer than their schema.
      if (signature.length < 20) continue;
      const list = groups.get(signature) ?? [];
      list.push({ holder: child.holder, key: child.key, node: child.schema });
      groups.set(signature, list);
    }
    return movable;
  };
  gather(root);
  const definitionKey =
    isRecord(root.$defs) || root.definitions === undefined ? '$defs' : 'definitions';
  let definitions = isRecord(root[definitionKey])
    ? (root[definitionKey] as Record<string, unknown>)
    : undefined;
  let nextName = Object.keys(definitions ?? {}).length;
  // Children are factored first. Then identical parents contain the same compact child refs.
  for (const [, original] of [...groups].sort(([left], [right]) => left.length - right.length)) {
    const current = new Map<string, Candidate[]>();
    for (const candidate of original) {
      const signature = JSON.stringify(candidate.node);
      const list = current.get(signature) ?? [];
      list.push(candidate);
      current.set(signature, list);
    }
    for (const [signature, candidates] of current) {
      if (candidates.length < 2) continue;
      const existing = Object.entries(definitions ?? {}).find(
        ([, value]) => JSON.stringify(value) === signature,
      );
      let name = existing?.[0] ?? nextName.toString(36);
      while (!existing && Object.hasOwn(definitions ?? {}, name)) name = (++nextName).toString(36);
      const reference = { $ref: `#/${definitionKey}/${pointerPart(name)}` };
      const referenceBytes = JSON.stringify(reference).length;
      const definitionCost = existing ? 0 : signature.length + JSON.stringify(name).length + 2;
      if (candidates.length * (signature.length - referenceBytes) - definitionCost < 24) continue;
      if (!definitions) root[definitionKey] = definitions = {};
      if (!existing) {
        definitions[name] = candidates[0]!.node;
        nextName++;
      }
      for (const candidate of candidates)
        (candidate.holder as Record<string | number, unknown>)[candidate.key] = { ...reference };
    }
  }
}

/**
 * Lossless provider-only compaction of generated draft-7 schemas. Canonical Zod validation is
 * untouched. Short reference labels have no public meaning, and string const/enum values already
 * imply their type. Object property names are always strings. Walk schema keywords only:
 * defaults, examples, const and enum are user DATA.
 */
export function compactProviderSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const copy = structuredClone(schema);
  // Identified/external/dynamic resources can be addressed from outside this document. Keep them
  // byte-for-byte structurally intact rather than guessing their registration URI or dialect.
  const unsupported = (node: Record<string, unknown>): boolean => {
    if (
      ['$dynamicRef', '$dynamicAnchor', '$recursiveRef', '$recursiveAnchor'].some((key) =>
        Object.hasOwn(node, key),
      )
    )
      return true;
    if (typeof node.$ref === 'string' && !node.$ref.startsWith('#')) return true;
    return schemaChildren(node).some((child) => unsupported(child.schema));
  };
  if (typeof copy.$id === 'string' || unsupported(copy)) return copy;
  const definitions = isRecord(copy.definitions) ? copy.definitions : undefined;
  // $defs is a standard schema container in newer drafts and an ordinary ignored annotation in
  // draft-7. JSON Pointer $refs resolve into it identically in both. Never merge an existing one.
  const shortDefinitions = definitions && copy.$defs === undefined;
  const names = new Map(
    Object.keys(definitions ?? {}).map((name, index) => [name, index.toString(36)]),
  );

  const visit = (value: unknown, references: Map<string, string>, root = false): unknown => {
    if (!isRecord(value)) return value;
    // A nested resource owns its fragment references; they do not address the outer definitions.
    const localReferences =
      !root && typeof value.$id === 'string' ? new Map<string, string>() : references;
    for (const [key, child] of Object.entries(value)) {
      if (key === '$ref' && typeof child === 'string') {
        let decoded = child;
        try {
          decoded = decodeURIComponent(child);
        } catch {
          /* Preserve an invalid existing URI. */
        }
        const match = /^#\/definitions\/([^/]+)(.*)$/.exec(decoded);
        if (match) {
          const name = match[1]!.replace(/~1/g, '/').replace(/~0/g, '~');
          const renamed = localReferences.get(name);
          if (renamed !== undefined) {
            const suffix = match[2]!
              .split('/')
              .map((segment) => encodeURIComponent(segment))
              .join('/');
            value[key] = `#/${shortDefinitions ? '$defs' : 'definitions'}/${renamed}${suffix}`;
          }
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
  const compact = visit(copy, names, true) as Record<string, unknown>;
  if (shortDefinitions) {
    compact.$defs = compact.definitions;
    delete compact.definitions;
  }
  deduplicateSchemas(compact);
  return compact;
}
