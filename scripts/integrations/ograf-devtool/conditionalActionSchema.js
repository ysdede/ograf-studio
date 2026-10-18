import { validateDataSimple } from 'ograf-form';

const same = (left, right) => JSON.stringify(left) === JSON.stringify(right);

/** Project typed, object-level JSON Schema conditions into ordinary GDD field schemas. */
function project(schema, data) {
  if (!schema || schema.type !== 'object' || !schema.properties)
    return { schema, dependentKeys: new Set() };
  const properties = { ...schema.properties };
  const dependentKeys = new Set();
  let changed = false;
  const visit = (branch, conditional = false, depth = 0) => {
    if (!branch || depth > 32) return;
    for (const [key, property] of Object.entries(branch.properties ?? {})) {
      properties[key] = { ...properties[key], ...property };
      if (conditional) {
        dependentKeys.add(key);
        changed = true;
      }
    }
    for (const child of branch.allOf ?? []) visit(child, conditional, depth + 1);
    if (branch.if) {
      const matches = validateDataSimple(branch.if, data).errors.length === 0;
      visit(matches ? branch.then : branch.else, true, depth + 1);
    }
  };
  visit(schema);
  return { schema: changed ? { ...schema, properties } : schema, dependentKeys };
}

export function resolveConditionalActionSchema(schema, data) {
  return project(schema, data).schema;
}

/** Reset a dependent select after its controlling choice changes, without changing valid loads. */
export function normalizeConditionalActionData(schema, next, previous) {
  if (!next || typeof next !== 'object' || Array.isArray(next)) return next;
  const current = project(schema, next);
  const before = previous ? project(schema, previous).schema : undefined;
  let result = next;
  for (const key of current.dependentKeys) {
    const property = current.schema.properties[key];
    if (property.gddType !== 'select' || !Array.isArray(property.enum) || !property.enum.length)
      continue;
    const selectionChanged =
      before &&
      (!same(before.properties?.[key]?.enum, property.enum) ||
        !same(before.properties?.[key]?.default, property.default));
    const valid = property.enum.some((choice) => same(choice, next[key]));
    if (!valid || (selectionChanged && same(next[key], previous[key]))) {
      const fallback = property.enum.some((choice) => same(choice, property.default))
        ? property.default
        : property.enum[0];
      if (!same(next[key], fallback)) result = { ...result, [key]: fallback };
    }
  }
  return result;
}
