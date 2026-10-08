import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { describe, it, expect } from 'vitest';
import {
  buildPackage,
  call,
  connection,
  inspectPackage,
  kitDirectory,
  metricValue,
  repo,
  sourceIdentity,
} from './kit';
import { parseDesignPackage } from './schema';
import { checkElementValues } from './source-types';

async function example(name = 'lower-third') {
  return JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'examples', `${name}.design.json`), 'utf8'),
  );
}

describe('source-derived design kit', () => {
  it('identifies a source archive without inventing Git provenance', async () => {
    const identity = await sourceIdentity();
    expect(identity.sourceDigest).toMatch(/^[a-f0-9]{64}$/);
    expect(identity.sources.length).toBeGreaterThan(0);
    const hasGitMetadata = await fs.stat(path.join(repo, '.git')).then(
      () => true,
      () => false,
    );
    expect(identity.provenance).toBe(hasGitMetadata ? 'git-worktree' : 'source-directory');
    if (!hasGitMetadata) expect(identity.commit).toBeNull();
  });

  it('validates displayed slots and active counts after collection sorting and paging', async () => {
    const raw = await example('data-collection');
    const operation = raw.batches
      .flatMap((batch: any) => batch.operations)
      .find((op: any) => op.type === 'create_runtime_collection');
    Object.assign(operation, {
      itemKeyPath: ['label'],
      sortPath: ['value'],
      sortDirection: 'descending',
      pageSize: 2,
      page: 1,
    });
    raw.dataCases = [
      {
        name: 'Second page after sorting',
        payload: {
          rows: [
            { label: 'A', value: 5 },
            { label: 'B', value: 9 },
            { label: 'C', value: 7 },
          ],
        },
        expectedSchema: 'valid',
        bindings: [{ layer: 'row-value', itemIndex: 0, property: 'content', expected: '5' }],
        collections: [{ name: 'Score rows', activeItems: 1 }],
      },
    ];
    const pack = parseDesignPackage(raw);
    const conn = await connection();
    try {
      const built = await buildPackage(conn.client, pack);
      const report = await inspectPackage(conn.client, pack, built);
      expect(report.status).toBe('NUMERIC_AND_SCHEMA_PASS');
      expect(report.dataCases[0]!.bindings[0]!.actual).toBe('5');
      expect(report.dataCases[0]!.collections[0]!.actual).toBe(1);
      const wrong = structuredClone(pack);
      wrong.dataCases[0]!.collections![0]!.activeItems = 2;
      expect((await inspectPackage(conn.client, wrong, built)).status).toBe('FAIL');
      await call(conn.client, 'delete_session', { sessionId: built.sessionId, confirm: true });
    } finally {
      await conn.close();
    }
  }, 30000);

  it('uses the canonical MCP path for four complete examples', async () => {
    const conn = await connection();
    try {
      for (const name of [
        'lower-third',
        'multi-step-loop',
        'data-collection',
        'development-features',
      ]) {
        const pack = parseDesignPackage(await example(name));
        const built = await buildPackage(conn.client, pack);
        const report = await inspectPackage(conn.client, pack, built);
        expect(report.status).toBe('NUMERIC_AND_SCHEMA_PASS');
        expect(report.remainingGates.length).toBeGreaterThan(0);
        expect(report.evidence.runtime).toBe('pending');
        expect(report.evidence.visual).toBe('pending');
        if (name === 'development-features') {
          expect(report.dataCases[0]!.bindings[0]!.actual).toBe('#ff0000');
          expect(report.dataCases[0]!.bindings[1]!.actual).toBe('#225588');
          expect(report.dataCases[1]!.bindings[0]!.actual).toBe('#111111');
        }
        expect(report.dataCases.every((x) => x.pass)).toBe(true);
        if (name === 'multi-step-loop') expect(report.dataCases[0]?.bindings[0]?.actual).toBe('0');
        if (name === 'data-collection')
          expect(built.project.compositions[0].runtimeCollections).toHaveLength(1);
        const broken = structuredClone(pack);
        broken.checks[0]!.expected = 123456;
        const failure = await inspectPackage(conn.client, broken, built);
        expect(failure.status).toBe('FAIL');
        expect(failure.checks.some((x) => !x.pass)).toBe(true);
        const before = (await call(conn.client, 'get_project', { sessionId: built.sessionId }))
          .revision;
        await call(conn.client, 'apply_operations', {
          sessionId: built.sessionId,
          expectedRevision: before,
          mode: 'dry-run',
          operations: [{ type: 'set_composition', name: 'Should not persist' }],
        });
        expect(
          (await call(conn.client, 'get_project', { sessionId: built.sessionId })).revision,
        ).toBe(before);
        await call(conn.client, 'delete_session', { sessionId: built.sessionId, confirm: true });
      }
    } finally {
      await conn.close();
    }
  }, 60000);

  it('rejects unknown operation keys, excessive tolerance and invalid lifecycle cardinality', async () => {
    const raw = await example();
    raw.batches[0].operations[0].naem = 'Typo';
    expect(() => parseDesignPackage(raw)).toThrow(/Unsupported input key/);
    delete raw.batches[0].operations[0].naem;
    raw.checks[0].tolerance = 1e100;
    expect(() => parseDesignPackage(raw)).toThrow();
    raw.checks[0].tolerance = 0.001;
    raw.checks[0].metric = 'opacity';
    raw.checks[0].tolerance = 1;
    expect(() => parseDesignPackage(raw)).toThrow(/Normalized metrics/);
    raw.checks[0].metric = 'motionPathProgress';
    expect(() => parseDesignPackage(raw)).toThrow(/Normalized metrics/);
    raw.checks[0].tolerance = 0.001;
    raw.lifecycle.steps.push('Missing transition');
    expect(() => parseDesignPackage(raw)).toThrow(/N Steps require/);
  });

  it('rejects stale source, unresolved references and unsupported element properties', async () => {
    const conn = await connection();
    try {
      const raw = await example();
      raw.target.sourceDigest = '0'.repeat(64);
      await expect(buildPackage(conn.client, parseDesignPackage(raw))).rejects.toThrow(
        /target differs/,
      );
      const typo = await example();
      typo.batches[1].operations.find((x: any) => x.kind === 'text').element.fontSzie = 54;
      await expect(buildPackage(conn.client, parseDesignPackage(typo))).rejects.toThrow(
        /Unsupported text element property/,
      );
      const unknown = await example();
      unknown.batches[2].operations[0].layerIds[0] = '$layer:does-not-exist';
      await expect(buildPackage(conn.client, parseDesignPackage(unknown))).rejects.toThrow(
        /Unresolved design reference/,
      );
    } finally {
      await conn.close();
    }
  }, 60000);

  it('rejects invalid element values against source types, including nested paint', () => {
    expect(() =>
      checkElementValues(repo, [{ name: 'title', kind: 'text', properties: { fontSize: '56' } }]),
    ).toThrow(/Invalid numeric/);
    expect(() =>
      checkElementValues(repo, [
        { name: 'title', kind: 'text', properties: { fontWeight: 'heavy' } },
      ]),
    ).toThrow(/Invalid numeric/);
    expect(() =>
      checkElementValues(repo, [{ name: 'title', kind: 'text', properties: { fontSize: null } }]),
    ).toThrow(/Invalid numeric/);
    expect(() =>
      checkElementValues(repo, [
        { name: 'title', kind: 'text', properties: { verticalAlign: 'centred' } },
      ]),
    ).toThrow(/type mismatch/);
    expect(() =>
      checkElementValues(repo, [
        {
          name: 'panel',
          kind: 'rectangle',
          properties: { fill: { type: 'linear', angle: 'bad', stops: [] } },
        },
      ]),
    ).toThrow(/type mismatch/);
  }, 30000);

  it('rejects unknown metrics instead of treating them as zero', () => {
    expect(() =>
      metricValue({ name: 'title', element: {} }, { bounds: {}, properties: {} }, 'fontSzie'),
    ).toThrow(/Unknown\/non-numeric/);
    expect(
      metricValue({ name: 'title', element: {} }, { bounds: { x: 0 }, properties: {} }, 'x'),
    ).toBe(0);
    const rotated = {
      bounds: { x: 0, y: 0, width: 100, height: 50 },
      properties: { rotation: 90, opacity: 1, transformOriginX: 0.5, transformOriginY: 0.5 },
    };
    expect(metricValue({ name: 'rotated', element: {} }, rotated, 'aabb.width')).toBeCloseTo(50);
    expect(metricValue({ name: 'rotated', element: {} }, rotated, 'aabb.height')).toBeCloseTo(100);
  });

  it('fails compiled color defaults and contradictory canvas declarations', async () => {
    const raw = await example();
    raw.batches[0].operations.push({
      type: 'add_data_field',
      fieldType: 'color',
      key: 'accent',
      defaultValue: '#ABCDEF',
    });
    raw.batches.push({
      name: 'Conflicting frame rate',
      operations: [{ type: 'set_composition', frameRate: 50 }],
    });
    const conn = await connection();
    try {
      const pack = parseDesignPackage(raw);
      const built = await buildPackage(conn.client, pack);
      const report = await inspectPackage(conn.client, pack, built);
      expect(report.status).toBe('FAIL');
      expect(report.defaults.valid).toBe(false);
      expect(report.declarationErrors.some((message) => message.includes('frameRate'))).toBe(true);
    } finally {
      await conn.close();
    }
  }, 60000);

  it('imports checksummed assets and supports a zero-Step graphic without changing the editor', async () => {
    const raw = await example();
    const assetPath = 'design-kit/assets/example-mark.svg';
    raw.assets = [
      {
        key: 'mark',
        path: assetPath,
        sha256: createHash('sha256')
          .update(await fs.readFile(path.join(repo, assetPath)))
          .digest('hex'),
        licenseName: 'Original procedural example mark',
      },
    ];
    raw.domains.assetsMedia = {
      status: 'used',
      plan: 'Import the checksummed SVG mark.',
      acceptance: ['Verify native asset registration and unchanged editor session.'],
    };
    raw.batches.push({
      name: 'Asset use',
      operations: [
        {
          type: 'add_layer',
          kind: 'image',
          name: 'mark',
          transform: { x: 1100, y: 850, width: 24, height: 24 },
          element: { src: '$asset:mark' },
        },
      ],
    });
    raw.lifecycle = { steps: [], transitions: [{ durationFrames: 46, easing: 'linear' }] };
    const conn = await connection();
    try {
      const pack = parseDesignPackage(raw);
      const before = await call(conn.client, 'get_project', { sessionId: 'editor' });
      const built = await buildPackage(conn.client, pack);
      expect(built.project.compositions[0].assets).toHaveLength(1);
      expect(
        built.project.compositions[0].layers.find((x: any) => x.name === 'mark').element.src,
      ).toMatch(/^asset:/);
      expect((await inspectPackage(conn.client, pack, built)).status).toBe(
        'NUMERIC_AND_SCHEMA_PASS',
      );
      expect((await call(conn.client, 'get_project', { sessionId: 'editor' })).project).toEqual(
        before.project,
      );
      raw.assets[0].sha256 = '0'.repeat(64);
      await expect(buildPackage(conn.client, parseDesignPackage(raw))).rejects.toThrow(
        /checksum mismatch/,
      );
    } finally {
      await conn.close();
    }
  }, 60000);
});
