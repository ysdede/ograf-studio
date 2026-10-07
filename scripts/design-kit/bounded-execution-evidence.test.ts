import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  REVIEWED_EVIDENCE_OVERLAY,
  validateEvidenceMatrix,
  renderEvidenceMatrixMarkdown,
  type NativeInventory,
} from './evidence-matrix';
const hash = (s: string) => createHash('sha256').update(s).digest('hex');
function fixture(ids?: string[], changes: Record<string, unknown> = {}) {
  const overlay = structuredClone(REVIEWED_EVIDENCE_OVERLAY);
  const family = overlay.decisions[0]!;
  const slice = ids ?? [family.capabilities[0]!];
  const subject = 'observed runtime bytes';
  const record = JSON.stringify({
    format: 'ograf-evidence-run/v1',
    sourceDigest: 'current',
    capabilityIds: slice,
    stage: 'runtime',
    status: 'verified',
    executedAt: '2026-10-03T08:30:00Z',
    action: 'review bounded runtime assertion',
    subject: { path: 'evidence/runtime.json', sha256: hash(subject), role: 'runtime-output' },
    ...changes,
  });
  const ref = { path: 'evidence/run.json', sha256: hash(record) };
  const stage = family.stages.runtime as typeof family.stages.runtime & {
    boundedExecutions: Array<{
      capabilityIds: string[];
      status: 'verified';
      executionRecord: typeof ref;
    }>;
  };
  stage.boundedExecutions = [{ capabilityIds: slice, status: 'verified', executionRecord: ref }];
  const inventory: NativeInventory = {
    sourceIdentity: { commit: null, studioVersion: '0.22.0', sourceDigest: 'current' },
    operations: [...new Set(overlay.decisions.flatMap((d) => d.capabilities))].map((type) => ({
      type,
    })),
    elementTypes: [],
    elementProperties: {},
    fieldTypes: [],
    featureNames: [],
  };
  const files = [
    ...new Set(
      overlay.decisions
        .flatMap((d) => [...d.references, ...Object.values(d.stages).flatMap((s) => s.refs)])
        .map((r) => r.path),
    ),
    ref.path,
    'evidence/runtime.json',
  ];
  const run = (reviewed = [hash(record)], bytes = subject) =>
    validateEvidenceMatrix(
      overlay,
      inventory,
      files,
      (p) => (p === ref.path ? record : bytes),
      reviewed,
    ).filter((e) => e.includes('.runtime'));
  return { overlay, family, stage, slice, ref, run, inventory };
}
describe('bounded execution evidence', () => {
  it('accepts reviewed subset without promoting family status and reports exact slice', () => {
    const f = fixture();
    expect(f.run()).toEqual([]);
    expect(f.stage.status).toBe('unverified');
    const markdown = renderEvidenceMatrixMarkdown({
      sourceIdentity: f.inventory.sourceIdentity,
      scopeNote: 'test',
      domains: [
        { ...f.family, operationInventory: [], gaps: { guide: [], example: [], test: [] } },
      ],
      nativeInventory: {
        operations: [],
        elementTypes: [],
        fieldTypes: [],
        featureNames: [],
        elementProperties: {},
      },
      drift: { missingDecisions: [], staleDecisions: [] },
    });
    expect(markdown).toContain('Bounded verified');
    expect(markdown).toContain(f.slice[0]);
    expect(markdown).toContain(f.ref.path);
    expect(markdown).toContain('| runtime | unverified |');
  });
  it.each([[], ['add_layer', 'add_layer'], ['foreign_capability']].map((ids) => ({ ids })))(
    'rejects empty duplicate or foreign slice $ids',
    ({ ids }) => {
      expect(fixture(ids).run().length).toBeGreaterThan(0);
    },
  );
  it.each([
    { sourceDigest: 'historical' },
    { capabilityIds: ['other'] },
    { stage: 'editor' },
    { status: 'source-tested' },
    { subject: { path: '../outside', sha256: 'bad', role: 'runtime-output' } },
  ])('retains record checks %j', (changes) => {
    expect(fixture(undefined, changes).run().length).toBeGreaterThan(0);
  });
  it('rejects unreviewed records and changed subject bytes', () => {
    const f = fixture();
    expect(f.run([]).length).toBeGreaterThan(0);
    expect(f.run(undefined, 'changed').length).toBeGreaterThan(0);
  });
  it('rejects malformed wrapper status and collection', () => {
    const f = fixture();
    (f.stage.boundedExecutions[0] as unknown as Record<string, unknown>).status = 'unverified';
    expect(f.run().some((e) => e.includes('status must'))).toBe(true);
    (f.stage as unknown as Record<string, unknown>).boundedExecutions = {};
    expect(f.run().some((e) => e.includes('must be an array'))).toBe(true);
  });
  it('does not allow subset record to promote whole family', () => {
    const f = fixture();
    f.stage.status = 'verified';
    f.stage.executionRecord = f.ref;
    expect(f.run().some((e) => e.includes('exactly match'))).toBe(true);
  });
});
