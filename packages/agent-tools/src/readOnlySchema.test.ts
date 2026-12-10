import { describe, expect, it } from 'vitest';
import { authoringOperationSchema } from './schemas';

describe('read-only data field operations', () => {
  it('accepts readOnly on add and update, and only as a boolean', () => {
    const add = (extra: object) =>
      authoringOperationSchema.safeParse({
        type: 'add_data_field',
        key: 'layout',
        fieldType: 'object',
        ...extra,
      });
    expect(add({ readOnly: true }).success).toBe(true);
    expect(add({ readOnly: 'yes' }).success).toBe(false);
    expect(
      authoringOperationSchema.safeParse({
        type: 'update_data_field',
        fieldId: 'f',
        readOnly: false,
      }).success,
    ).toBe(true);
  });
});
