import { describe, expect, it } from 'vitest';
import { createProject } from '@ograf-editor/scene-model';
import { AuthoringSession } from './session';

describe('read-only data fields', () => {
  it('adds and updates read-only data fields', () => {
    const session = new AuthoringSession(createProject(), 'x');
    const added = session.apply({
      expectedRevision: 0,
      operations: [
        { type: 'add_data_field', key: 'mapUrl', fieldType: 'image-url', readOnly: true },
      ],
    });
    const field = added.project.compositions[0]!.dataFields[0]!;
    expect(field.readOnly).toBe(true);
    const shown = session.apply({
      expectedRevision: 1,
      operations: [{ type: 'update_data_field', fieldId: field.id, readOnly: false }],
    });
    expect(shown.project.compositions[0]!.dataFields[0]).not.toHaveProperty('readOnly');
  });
});
