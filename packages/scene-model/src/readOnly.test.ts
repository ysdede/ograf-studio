import { describe, expect, it } from 'vitest';
import { createFieldDefinition, createFieldDefinitionFromInput, createProject } from './factory';
import { migrateProject } from './migrations';

describe('read-only data fields', () => {
  it('builds read-only fields from schema input and leaves the flag off otherwise', () => {
    expect(
      createFieldDefinitionFromInput({ key: 'a', fieldType: 'text', readOnly: true }),
    ).toMatchObject({
      readOnly: true,
    });
    expect(createFieldDefinitionFromInput({ key: 'a', fieldType: 'text' })).not.toHaveProperty(
      'readOnly',
    );
  });

  it('migrates projects with and without the flag without changing either', () => {
    const project = createProject();
    project.compositions[0]!.dataFields = [
      createFieldDefinition('text', { key: 'plain' }),
      createFieldDefinition('object', {
        key: 'fixed',
        readOnly: true,
        properties: [createFieldDefinition('text', { key: 'inner', readOnly: true })],
      }),
    ];
    const migrated = migrateProject(JSON.parse(JSON.stringify(project)));
    const [plain, fixed] = migrated.compositions[0]!.dataFields;
    expect(plain).not.toHaveProperty('readOnly');
    expect(fixed!.readOnly).toBe(true);
    expect(fixed!.properties[0]!.readOnly).toBe(true);
  });
});
