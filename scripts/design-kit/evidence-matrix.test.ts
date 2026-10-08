import { describe, expect, it } from 'vitest';
import { createHash } from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {
  generateEvidenceMatrix,
  inventoryFromGenerated,
  overlayFromDecisionFile,
  REVIEWED_EVIDENCE_OVERLAY,
  validateEvidenceMatrix,
  type NativeInventory,
} from './evidence-matrix';

const inventory: NativeInventory = {
  sourceIdentity: { commit: 'abc123', sourceDigest: 'digest', studioVersion: '0.22.0' },
  operations: [
    ...new Set(
      REVIEWED_EVIDENCE_OVERLAY.decisions
        .flatMap((decision) => decision.capabilities)
        .concat('new_native_op'),
    ),
  ].map((type) => ({ type })),
  elementTypes: ['rectangle'],
  elementProperties: { rectangle: [{ name: 'width', type: 'number' }] },
  fieldTypes: ['text'],
  featureNames: ['tiling'],
};
const files = [
  'packages/scene-model/src/types.ts',
  'packages/agent-tools/src/schemas.ts',
  'packages/scene-model/src/safeAreas.test.ts',
  'packages/scene-model/src/semanticRecipes.test.ts',
  'packages/scene-model/src/richText.test.ts',
  'packages/scene-model/src/effectStack.test.ts',
  'packages/scene-model/src/designSystem.test.ts',
  'packages/scene-model/src/projectSource.test.ts',
  'packages/scene-model/src/components.test.ts',
  'packages/scene-model/src/layerAnimation.test.ts',
  'packages/scene-model/src/visualRules.test.ts',
  'packages/scene-model/src/mediaCue.test.ts',
  'packages/scene-model/src/masking.test.ts',
  'packages/scene-model/src/playoutCompatibility.test.ts',
  'design-kit/README.md',
  'design-kit/examples/lower-third.design.json',
  'packages/scene-model/src/safeAreas.ts',
];

