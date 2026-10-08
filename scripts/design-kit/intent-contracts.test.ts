import { describe, it, expect } from 'vitest';
import { createComposition, createFieldDefinition } from '../../packages/scene-model/src/index';
import { fieldInventory, inspectFieldIntents, type FieldIntent } from './intent-contracts';

const intent = (schemaPath: string): FieldIntent => ({
  schemaPath,
  purpose: 'Operator data.',
  units: 'Native schema units.',
  update: 'Send complete top-level field replacements.',
  missing: 'Reject required omissions before playout.',
  null: 'Reject non-nullable values before playout.',
  invalid: 'Use compiled-schema preflight.',
  representativeCase: 'normal',
  adversarialCases: ['changed'],
});

describe('canonical field intent coverage', () => {
  it('rejects object property order as adversarial coverage', () => {
    const comp = createComposition();
    const field = createFieldDefinition('object', { key: 'identity' });
    field.properties = [
      createFieldDefinition('text', { key: 'name' }),
      createFieldDefinition('text', { key: 'role' }),
    ];
    comp.dataFields = [field];
    const cases = [
      {
        name: 'normal',
        expectedSchema: 'valid' as const,
        payload: { identity: { name: 'A', role: 'B' } },
      },
      {
        name: 'changed',
        expectedSchema: 'valid' as const,
        payload: { identity: { role: 'B', name: 'A' } },
      },
    ];
    expect(
      inspectFieldIntents(comp, [intent('/properties/identity')], cases, false).errors,
    ).toContain('/properties/identity: adversarial case changed does not vary this field.');
  });

  it('finds recursive object/array definitions without treating item schemas as binding indices', () => {
    const comp = createComposition();
    const field = createFieldDefinition('object', { key: 'a/~' });
    const child = createFieldDefinition('array', { key: '*' });
    child.items = createFieldDefinition('object', { key: 'item' });
    child.items.properties = [createFieldDefinition('text', { key: 'name' })];
    field.properties = [child];
    comp.dataFields = [field];
    const paths = fieldInventory(comp).map((entry) => entry.schemaPath);
    expect(paths).toEqual([
      '/properties/a~1~0',
      '/properties/a~1~0/properties/*',
      '/properties/a~1~0/properties/*/items',
      '/properties/a~1~0/properties/*/items/properties/name',
    ]);
    const cases = [
      {
        name: 'normal',
        expectedSchema: 'valid' as const,
        payload: { 'a/~': { '*': [{ name: 'A' }] } },
      },
      {
        name: 'changed',
        expectedSchema: 'valid' as const,
        payload: { 'a/~': { '*': [{ name: 'B' }] } },
      },
    ];
    expect(inspectFieldIntents(comp, paths.map(intent), cases, true).errors).toEqual([]);
    expect(inspectFieldIntents(comp, [], cases, true).errors).toHaveLength(4);
    const stale = [intent('/properties/missing')];
    expect(inspectFieldIntents(comp, stale, cases, false).errors[0]).toMatch(/Unknown\/stale/);
  });

  it('rejects evidence that varies another field and missing case names', () => {
    const comp = createComposition();
    comp.dataFields = [createFieldDefinition('integer', { key: 'score' })];
    const cases = [
      { name: 'normal', expectedSchema: 'valid' as const, payload: { score: 0, other: 1 } },
      { name: 'changed', expectedSchema: 'valid' as const, payload: { score: 0, other: 2 } },
    ];
    const entry = intent('/properties/score');
    expect(inspectFieldIntents(comp, [entry], cases, true).errors).toContain(
      '/properties/score: adversarial case changed does not vary this field.',
    );
    entry.adversarialCases = ['absent'];
    expect(inspectFieldIntents(comp, [entry], cases, true).errors).toContain(
      '/properties/score: unknown adversarial case absent.',
    );
    entry.representativeCase = 'absent';
    expect(
      inspectFieldIntents(comp, [entry], cases, true).errors.some((error) =>
        error.includes('representativeCase'),
      ),
    ).toBe(true);
  });
});
