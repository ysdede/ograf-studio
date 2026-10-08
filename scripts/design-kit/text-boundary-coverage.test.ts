import { describe, expect, it } from 'vitest';
import Ajv from 'ajv';
import { inspectTextBoundaryCoverage } from './text-boundary-coverage';
import type { Composition } from '../../packages/scene-model/src/index';
import type { DataJSONSchema } from '../../packages/codegen/src/index';

const field = (
  id: string,
  key: string,
  type: string,
  maxLength?: number,
  pattern?: string,
): any => ({
  id,
  key,
  label: key,
  description: '',
  type,
  defaultValue: type === 'object' ? {} : '',
  required: false,
  options: [],
  constraints: {
    ...(maxLength === undefined ? {} : { maxLength }),
    ...(pattern ? { pattern } : {}),
  },
  fileExtensions: [],
  properties: [],
  items: null,
});

function scene(dataFields: any[], bindings: any[], runtimeCollections: any[] = []): Composition {
  return {
    dataFields,
    runtimeCollections,
    layers: bindings.map(({ fieldId, sourcePath = [], name = 'Label' }) => ({
      id: `${name}-id`,
      name,
      element: { type: 'text', content: '' },
      bindings: [{ fieldId, targetProperty: 'content', sourcePath }],
    })),
  } as unknown as Composition;
}

function check(
  composition: Composition,
  schema: DataJSONSchema,
  cases: Array<{ name: string; payload: Record<string, unknown> }>,
) {
  const validate = new Ajv({ allErrors: true, strict: false }).compile(schema);
  return inspectTextBoundaryCoverage(
    composition,
    schema,
    cases.map((test) => ({
      ...test,
      schemaValid: Boolean(validate(test.payload)),
    })),
  );
}