describe('source-derived evidence matrix', () => {
  it('keeps source references rooted at Studio while indexing project monorepo workspace names as candidates', async () => {
    const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-evidence-source-'));
    const projectsRoot = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-evidence-projects-'));
    try {
      await fs.mkdir(path.join(root, 'design-kit'), { recursive: true });
      await fs.writeFile(
        path.join(root, 'design-kit/REPETITION_AND_LAYOUT_GUIDE.md'),
        '### repeatedData\n',
      );
      const candidate = path.join(projectsRoot, 'design-workspaces', 'collection-scoreboard');
      await fs.mkdir(candidate, { recursive: true });
      const family = generateEvidenceMatrix({
        root,
        projectsRoot,
        inventory,
        repositoryFiles: files,
      }).json.domains.find((domain) => domain.domain === 'repeatedData')!;
      expect(family.gaps.example).toEqual([]);
      expect(family.stages!.runtime.status).toBe('unverified');
    } finally {
      await fs.rm(root, { recursive: true, force: true });
      await fs.rm(projectsRoot, { recursive: true, force: true });
    }
  });

  it('finds the repetition guide, scenario and test without promoting runtime evidence', () => {
    const family = generateEvidenceMatrix({
      root: path.resolve(import.meta.dirname, '../..'),
      inventory,
      repositoryFiles: [
        ...files,
        'design-kit/REPETITION_AND_LAYOUT_GUIDE.md',
        'design-kit/templates/repetition-layout-scenario.template.json',
        'scripts/design-kit/repetition-layout.test.ts',
      ],
    }).json.domains.find((domain) => domain.domain === 'repeatedData')!;
    expect(family.gaps.guide).toEqual([]);
    expect(family.gaps.example).toEqual([]);
    expect(family.stages!.runtime.status).toBe('unverified');
  });

  it('indexes native scenario templates as candidates while keeping field cards distinct', () => {
    const run = (extra: string[]) =>
      generateEvidenceMatrix({
        root: '.',
        inventory,
        repositoryFiles: [...files, ...extra],
      }).json.domains.find((family) => family.domain === 'assetsMedia')!;
    expect(
      run(['design-kit/templates/assets-media-fields.template.json']).gaps.example,
    ).toHaveLength(1);
    const scenario = run(['design-kit/templates/assets-media-scenario.template.json']);
    expect(scenario.gaps.example).toEqual([]);
    expect(scenario.stages!.runtime.status).toBe('unverified');
    expect(scenario.stages!.mcp.status).toBe('schema-exposed');
  });

  it('joins generated feature, capabilities and source-type inventories', () => {
    const joined = inventoryFromGenerated(
      {
        sourceDigest: 'digest',
        studioVersion: '0.22.0',
        operations: [
          {
            type: 'add_layer',
            domain: 'elements',
            required: ['type'],
            inputKeys: ['type', 'kind'],
          },
        ],
        elementTypes: ['rectangle'],
        fieldTypes: ['text'],
      },
      { tiling: {}, mediaCues: {} },
      { elementFields: { rectangle: [{ name: 'width', type: 'number' }] } },
      inventory.sourceIdentity,
    );
    expect(joined.operations[0]!.domain).toBe('elements');
    expect(joined.elementProperties.rectangle![0]!.name).toBe('width');
    expect(joined.featureNames).toEqual(['tiling', 'mediaCues']);
  });

  it('loads the reviewed domain decisions while refusing unproved status escalation', () => {
    const file: any = {
      formatVersion: 1,
      stages: {
        source: { status: 'source-backed' },
        mcp: { status: 'schema-exposed' },
        editor: { status: 'unverified' },
        persistence: { status: 'unverified' },
        compileExport: { status: 'unverified' },
        runtime: { status: 'unverified' },
        reimport: { status: 'unverified' },
      },
      domains: REVIEWED_EVIDENCE_OVERLAY.decisions.map((decision) => ({
        domain: decision.domain,
        capabilities: decision.capabilities,
        sourceTest: decision.references.find((ref) => ref.kind === 'test')!.path,
      })),
    };
    expect(overlayFromDecisionFile(file).decisions).toHaveLength(12);
    file.stages.runtime.status = 'verified';
    expect(() => overlayFromDecisionFile(file)).toThrow(/must remain unverified/);
    file.stages.runtime.status = 'unverified';
    file.domains.push({ ...file.domains[0] });
    expect(() => overlayFromDecisionFile(file)).toThrow(/exactly once, with no duplicate rows/);
  });

  it('rejects a generated index from a different source identity', () => {
    expect(() =>
      inventoryFromGenerated(
        {
          sourceDigest: 'old-digest',
          studioVersion: '0.22.0',
          operations: [],
          elementTypes: [],
          fieldTypes: [],
        },
        {},
        { elementFields: {} },
        inventory.sourceIdentity,
      ),
    ).toThrow(/sourceDigest mismatch/);
    expect(() =>
      inventoryFromGenerated(
        {
          sourceDigest: 'digest',
          studioVersion: '0.21.0',
          operations: [],
          elementTypes: [],
          fieldTypes: [],
        },
        {},
        { elementFields: {} },
        inventory.sourceIdentity,
      ),
    ).toThrow(/studioVersion mismatch/);
  });

  it('rejects optional identity metadata drift in capabilities or source-types artifacts', () => {
    expect(() =>
      inventoryFromGenerated(
        {
          sourceDigest: 'digest',
          studioVersion: '0.22.0',
          operations: [],
          elementTypes: [],
          fieldTypes: [],
        },
        { sourceDigest: 'stale', tiling: {} },
        { elementFields: {} },
        inventory.sourceIdentity,
      ),
    ).toThrow(/capabilities sourceDigest mismatch/);
    expect(() =>
      inventoryFromGenerated(
        {
          sourceDigest: 'digest',
          studioVersion: '0.22.0',
          operations: [],
          elementTypes: [],
          fieldTypes: [],
        },
        {},
        { studioVersion: '0.21.0', elementFields: {} },
        inventory.sourceIdentity,
      ),
    ).toThrow(/source-types studioVersion mismatch/);
  });

  it('reports newly discovered operations without hiding them as unsupported', () => {
    const { json } = generateEvidenceMatrix({ root: '.', inventory, repositoryFiles: files });
    expect(json.drift.missingDecisions).toContain('new_native_op');
    expect(
      json.nativeInventory.operations.some((operation: any) => operation.type === 'new_native_op'),
    ).toBe(true);
  });

  it('rejects stale capability decisions and missing evidence references', () => {
    const overlay = structuredClone(REVIEWED_EVIDENCE_OVERLAY);
    overlay.decisions[0]!.capabilities.push('removed_operation');
    overlay.decisions[0]!.references.push({ path: 'gone/source.ts', kind: 'source' });
    const errors = validateEvidenceMatrix(overlay, inventory, files);
    expect(errors.some((error) => error.includes('stale capability removed_operation'))).toBe(true);
    expect(
      errors.some((error) => error.includes('missing evidence reference gone/source.ts')),
    ).toBe(true);
  });

  it('does not accept source-test references as runtime proof', () => {
    const overlay = structuredClone(REVIEWED_EVIDENCE_OVERLAY);
    overlay.decisions[0]!.stages.runtime = {
      status: 'verified',
      refs: [{ path: 'packages/scene-model/src/safeAreas.test.ts', kind: 'test' }],
      note: 'deliberately invalid',
    };
    expect(
      validateEvidenceMatrix(overlay, inventory, files).some((error) =>
        error.includes('runtime: verified requires a hashed structured execution record'),
      ),
    ).toBe(true);
  });

  it('rejects browser labels on source text and test-file references without an executed test record', () => {
    const overlay = structuredClone(REVIEWED_EVIDENCE_OVERLAY);
    overlay.decisions[0]!.stages.runtime = {
      status: 'verified',
      refs: [{ path: 'packages/scene-model/src/types.ts', kind: 'browser' }],
      note: 'deliberately false browser claim',
    };
    overlay.decisions[1]!.stages.source = {
      status: 'source-tested',
      refs: [{ path: 'packages/scene-model/src/semanticRecipes.test.ts', kind: 'test' }],
      note: 'file exists but was not run',
    };
    const errors = validateEvidenceMatrix(overlay, inventory, files);
    expect(
      errors.some((error) =>
        error.includes('runtime: verified requires a hashed structured execution record'),
      ),
    ).toBe(true);
    expect(
      errors.some((error) =>
        error.includes('source: source-tested requires a hashed structured execution record'),
      ),
    ).toBe(true);
  });

  it('rejects execution records tied to a different source digest', () => {
    const proofText = JSON.stringify({
      format: 'ograf-evidence-run/v1',
      sourceDigest: 'stale',
      capabilityIds: ['add_layer'],
      stage: 'runtime',
      status: 'verified',
      executedAt: '2026-10-01T00:00:00Z',
      action: 'capture runtime frame',
      subject: { path: 'runtime.png', sha256: 'irrelevant', role: 'runtime-output' },
    });
    const proofHash = createHash('sha256').update(proofText, 'utf8').digest('hex');
    const overlay = structuredClone(REVIEWED_EVIDENCE_OVERLAY);
    overlay.decisions[0]!.stages.runtime = {
      status: 'verified',
      refs: [],
      note: 'wrong source regression',
      executionRecord: { path: 'evidence/run.json', sha256: proofHash },
    };
    const errors = validateEvidenceMatrix(
      overlay,
      inventory,
      [...files, 'evidence/run.json', 'runtime.png'],
      (p) => (p === 'evidence/run.json' ? proofText : 'pixels'),
      [proofHash],
    );
    expect(
      errors.some((error) =>
        error.includes('runtime: execution record belongs to a different sourceDigest'),
      ),
    ).toBe(true);
  });

  it('accepts a matching hashed runtime record and artifact, not merely a label', () => {
    const subject = 'frame bytes';
    const subjectHash = createHash('sha256').update(subject, 'utf8').digest('hex');
    const capabilityIds = REVIEWED_EVIDENCE_OVERLAY.decisions[0]!.capabilities;
    const proofText = JSON.stringify({
      format: 'ograf-evidence-run/v1',
      sourceDigest: 'digest',
      capabilityIds,
      stage: 'runtime',
      status: 'verified',
      executedAt: '2026-10-01T00:00:00Z',
      action: 'capture runtime frame at hold',
      subject: { path: 'evidence/hold.png', sha256: subjectHash, role: 'runtime-output' },
    });
    const proofHash = createHash('sha256').update(proofText, 'utf8').digest('hex');
    const overlay = structuredClone(REVIEWED_EVIDENCE_OVERLAY);
    overlay.decisions[0]!.stages.runtime = {
      status: 'verified',
      refs: [],
      note: 'matched structured evidence',
      executionRecord: { path: 'evidence/run.json', sha256: proofHash },
    };
    const errors = validateEvidenceMatrix(
      overlay,
      inventory,
      [...files, 'evidence/run.json', 'evidence/hold.png'],
      (file) => (file === 'evidence/run.json' ? proofText : subject),
      [proofHash],
    );
    expect(errors.filter((error) => error.includes('runtime:'))).toEqual([]);
  });

  it('rejects unreviewed fabricated records by default and invalidates changed bytes or hash review', () => {
    const subject = 'captured frame';
    const subjectHash = createHash('sha256').update(subject, 'utf8').digest('hex');
    const makeRecord = (action: string) =>
      JSON.stringify({
        format: 'ograf-evidence-run/v1',
        sourceDigest: 'digest',
        capabilityIds: REVIEWED_EVIDENCE_OVERLAY.decisions[0]!.capabilities,
        stage: 'runtime',
        status: 'verified',
        executedAt: '2026-10-01T00:00:00Z',
        action,
        subject: { path: 'evidence/frame.png', sha256: subjectHash, role: 'runtime-output' },
      });
    const original = makeRecord('capture frame');
    const reviewedHash = createHash('sha256').update(original, 'utf8').digest('hex');
    const overlay = structuredClone(REVIEWED_EVIDENCE_OVERLAY);
    overlay.decisions[0]!.stages.runtime = {
      status: 'verified',
      refs: [],
      note: 'structurally valid but unreviewed',
      executionRecord: { path: 'evidence/run.json', sha256: reviewedHash },
    };
    const evidenceFiles = [...files, 'evidence/run.json', 'evidence/frame.png'];
    const reader = (record: string) => (file: string) =>
      file === 'evidence/run.json' ? record : subject;
    const unreviewed = validateEvidenceMatrix(overlay, inventory, evidenceFiles, reader(original));
    expect(unreviewed.some((error) => error.includes('not in reviewedExecutionRecordHashes'))).toBe(
      true,
    );
    expect(
      validateEvidenceMatrix(overlay, inventory, evidenceFiles, reader(original), [
        reviewedHash,
      ]).filter((error) => error.includes('runtime:')),
    ).toEqual([]);
    const modified = makeRecord('changed after review');
    const modifiedHash = createHash('sha256').update(modified, 'utf8').digest('hex');
    const staleReference = validateEvidenceMatrix(
      overlay,
      inventory,
      evidenceFiles,
      reader(modified),
      [reviewedHash],
    );
    expect(staleReference.some((error) => error.includes('execution record hash mismatch'))).toBe(
      true,
    );
    overlay.decisions[0]!.stages.runtime.executionRecord!.sha256 = modifiedHash;
    const changedRecord = validateEvidenceMatrix(
      overlay,
      inventory,
      evidenceFiles,
      reader(modified),
      [reviewedHash],
    );
    expect(
      changedRecord.some((error) => error.includes('not in reviewedExecutionRecordHashes')),
    ).toBe(true);
  });
});
