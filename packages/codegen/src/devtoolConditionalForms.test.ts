/* oxlint-disable unicorn/no-thenable -- JSON Schema uses standard then branches. */
import { readFileSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020';
import { describe, expect, it } from 'vitest';

// Exercise the shipped integration helper with a standards-compliant condition validator.
// The browser run separately covers the official ograf-form renderer and its validator.
const source = readFileSync(
  new URL(
    '../../../scripts/integrations/ograf-devtool/conditionalActionSchema.js',
    import.meta.url,
  ),
  'utf8',
);
const ajv = new Ajv2020({ strict: false });
const helpers = new Function(
  'validateDataSimple',
  `${source.replace(/^import[^\n]*\n/, '').replaceAll('export function ', 'function ')}\nreturn { resolveConditionalActionSchema, normalizeConditionalActionData };`,
)((schema: object, data: unknown) => {
  const validate = ajv.compile(schema);
  return { errors: validate(data) ? [] : (validate.errors ?? ['Invalid']) };
}) as {
  resolveConditionalActionSchema(schema: unknown, data: unknown): any;
  normalizeConditionalActionData(schema: unknown, next: any, previous?: any): any;
};

const condition = (key: string, value: string) => ({
  type: 'object',
  properties: { [key]: { type: 'string', enum: [value] } },
  required: [key],
});
const hue = { type: 'string', gddType: 'color-rrggbb', default: '#3366aa' };
const gain = { type: 'number', gddType: 'number', default: 0.6 };

function mainSchema() {
  return {
    type: 'object',
    properties: {
      slots: {
        type: 'object',
        properties: {
          graphic: {
            type: 'object',
            properties: {
              stateId: { type: 'string', gddType: 'select', enum: ['', 'A', 'B'], default: 'A' },
              data: { type: 'object', properties: {}, default: {} },
            },
            allOf: [
              {
                if: condition('stateId', 'A'),
                then: {
                  type: 'object',
                  properties: {
                    data: {
                      type: 'object',
                      properties: { hue },
                      required: ['hue'],
                      default: { hue: '#3366aa' },
                    },
                  },
                },
              },
              {
                if: condition('stateId', 'B'),
                then: {
                  type: 'object',
                  properties: {
                    data: {
                      type: 'object',
                      properties: { hue, gain },
                      required: ['hue', 'gain'],
                      default: { hue: '#3366aa', gain: 0.6 },
                    },
                  },
                },
              },
            ],
          },
          independent: {
            type: 'object',
            properties: { label: { type: 'string', default: 'Other lane' } },
          },
        },
      },
    },
  };
}

const data = (stateId: string, values: object = {}) => ({
  slots: {
    graphic: { stateId, data: values },
    independent: { label: 'Keep this', feedContext: 4 },
  },
});

describe('official Devtool conditional form integration', () => {
  it('projects nested main-form data at the selected state path', () => {
    const a = helpers.resolveConditionalActionSchema(mainSchema(), data('A'));
    const b = helpers.resolveConditionalActionSchema(mainSchema(), data('B'));
    expect(Object.keys(a.properties.slots.properties.graphic.properties.data.properties)).toEqual([
      'hue',
    ]);
    expect(Object.keys(b.properties.slots.properties.graphic.properties.data.properties)).toEqual([
      'hue',
      'gain',
    ]);
    expect(b.properties.slots.properties.graphic.properties.data.required).toEqual(['hue', 'gain']);
    expect(a.properties.slots.properties.graphic).not.toHaveProperty('allOf');
    expect(a.properties.slots.properties.graphic).not.toHaveProperty('if');
  });

  it('seeds newly public defaults without changing independent lane or open-object context', () => {
    const before = data('A', { hue: '#ff0000', unrelatedContext: 7 });
    const next = helpers.normalizeConditionalActionData(
      mainSchema(),
      data('B', before.slots.graphic.data),
      before,
    );
    expect(next.slots.graphic.data).toEqual({ hue: '#ff0000', unrelatedContext: 7, gain: 0.6 });
    expect(next.slots.independent).toEqual(before.slots.independent);
  });

  it('removes a no-longer-public state field on state switches', () => {
    const before = data('B', { hue: '#ff0000', gain: 1.8 });
    const next = helpers.normalizeConditionalActionData(
      mainSchema(),
      data('A', before.slots.graphic.data),
      before,
    );
    expect(next.slots.graphic.data).toEqual({ hue: '#ff0000' });
  });

  it('does not reintroduce a hidden field from incoming data or a stale object default', () => {
    const schema = mainSchema();
    schema.properties.slots.properties.graphic.properties.data.default = { gain: 9 } as any;
    const fromIncoming = helpers.normalizeConditionalActionData(schema, data('A', { gain: 9 }));
    expect(fromIncoming.slots.graphic.data).toEqual({ hue: '#3366aa' });
    const fromDefault = helpers.normalizeConditionalActionData(schema, {
      slots: { graphic: { stateId: 'A' } },
    });
    expect(fromDefault.slots.graphic.data).toEqual({ hue: '#3366aa' });
  });

  it('clears state-specific fields on Off while preserving the independent lane', () => {
    const before = data('B', { hue: '#ff0000', gain: 1.8 });
    const next = helpers.normalizeConditionalActionData(
      mainSchema(),
      data('', before.slots.graphic.data),
      before,
    );
    expect(next.slots.graphic.data).toEqual({});
    expect(next.slots.independent).toEqual(before.slots.independent);
  });

  it('keeps the existing lane-dependent action dropdown behavior', () => {
    const schema = {
      type: 'object',
      properties: {
        slotId: { type: 'string', gddType: 'select', enum: ['main', 'ticker'], default: 'main' },
        stateId: { type: 'string', gddType: 'select', enum: ['A', 'B', 'T'], default: 'A' },
      },
      allOf: [
        {
          if: condition('slotId', 'main'),
          then: {
            type: 'object',
            properties: {
              stateId: { type: 'string', gddType: 'select', enum: ['A', 'B'], default: 'A' },
            },
          },
        },
        {
          if: condition('slotId', 'ticker'),
          then: {
            type: 'object',
            properties: {
              stateId: { type: 'string', gddType: 'select', enum: ['T'], default: 'T' },
            },
          },
        },
      ],
    };
    expect(
      helpers.normalizeConditionalActionData(
        schema,
        { slotId: 'ticker', stateId: 'A' },
        { slotId: 'main', stateId: 'A' },
      ),
    ).toEqual({ slotId: 'ticker', stateId: 'T' });
    expect(
      helpers.normalizeConditionalActionData(
        schema,
        { slotId: 'main', stateId: 'B' },
        { slotId: 'main', stateId: 'A' },
      ),
    ).toEqual({ slotId: 'main', stateId: 'B' });
  });

  it('is immutable and idempotent so render/update effects can settle', () => {
    const schema = mainSchema();
    const next = data('A', { gain: 9 });
    const snapshot = structuredClone({ schema, next });
    const normalized = helpers.normalizeConditionalActionData(schema, next);
    expect({ schema, next }).toEqual(snapshot);
    expect(helpers.normalizeConditionalActionData(schema, normalized)).toBe(normalized);
  });

  it('drops unknown keys only for objects explicitly closed by their schema', () => {
    const schema = {
      type: 'object',
      additionalProperties: false,
      properties: { public: { type: 'number', default: 1 } },
    };
    expect(helpers.normalizeConditionalActionData(schema, { public: 2, unknown: 3 })).toEqual({
      public: 2,
    });
    expect(
      helpers.normalizeConditionalActionData(
        { ...schema, additionalProperties: true },
        { public: 2, unknown: 3 },
      ),
    ).toEqual({ public: 2, unknown: 3 });
  });
});
