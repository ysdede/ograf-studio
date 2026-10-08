import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import {
  checkCompiledFieldCoverage,
  inventoryCompiledFields,
  isSafeRepoPath,
  resolveRepoReference,
  type FieldDecision,
} from './compiled-field-coverage';

const source = `export interface Box {\n  /** field docs */\n  value?: string;\n}\nexport type Alias = string | number;\nexport interface Child extends Box {\n  count: number;\n}`;
const baseline = inventoryCompiledFields(source);
const decisions = (inventory = baseline): FieldDecision[] =>
  inventory.fields.map((field) => ({
    identity: field.identity,
    signatureHash: field.signatureHash,
    status: field.supported ? 'native-authoring-input' : 'unsupported-public',
    reason: 'fixture review',
    guideRefs: field.supported ? ['guide.md'] : [],
    testRefs: field.supported ? ['field.test.ts'] : [],
  }));
const files = ['guide.md', 'field.test.ts'];

describe('compiled public field coverage', () => {
  it('inventories exported properties, aliases, heritage, comments and lexical formatting', () => {
    const compact = inventoryCompiledFields(source.replace(/\n/g, ' '));
    expect(baseline.fields.map((field) => field.identity)).toEqual([
      'Box.value',
      'Alias.[declaration]',
      'Child.count',
    ]);
    expect(baseline.fields[0]?.comment).toContain('field docs');
    expect(compact.fields.map((field) => field.signatureHash)).toEqual(
      baseline.fields.map((field) => field.signatureHash),
    );
    expect(compact.declarations.map((entry) => entry.signatureHash)).toEqual(
      baseline.declarations.map((entry) => entry.signatureHash),
    );
    expect(baseline.declarations.find((entry) => entry.owner === 'Child')?.heritage).toEqual([
      'extends Box',
    ]);
  });

  it('reports added, removed, changed signatures and alias changes', () => {
    const added = inventoryCompiledFields(
      source.replace('count: number;', 'count: number;\n  extra: boolean;'),
    );
    let report = checkCompiledFieldCoverage(added, baseline, decisions(), files);
    expect(report.newFields).toContain('Child.extra');
    expect(report.unreviewedFields).toContain('Child.extra');
    const removed = inventoryCompiledFields(source.replace('value?: string;', ''));
    report = checkCompiledFieldCoverage(removed, baseline, decisions(), files);
    expect(report.removedFields).toContain('Box.value');
    const changed = inventoryCompiledFields(
      source
        .replace('value?: string;', 'value: number;')
        .replace('type Alias = string | number;', 'type Alias = boolean;'),
    );
    report = checkCompiledFieldCoverage(changed, baseline, decisions(), files);
    expect(report.changedFields).toContain('Box.value');
    expect(report.changedFields).toContain('Alias.[declaration]');
    const inherited = inventoryCompiledFields(source.replace('extends Box', 'extends Child'));
    report = checkCompiledFieldCoverage(inherited, baseline, decisions(), files);
    expect(report.errors).toContain('changed source declaration: Child');
  });

  it('reports missing and duplicate decisions and invalid references', () => {
    const draft = decisions();
    const duplicate = [...draft, draft[0]!];
    const report = checkCompiledFieldCoverage(
      baseline,
      baseline,
      duplicate.map((item) =>
        item.identity === 'Box.value' ? { ...item, guideRefs: ['../escape.md'] } : item,
      ),
      files,
    );
    expect(report.errors.some((error) => error.includes('duplicate decision: Box.value'))).toBe(
      true,
    );
    expect(report.errors.some((error) => error.includes('unsafe reference path'))).toBe(true);
    expect(
      checkCompiledFieldCoverage(
        baseline,
        baseline,
        draft.map((item) =>
          item.identity === 'Box.value' ? { ...item, testRefs: ['does-not-exist.test.ts'] } : item,
        ),
        files,
      ).errors.some((error) => error.includes('missing repository reference')),
    ).toBe(true);
    expect(checkCompiledFieldCoverage(baseline, baseline, draft.slice(1), files).errors).toContain(
      'missing review decision: Box.value',
    );
    expect(isSafeRepoPath('design-kit/guide.md')).toBe(true);
    expect(isSafeRepoPath('../guide.md')).toBe(false);
    expect(isSafeRepoPath('C:/outside.md')).toBe(false);
  });

  it('requires unsupported decisions for unsupported interface member shapes', () => {
    const unsupported = inventoryCompiledFields(
      'export interface Call { (value: string): void; [key: string]: unknown }',
    );
    expect(unsupported.fields).toHaveLength(2);
    expect(unsupported.fields.every((field) => !field.supported)).toBe(true);
    const report = checkCompiledFieldCoverage(
      unsupported,
      unsupported,
      unsupported.fields.map((field) => ({
        identity: field.identity,
        signatureHash: field.signatureHash,
        status: 'compiler-managed-output',
        reason: 'x',
        guideRefs: ['guide.md'],
        testRefs: ['field.test.ts'],
      })),
      files,
    );
    expect(
      report.errors.filter((error) => error.includes('requires unsupported decision')),
    ).toHaveLength(2);
  });

  it('inventories exported object-alias members and unsupported exported declaration forms', () => {
    const inventory = inventoryCompiledFields(
      `export type Shape = { label: string } | { count?: number };\nexport class PublicClass { field = ''; method() {} private hidden = '' }\nexport enum PublicEnum { One, Two }\nexport function publicFunction() {}\nexport { Shape };\nexport namespace PublicNamespace { export interface Nested { value: string } }`,
    );
    expect(inventory.fields.map((field) => field.identity)).toEqual(
      expect.arrayContaining([
        'Shape.[declaration]',
        'Shape[union:0].label',
        'Shape[union:1].count',
        'PublicClass.field',
        'PublicClass.[unsupported:MethodDeclaration:1]',
        'PublicEnum.[unsupported:enum-member:0]',
        'PublicEnum.[unsupported:enum-member:1]',
        'publicFunction.[unsupported:FunctionDeclaration]',
        '[export:4].[unsupported:re-export]',
        'PublicNamespace.[unsupported:namespace]',
      ]),
    );
    expect(inventory.declarations.map((entry) => entry.kind)).toEqual(
      expect.arrayContaining([
        'type-alias',
        'ClassDeclaration',
        'EnumDeclaration',
        'FunctionDeclaration',
        're-export',
        'namespace',
      ]),
    );
  });

  it('rejects malformed decisions and unknown statuses without throwing or reviewing fields', () => {
    const draft = decisions() as unknown as FieldDecision[];
    const malformed = draft.map((decision) =>
      decision.identity === 'Box.value'
        ? {
            ...decision,
            status: 'reviewed' as unknown as FieldDecision['status'],
            signatureHash: 'bad',
            testRefs: 'field.test.ts' as unknown as string[],
          }
        : decision,
    );
    const report = checkCompiledFieldCoverage(baseline, baseline, malformed, files);
    expect(report.unreviewedFields).toContain('Box.value');
    expect(report.errors.some((error) => error.includes('unknown decision status'))).toBe(true);
    expect(report.errors.some((error) => error.includes('SHA-256 hex digest'))).toBe(true);
    expect(report.errors.some((error) => error.includes('testRefs must be an array'))).toBe(true);
  });

  it('reports non-array decision input without throwing', () => {
    const result = checkCompiledFieldCoverage(
      baseline,
      baseline,
      null as unknown as FieldDecision[],
      files,
    );
    expect(result.errors).toContain('decisions must be an array');
    expect(result.unreviewedFields).toHaveLength(baseline.fields.length);
  });

  it('rejects a reference whose resolved symlink target is outside the repository', () => {
    const root = 'N:\\fixture\\repo';
    const resolved = resolveRepoReference(
      root,
      'guide.md',
      (absolute) => (absolute === root ? root : 'N:\\outside\\guide.md'),
      () => true,
    );
    expect(resolved).toBeUndefined();
  });

  it('accepts current font license metadata decisions with guide and test references', () => {
    const actual = inventoryCompiledFields(
      fs.readFileSync('packages/ograf-types/src/descriptor.ts', 'utf8'),
    );
    const font = {
      declarations: actual.declarations.filter((entry) => entry.owner === 'CompiledFontResource'),
      fields: actual.fields.filter(
        (field) =>
          field.owner === 'CompiledFontResource' &&
          ['licenseSource', 'licenseName'].includes(field.member),
      ),
    };
    const fontDecisions = font.fields.map((field) => ({
      identity: field.identity,
      signatureHash: field.signatureHash,
      status: 'compiler-managed-output' as const,
      reason:
        'Emitted from font asset metadata during compile/export and restored during import; not a creative authoring control.',
      guideRefs: ['design-kit/ASSETS_AND_MEDIA_GUIDE.md'],
      testRefs: [
        'apps/editor/src/state/importOgraf.test.ts',
        'packages/ograf-runtime/src/documentFonts.test.ts',
      ],
    }));
    expect(font.fields.map((field) => field.identity)).toEqual([
      'CompiledFontResource.licenseSource',
      'CompiledFontResource.licenseName',
    ]);
    expect(
      checkCompiledFieldCoverage(font, font, fontDecisions, [
        'design-kit/ASSETS_AND_MEDIA_GUIDE.md',
        ...fontDecisions.flatMap((d) => d.testRefs),
      ]).errors,
    ).toEqual([]);
  });
});

describe('field inventory failure boundaries', () => {
  it('rejects a partial syntax tree', () => {
    expect(() => inventoryCompiledFields('export interface Broken { value:')).toThrow(/parse/i);
  });
  it('does not collapse two exported variable declarations', () => {
    const original = inventoryCompiledFields('export const A = 1; export const B = 2;');
    const changed = inventoryCompiledFields('export const A = 3; export const B = 2;');
    expect(new Set(original.declarations.map((x) => x.owner)).size).toBe(2);
    const result = checkCompiledFieldCoverage(changed, original, decisions(original), files);
    expect(result.errors.some((x) => x.startsWith('changed source declaration:'))).toBe(true);
  });
});