describe('compiled-schema text boundary coverage', () => {
  it('detects the original live-status gap and accepts the corrected valid 10-W maximum', () => {
    const status = field('status-id', 'status', 'text', 10);
    const comp = scene([status], [{ fieldId: 'status-id', name: 'Status' }]);
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        status: { type: 'string', maxLength: 10, title: 'Status' },
      },
      required: [],
    };
    const original = check(comp, schema, [
      { name: 'default', payload: { status: 'CANLI' } },
      { name: 'empty', payload: { status: '' } },
      { name: 'omitted-optional', payload: {} },
      { name: 'invalid-11', payload: { status: 'WWWWWWWWWWW' } },
    ]);
    expect(original.leaves[0]).toMatchObject({
      maxLength: 10,
      coverage: 'missing-valid-maximum-case',
      validMaximumCases: [],
    });
    const corrected = check(comp, schema, [
      { name: 'valid-10-W-status', payload: { status: 'WWWWWWWWWW' } },
    ]);
    expect(corrected.leaves[0]).toMatchObject({
      coverage: 'covered',
      validMaximumCases: [{ name: 'valid-10-W-status', codePointLength: 10 }],
    });
  });

  it('counts Unicode code points and exact nested optional leaves, not UTF-16 units', () => {
    const root = field('root-id', 'payload', 'object');
    const optional = field('opt-id', 'optional', 'object');
    optional.properties = [field('caption-id', 'caption', 'text', 2)];
    root.properties = [optional];
    const comp = scene([root], [{ fieldId: 'root-id', sourcePath: ['optional', 'caption'] }]);
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        payload: {
          type: 'object',
          title: 'Payload',
          properties: {
            optional: {
              type: 'object',
              properties: { caption: { type: 'string', maxLength: 2, title: 'Caption' } },
              required: [],
            },
          },
          required: [],
        },
      },
      required: [],
    };
    expect(
      check(comp, schema, [
        { name: 'emoji-plus-letter', payload: { payload: { optional: { caption: '😀A' } } } },
      ]).leaves[0],
    ).toMatchObject({ coverage: 'covered', validMaximumCases: [{ codePointLength: 2 }] });
  });

  it('requires the maximum sample to satisfy a regex and the complete schema', () => {
    const comp = scene(
      [field('code-id', 'code', 'text', 4, '^H[0-9]{3}$')],
      [{ fieldId: 'code-id' }],
    );
    const schema: DataJSONSchema = {
      type: 'object',
      properties: { code: { type: 'string', maxLength: 4, pattern: '^H[0-9]{3}$', title: 'Code' } },
      required: [],
    };
    const result = check(comp, schema, [
      { name: 'regex-invalid-4', payload: { code: 'X123' } },
      { name: 'valid-maximum', payload: { code: 'H123' } },
      { name: 'overlong-invalid', payload: { code: 'H1234' } },
    ]);
    expect(result.leaves[0]).toMatchObject({
      coverage: 'covered',
      pattern: '^H[0-9]{3}$',
      validMaximumCases: [{ name: 'valid-maximum' }],
    });
    expect(result.leaves[0]!.validMaximumCases).toHaveLength(1);
  });

  it('covers exact array item data maxima outside the one-slot runtime capacity', () => {
    const array = field('rows-id', 'rows', 'array');
    const item = field('item-id', 'item', 'object');
    item.properties = [field('label-id', 'label', 'text', 3)];
    array.items = item;
    const comp = scene(
      [array],
      [{ fieldId: 'rows-id', sourcePath: ['label'], name: 'RowLabel' }],
      [
        {
          id: 'collection-id',
          name: 'Rows',
          fieldId: 'rows-id',
          prototypeLayerIds: ['RowLabel-id'],
          offsetPerItem: { x: 0, y: 20 },
          capacity: 1,
          overflow: 'truncate',
        },
      ],
    );
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          title: 'Rows',
          items: {
            type: 'object',
            properties: { label: { type: 'string', maxLength: 3, title: 'Label' } },
            required: ['label'],
          },
        },
      },
      required: [],
    };
    const result = check(comp, schema, [
      { name: 'maximum-outside-capacity', payload: { rows: [{ label: 'x' }, { label: 'ABC' }] } },
    ]);
    expect(result.leaves[0]).toMatchObject({
      maxLength: 3,
      coverage: 'covered',
      runtimeSelection: 'not-evaluated',
      validMaximumCases: [{ itemIndex: 1 }],
    });
    expect(result.issues).toEqual([]);
    expect(result.runtimeSelectionPendingCount).toBe(1);
    expect(result.runtimeReviewIssues.join(' ')).toMatch(/not evaluated/);
    expect(result.coveredCount).toBe(1);
  });

  it('keeps ambiguous and mismatched prototype ownership unresolved', () => {
    const array = field('rows-id', 'rows', 'array');
    const item = field('item-id', 'item', 'object');
    item.properties = [field('label-id', 'label', 'text', 3)];
    array.items = item;
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          title: 'Rows',
          items: {
            type: 'object',
            properties: { label: { type: 'string', maxLength: 3 } },
            required: [],
          },
        },
      },
      required: [],
    };
    const owner = {
      id: 'c1',
      name: 'Rows',
      fieldId: 'rows-id',
      prototypeLayerIds: ['RowLabel-id'],
    };
    const cases = [{ name: 'max', payload: { rows: [{ label: 'ABC' }] } }];
    const ambiguous = check(
      scene(
        [array],
        [{ fieldId: 'rows-id', sourcePath: ['label'], name: 'RowLabel' }],
        [owner, { ...owner, id: 'c2' }],
      ),
      schema,
      cases,
    );
    expect(ambiguous.leaves[0]).toMatchObject({
      coverage: 'unresolved-array-item',
      runtimeSelection: 'not-evaluated',
    });
    expect(ambiguous.issues.join(' ')).toMatch(/expected exactly one collection/);
    const mismatched = check(
      scene(
        [array],
        [{ fieldId: 'rows-id', sourcePath: ['label'], name: 'RowLabel' }],
        [{ ...owner, fieldId: 'other-id' }],
      ),
      schema,
      cases,
    );
    expect(mismatched.leaves[0]).toMatchObject({ coverage: 'unresolved-array-item' });
    expect(mismatched.issues.join(' ')).toMatch(/found 1 with fieldId other-id/);
  });

  it('uses explicit grouped prototype membership and does not infer unlisted descendants', () => {
    const array = field('rows-id', 'rows', 'array');
    const item = field('item-id', 'item', 'object');
    item.properties = [field('label-id', 'label', 'text', 3)];
    array.items = item;
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          title: 'Rows',
          items: {
            type: 'object',
            properties: { label: { type: 'string', maxLength: 3 } },
            required: [],
          },
        },
      },
      required: [],
    };
    const payload = [{ name: 'maximum', payload: { rows: [{ label: 'ABC' }] } }];
    const makeGrouped = (prototypeLayerIds: string[]) => {
      const comp = scene(
        [array],
        [{ fieldId: 'rows-id', sourcePath: ['label'], name: 'RowLabel' }],
        [
          {
            id: 'collection-id',
            name: 'Rows',
            fieldId: 'rows-id',
            prototypeLayerIds,
            offsetPerItem: { x: 0, y: 20 },
            capacity: 2,
            overflow: 'truncate',
          },
        ],
      );
      const child = comp.layers[0]!;
      child.parentId = 'group-id';
      child.groupId = 'group-id';
      comp.layers.unshift({
        id: 'group-id',
        name: 'RowGroup',
        parentId: null,
        groupId: null,
        element: { type: 'rect' },
      } as any);
      return comp;
    };
    const explicitlyListed = check(makeGrouped(['group-id', 'RowLabel-id']), schema, payload);
    expect(explicitlyListed.leaves[0]).toMatchObject({
      coverage: 'covered',
      validMaximumCases: [{ itemIndex: 0 }],
    });
    const rootOnly = check(makeGrouped(['group-id']), schema, payload);
    expect(rootOnly.leaves[0]).toMatchObject({ coverage: 'unresolved-array-item' });
    expect(rootOnly.issues.join(' ')).toMatch(/found 0/);
  });

  it('keeps malformed item shapes and unresolved item paths pending', () => {
    const array = field('rows-id', 'rows', 'array');
    const item = field('item-id', 'item', 'object');
    item.properties = [field('label-id', 'label', 'text', 3)];
    array.items = item;
    const owner = {
      id: 'c1',
      name: 'Rows',
      fieldId: 'rows-id',
      prototypeLayerIds: ['RowLabel-id'],
    };
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          title: 'Rows',
          items: {
            type: 'object',
            properties: { label: { type: 'string', maxLength: 3 } },
            required: [],
          },
        },
      },
      required: [],
    };
    const cases = [{ name: 'max', payload: { rows: [{ label: 'ABC' }] } }];
    const malformed = check(
      scene(
        [{ ...array, items: null }],
        [{ fieldId: 'rows-id', sourcePath: ['label'], name: 'RowLabel' }],
        [owner],
      ),
      schema,
      cases,
    );
    expect(malformed.leaves[0]).toMatchObject({ coverage: 'unresolved-array-item' });
    const path = check(
      scene([array], [{ fieldId: 'rows-id', sourcePath: ['missing'], name: 'RowLabel' }], [owner]),
      schema,
      cases,
    );
    expect(path.leaves[0]).toMatchObject({ coverage: 'unresolved-array-item' });
  });
  it('reports absent maxLength instead of treating a boundary as covered', () => {
    const comp = scene([field('plain-id', 'plain', 'text')], [{ fieldId: 'plain-id' }]);
    const schema: DataJSONSchema = {
      type: 'object',
      properties: { plain: { type: 'string', title: 'Plain' } },
      required: [],
    };
    expect(check(comp, schema, []).leaves[0]).toMatchObject({
      maxLength: null,
      coverage: 'missing-maxLength',
    });
  });

  it('excludes numeric, boolean, and select bindings from string-length coverage without passing their data bounds', () => {
    const fields = [
      field('score-id', 'score', 'integer'),
      field('active-id', 'active', 'boolean'),
      field('team-id', 'team', 'select'),
    ];
    const comp = scene(fields, [
      { fieldId: 'score-id', name: 'Score' },
      { fieldId: 'active-id', name: 'Active' },
      { fieldId: 'team-id', name: 'Team' },
    ]);
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        score: { type: 'integer', title: 'Score' },
        active: { type: 'boolean', title: 'Active' },
        team: { type: 'string', enum: ['home', 'away'], title: 'Team' },
      },
      required: [],
    };
    const result = check(comp, schema, [
      { name: 'representative', payload: { score: 1, active: true, team: 'home' } },
    ]);
    expect(result).toMatchObject({
      status: 'not-applicable',
      boundTextLeafCount: 0,
      boundContentBindingCount: 3,
      coveredCount: 0,
      pendingCount: 0,
      notApplicableCount: 3,
      issues: [],
    });
    expect(result.leaves.map((leaf) => leaf.coverage)).toEqual([
      'not-applicable-non-text',
      'not-applicable-non-text',
      'not-applicable-non-text',
    ]);
  });

  it('keeps a missing string maximum pending when mixed with numeric content bindings', () => {
    const comp = scene(
      [field('score-id', 'score', 'integer'), field('status-id', 'status', 'text', 10)],
      [
        { fieldId: 'score-id', name: 'Score' },
        { fieldId: 'status-id', name: 'Status' },
      ],
    );
    const schema: DataJSONSchema = {
      type: 'object',
      properties: {
        score: { type: 'integer', title: 'Score' },
        status: { type: 'string', maxLength: 10, title: 'Status' },
      },
      required: [],
    };
    const result = check(comp, schema, [
      { name: 'representative', payload: { score: 199, status: 'LIVE' } },
    ]);
    expect(result).toMatchObject({
      status: 'pending',
      boundTextLeafCount: 1,
      boundContentBindingCount: 2,
      coveredCount: 0,
      pendingCount: 1,
      notApplicableCount: 1,
    });
    expect(result.leaves.map((leaf) => leaf.coverage)).toEqual([
      'not-applicable-non-text',
      'missing-valid-maximum-case',
    ]);
    expect(result.issues).toEqual([
      'Status (status): add a complete schema-valid data case at maxLength 10 Unicode code points.',
    ]);
  });
});
