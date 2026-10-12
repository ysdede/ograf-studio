import Ajv from 'ajv';
import * as z from 'zod/v4';
import { describe, expect, it } from 'vitest';
import { compactProviderSchema } from './compactProviderSchema';
import { templateSetOperationSchema } from './templateSetSchemas';

describe('provider schema compaction', () => {
  it('keeps draft-7 acceptance identical for canonical Template Set commands', () => {
    const schema = z.toJSONSchema(
      z.object({
        expectedRevision: z.string().min(1),
        operation: templateSetOperationSchema,
        confirm: z.boolean().default(false),
      }),
      { target: 'draft-7', reused: 'ref', unrepresentable: 'any' },
    );
    const compact = compactProviderSchema(schema);
    const ajv = new Ajv({ strict: false, allErrors: true });
    const originalValidation = ajv.compile(schema);
    const compactValidation = ajv.compile(compact);
    const token = {
      id: 'accent',
      key: 'brand.accent',
      name: 'Accent',
      type: 'color',
      value: '#ffffff',
      description: '',
    };
    const commands = [
      { type: 'create', name: 'News' },
      { type: 'upsert_brand_token', token },
      { type: 'set_brand_kit', brandKit: { name: 'News', tokens: [token] } },
      {
        type: 'set_setting_override',
        templateId: 'title',
        key: 'layout.showRulers',
        override: true,
      },
      { type: 'set_brand_token_override', templateId: 'title', tokenId: 'accent', override: false },
      {
        type: 'set_defaults',
        patch: { width: 1920, height: 1080, frameRate: 25, layout: { boundsMode: 'contain' } },
      },
      { type: 'remove_brand_token', tokenId: 'accent' },
      { type: 'set_brand_kit', brandKit: { name: 'News', tokens: [{ ...token, type: 7 }] } },
      { type: 'set_setting_override', templateId: 'title', key: 'unknown', override: true },
      {
        type: 'set_brand_token_override',
        templateId: 'title',
        tokenId: 'accent',
        override: 'false',
      },
      { type: 'set_defaults', patch: { width: 0 } },
      { type: 'set_defaults', patch: { width: 32769 } },
      { type: 'set_defaults', patch: { width: 2.5 } },
      { type: 'set_defaults', patch: { width: 1920, surprise: 'unknown property' } },
      {
        type: 'set_brand_kit',
        brandKit: { name: 'News', tokens: Array.from({ length: 1025 }, () => token) },
      },
      { type: 'remove_brand_token', tokenId: '' },
      { type: 'unrecognized' },
    ];
    for (const operation of commands) {
      const input = { expectedRevision: 'revision', operation, confirm: false };
      expect(compactValidation(input), JSON.stringify(operation)).toBe(originalValidation(input));
    }
    expect(Buffer.byteLength(JSON.stringify(compact))).toBeLessThan(
      Buffer.byteLength(JSON.stringify(schema)),
    );
  });

  it('preserves constraints, local references, tuple/unions and unknown-property rejection', () => {
    const schema = {
      type: 'object',
      additionalProperties: false,
      definitions: {
        __schema0: { type: 'string', enum: ['hello', 'world'], minLength: 4 },
        __schema1: { type: 'string', pattern: '^[a-f0-9]{64}$' },
        __schema2: {
          type: 'object',
          properties: { nested: { type: 'string', const: 'value' } },
          required: ['nested'],
          additionalProperties: false,
        },
      },
      properties: {
        name: { $ref: '#/definitions/__schema0' },
        hash: { $ref: '#/definitions/__schema1' },
        literal: { $ref: '#/definitions/__schema2/properties/nested' },
        tuple: {
          type: 'array',
          items: [
            { type: 'string', const: 'x' },
            { type: 'integer', minimum: 0 },
          ],
          additionalItems: false,
        },
        choice: {
          anyOf: [
            { type: 'string', const: 'ok' },
            { type: 'number', minimum: 1, maximum: 3 },
          ],
        },
      },
      required: ['name', 'hash', 'literal'],
    };
    const compact = compactProviderSchema(schema);
    expect(compact.definitions).toHaveProperty('s0');
    expect(compact.properties).toMatchObject({
      literal: { $ref: '#/definitions/s2/properties/nested' },
    });
    const ajv = new Ajv({ strict: false });
    const originalValidation = ajv.compile(schema),
      compactValidation = ajv.compile(compact);
    const valid = { name: 'hello', hash: 'a'.repeat(64), literal: 'value' };
    for (const input of [
      valid,
      { ...valid, tuple: ['x', 1], choice: 2 },
      { ...valid, name: 2 },
      { ...valid, name: 'unknown' },
      { ...valid, hash: 'bad' },
      { ...valid, literal: 'bad' },
      { ...valid, extra: true },
      { ...valid, tuple: ['x', 1, 2] },
      { ...valid, tuple: ['wrong', 1] },
      { ...valid, tuple: ['x', -1] },
      { ...valid, choice: 4 },
      { ...valid, choice: {} },
    ])
      expect(compactValidation(input)).toBe(originalValidation(input));
  });

  it('never walks schema-shaped data in defaults, examples, const or enum', () => {
    const data = {
      type: 'string',
      const: 'x',
      enum: ['x'],
      $ref: '#/definitions/__schema0',
      definitions: { __schema0: { type: 'string', const: 'data' } },
    };
    const schema = {
      type: 'object',
      definitions: { __schema0: { type: 'string', const: 'real-schema' } },
      default: data,
      examples: [data],
      properties: { payload: { const: data, enum: [data], default: data, examples: [data] } },
    };
    const before = structuredClone(schema);
    const compact = compactProviderSchema(schema);
    expect(compact.default).toEqual(data);
    expect(compact.examples).toEqual([data]);
    expect(compact.properties).toMatchObject({
      payload: { const: data, enum: [data], default: data, examples: [data] },
    });
    expect(schema).toEqual(before);
    expect((compact.definitions as Record<string, unknown>)['s0']).toEqual({
      const: 'real-schema',
    });
  });

  it('keeps nested resource and external references in their own scope', () => {
    const schema = {
      definitions: { __schema0: { type: 'string', const: 'outer' } },
      properties: {
        outer: { $ref: '#/definitions/__schema0' },
        external: { $ref: 'https://example.com/schema#/definitions/__schema0' },
        inner: {
          $id: 'inner.json',
          definitions: { __schema0: { type: 'string', const: 'inner' } },
          $ref: '#/definitions/__schema0',
        },
      },
    };
    const compact = compactProviderSchema(schema);
    expect(compact.properties).toMatchObject({
      outer: { $ref: '#/definitions/s0' },
      external: { $ref: 'https://example.com/schema#/definitions/__schema0' },
      inner: { $ref: '#/definitions/__schema0', definitions: { __schema0: { const: 'inner' } } },
    });
  });

  it('decodes escaped definition pointer segments before renaming them', () => {
    const schema = {
      definitions: { 'some/key~name': { type: 'string', const: 'x' } },
      $ref: '#/definitions/some~1key~0name',
    };
    const compact = compactProviderSchema(schema);
    expect(compact.$ref).toBe('#/definitions/s0');
    expect(new Ajv({ strict: false }).compile(compact)('x')).toBe(true);
  });

  it('preserves format constraints and remains byte-stable when compacted again', () => {
    const definitions = Object.fromEntries(
      Array.from({ length: 50 }, (_, index) => [
        `__schema${index}`,
        { type: 'string', const: `value-${index}` },
      ]),
    );
    const schema = {
      type: 'object',
      definitions,
      properties: { id: { type: 'string', format: 'broadcast-id' } },
      required: ['id'],
      additionalProperties: false,
    };
    const compact = compactProviderSchema(schema);
    const ajv = new Ajv({ strict: false }).addFormat('broadcast-id', /^[-a-zA-Z0-9_]{1,100}$/);
    const before = ajv.compile(schema),
      after = ajv.compile(compact);
    for (const data of [{ id: 'title_1' }, { id: 'bad format' }, { id: '' }, { id: 3 }])
      expect(after(data)).toBe(before(data));
    expect(compact.properties).toMatchObject({ id: { format: 'broadcast-id' } });
    expect(JSON.stringify(compactProviderSchema(compact))).toBe(JSON.stringify(compact));
  });

  it('removes only implied string key types while retaining property-name constraints and data', () => {
    const rawData = { propertyNames: { type: 'string' }, type: 'object', default: 'user data' };
    const schema = {
      type: 'object',
      properties: {
        unconstrained: {
          type: 'object',
          propertyNames: { type: 'string' },
          additionalProperties: { type: 'number' },
        },
        constrained: {
          type: 'object',
          propertyNames: { type: 'string', minLength: 2, pattern: '^[a-z]+$' },
        },
        impossible: { type: 'object', propertyNames: { type: 'number' } },
        annotated: { type: 'object', propertyNames: { type: 'string', description: 'Any key' } },
        data: { const: rawData, default: rawData, examples: [rawData] },
      },
    };
    const compact = compactProviderSchema(schema);
    const properties = compact.properties as Record<string, Record<string, unknown>>;
    expect(properties.unconstrained).not.toHaveProperty('propertyNames');
    expect(properties.constrained!.propertyNames).toEqual({ minLength: 2, pattern: '^[a-z]+$' });
    expect(properties.impossible!.propertyNames).toEqual({ type: 'number' });
    expect(properties.annotated!.propertyNames).toEqual({ description: 'Any key' });
    expect(properties.data).toEqual({ const: rawData, default: rawData, examples: [rawData] });
    const ajv = new Ajv({ strict: false });
    const before = ajv.compile(schema),
      after = ajv.compile(compact);
    for (const input of [
      {},
      { unconstrained: { '': 1, '1': 2, arbitrary: 3 }, constrained: { okay: true } },
      { unconstrained: { key: 'wrong value type' } },
      { constrained: { a: 1 } },
      { constrained: { 'BAD KEY': 1 } },
      { impossible: {} },
      { impossible: { key: true } },
      { data: rawData },
      { data: { ...rawData, default: 'changed' } },
    ])
      expect(after(input)).toBe(before(input));
    expect(schema.properties.unconstrained.propertyNames).toEqual({ type: 'string' });
  });
});
