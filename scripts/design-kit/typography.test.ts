import { describe, expect, it } from 'vitest';
import fs from 'node:fs/promises';
import path from 'node:path';
import { call, connection, kitDirectory } from './kit';
import { findFittedFontSize } from '../../packages/ograf-runtime/src/renderElement';

const scenario = JSON.parse(
  await fs.readFile(path.join(kitDirectory, 'templates/typography-scenario.template.json'), 'utf8'),
);
const floor = 30;
const boxFit = (naturalWidthAt40: number, naturalHeightAt40: number) => (fontSize: number) =>
  (naturalWidthAt40 * fontSize) / 40 <= 720 && (naturalHeightAt40 * fontSize) / 40 <= 56;

describe('current-development typography contract', () => {
  it('accepts rich runs, direction, language and grapheme animation through native MCP operations', async () => {
    const conn = await connection();
    const sessionId = `typography-contract-${crypto.randomUUID()}`;
    try {
      const created = await call(conn.client, 'create_project', {
        sessionId,
        name: 'Typography contract test',
      });
      const compositionId = created.project.mainCompositionId as string;
      expect(compositionId).toBeTruthy();

      const patch = scenario.positiveOperation.patch;
      await call(conn.client, 'apply_operations', {
        sessionId,
        expectedRevision: created.revision,
        operations: [
          ...scenario.setupOperations.map((op: any) => ({ ...op, compositionId })),
          { type: 'update_element', compositionId, layerName: 'Rich RTL headline', patch },
        ],
      });
      const valid = await call(conn.client, 'validate_project', { sessionId, detail: 'full' });
      expect(valid.validation.valid).toBe(true);
      expect(valid.validation.errors).toEqual([]);

      const snapshot = await call(conn.client, 'get_project', { sessionId, include: ['elements'] });
      const serialized = JSON.stringify(snapshot.project.compositions[0].layers[0].element);
      expect(serialized).toContain('Noto Sans Arabic');
      expect(serialized).toContain('"direction":"rtl"');
      expect(serialized).toContain('"language":"ar"');
      expect(serialized).toContain('"split":"grapheme"');
    } finally {
      await conn.close();
    }
  });

  it('reports invalid run concatenation, direction, language, and missing animation action via MCP validation', async () => {
    const conn = await connection();
    const sessionId = `typography-invalid-${crypto.randomUUID()}`;
    try {
      const created = await call(conn.client, 'create_project', { sessionId });
      const compositionId = created.project.mainCompositionId as string;
      await call(conn.client, 'apply_operations', {
        sessionId,
        expectedRevision: created.revision,
        operations: [
          { type: 'add_layer', compositionId, kind: 'text', name: 'Invalid test target' },
        ],
      });

      const invalidPatches = scenario.invalidCases;
      for (const testCase of invalidPatches) {
        const revision = await call(conn.client, 'get_project', { sessionId });
        const report = await call(conn.client, 'apply_operations', {
          sessionId,
          expectedRevision: revision.revision,
          mode: 'dry-run',
          operations: [{ ...testCase.operation, compositionId, layerName: 'Invalid test target' }],
        });
        expect(report.validation.valid, testCase.id).toBe(false);
        expect(report.validation.errors.join('\n'), testCase.id).toContain(
          testCase.expectValidationContains,
        );
        const retained = await call(conn.client, 'get_project', { sessionId });
        expect(retained.revision).toBe(revision.revision);
        expect(retained.project).toEqual(revision.project);
      }
    } finally {
      await conn.close();
    }
  });

  it('tests the native fitting search at readable-floor and failed-boundary metrics only', () => {
    const representative = findFittedFontSize({
      mode: 'shrink-to-fit',
      authoredFontSize: 40,
      minFontSize: floor,
      fits: boxFit(260.7, 42),
    });
    expect(representative.degenerate).toBe(false);
    expect(representative.fontSize).toBeCloseTo(40, 0);

    const turkish = findFittedFontSize({
      mode: 'shrink-to-fit',
      authoredFontSize: 40,
      minFontSize: floor,
      // Controlled envelope calibrated to the observed trial measure; not a font measurement.
      fits: boxFit(890, 52),
    });
    expect(turkish.degenerate).toBe(false);
    expect(turkish.fontSize).toBeGreaterThanOrEqual(floor);
    expect(turkish.fontSize).toBeCloseTo(32.3, 0);

    const wideBoundary = findFittedFontSize({
      mode: 'shrink-to-fit',
      authoredFontSize: 40,
      minFontSize: floor,
      // Reproduces ~1277px at floor using an explicit controlled width oracle.
      fits: boxFit(1702.7, 52),
    });
    expect(wideBoundary.fontSize).toBe(floor);
    expect(wideBoundary.degenerate).toBe(true);
  });
});
