import * as z from 'zod/v4';
import {
  compositionWithShaderParameterFields,
  type Composition,
  type FieldDefinition,
} from '../../packages/scene-model/src/index';
import { compileDataSchema } from '../../packages/codegen/src/index';

const text = z.string().trim().min(1);
export const assetIntentSchema = z
  .object({
    purpose: text,
    provenance: z.object({ source: text, rights: text }).strict(),
    missing: z.discriminatedUnion('behavior', [
      z.object({ behavior: z.literal('block'), reason: text }).strict(),
      z.object({ behavior: z.literal('fallback'), description: text }).strict(),
    ]),
    use: z.discriminatedUnion('kind', [
      z
        .object({ kind: z.literal('font'), scripts: z.array(text).min(1), fallbackFamily: text })
        .strict(),
      z
        .object({
          kind: z.literal('image'),
          crop: text,
          aspect: text,
          alpha: z.enum(['required', 'opaque', 'either']),
          resolution: text,
        })
        .strict(),
      z
        .object({
          kind: z.literal('media'),
          source: text,
          timing: text,
          triggers: text,
          failure: text,
        })
        .strict(),
      z.object({ kind: z.literal('attachment'), use: text }).strict(),
    ]),
  })
  .strict();

/** Intent links to canonical compiled-schema pointers, never copies native field definitions. */
export const fieldIntentSchema = z
  .object({
    schemaPath: z.string().regex(/^\/properties\//),
    purpose: text,
    units: text,
    update: text,
    missing: text,
    null: text,
    invalid: text,
    representativeCase: text,
    adversarialCases: z.array(text).min(1),
  })
  .strict();
export type FieldIntent = z.infer<typeof fieldIntentSchema>;

const escape = (key: string) => key.replace(/~/g, '~0').replace(/\//g, '~1');
const unescape = (key: string) => key.replace(/~1/g, '/').replace(/~0/g, '~');

/** Materialize recipe/shader fields first. Array item pointers describe schemas, not binding indices. */
export function fieldInventory(composition: Composition) {
  const canonical = compositionWithShaderParameterFields(composition);
  const schema = compileDataSchema(canonical);
  const inventory: {
    schemaPath: string;
    dataPath: (string | null)[];
    field: FieldDefinition;
    schema: unknown;
  }[] = [];
  const at = (pointer: string) =>
    pointer
      .split('/')
      .slice(1)
      .reduce((node: any, segment) => node?.[unescape(segment)], schema);
  const visit = (field: FieldDefinition, pointer: string, dataPath: (string | null)[]) => {
    inventory.push({ schemaPath: pointer, dataPath, field, schema: at(pointer) });
    if (field.type === 'object')
      for (const child of field.properties)
        visit(child, `${pointer}/properties/${escape(child.key)}`, [...dataPath, child.key]);
    if (field.type === 'array' && field.items)
      visit(field.items, `${pointer}/items`, [...dataPath, null]);
  };
  for (const field of canonical.dataFields)
    visit(field, `/properties/${escape(field.key)}`, [field.key]);
  return inventory;
}

function valuesAt(payload: unknown, path: (string | null)[]): unknown[] {
  if (!path.length) return [payload];
  const [first, ...rest] = path;
  if (first === null)
    return Array.isArray(payload) ? payload.flatMap((item) => valuesAt(item, rest)) : [];
  return valuesAt(
    payload && typeof payload === 'object' ? (payload as any)[first!] : undefined,
    rest,
  );
}
function canonicalValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalValue);
  if (value && typeof value === 'object')
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, canonicalValue((value as Record<string, unknown>)[key])]),
    );
  return value;
}
const signature = (values: unknown[]) =>
  JSON.stringify(
    values.map((value) =>
      value === undefined ? { missing: true } : { value: canonicalValue(value) },
    ),
  );

export function inspectFieldIntents(
  composition: Composition,
  intents: FieldIntent[] | undefined,
  cases: { name: string; payload: Record<string, unknown>; expectedSchema: 'valid' | 'invalid' }[],
  required: boolean,
) {
  const inventory = fieldInventory(composition);
  const errors: string[] = [];
  const known = new Map(inventory.map((entry) => [entry.schemaPath, entry]));
  const tests = new Map(cases.map((item) => [item.name, item]));
  const declared = new Set<string>();
  for (const intent of intents ?? []) {
    if (declared.has(intent.schemaPath))
      errors.push(`Duplicate field intent: ${intent.schemaPath}`);
    declared.add(intent.schemaPath);
    const field = known.get(intent.schemaPath);
    if (!field) {
      errors.push(`Unknown/stale field intent: ${intent.schemaPath}`);
      continue;
    }
    const representative = tests.get(intent.representativeCase);
    if (!representative || representative.expectedSchema !== 'valid')
      errors.push(`${intent.schemaPath}: representativeCase must name an expected-valid payload.`);
    else if (
      !valuesAt(representative.payload, field.dataPath).some(
        (value) => value !== undefined && value !== null,
      )
    )
      errors.push(`${intent.schemaPath}: representativeCase supplies no non-null value.`);
    for (const name of intent.adversarialCases) {
      const adversarial = tests.get(name);
      if (!adversarial) errors.push(`${intent.schemaPath}: unknown adversarial case ${name}.`);
      else if (
        representative &&
        signature(valuesAt(representative.payload, field.dataPath)) ===
          signature(valuesAt(adversarial.payload, field.dataPath))
      )
        errors.push(`${intent.schemaPath}: adversarial case ${name} does not vary this field.`);
    }
  }
  if (required)
    for (const entry of inventory)
      if (!declared.has(entry.schemaPath))
        errors.push(`Missing production field intent: ${entry.schemaPath}`);
  return {
    inventory,
    errors,
    scope:
      'Purpose/policy declarations and varied named payload coverage. Static payload checks remain separate; these declarations do not prove runtime fallback or update behavior.',
  };
}
