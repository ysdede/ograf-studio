import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, it } from 'node:test';
import {
  compareSchemaClosure,
  createSchemaProvenanceLock,
  verifyOfflineSchemaLock,
} from './standard-provenance.ts';

const EBU = 'https://ograf.ebu.io/v1/specification/json-schemas/';
const roots: string[] = [];
function temp(): string {
  const root = mkdtempSync(join(tmpdir(), 'ograf-schema-provenance-'));
  roots.push(root);
  return root;
}
function writeJson(root: string, file: string, value: unknown): void {
  const full = join(root, file);
  mkdirSync(join(full, '..'), { recursive: true });
  writeFileSync(full, JSON.stringify(value, null, 2) + '\n');
}
function makeSchemas(root: string, extraRef?: string) {
  const upstream = join(root, 'upstream');
  const schemaRoot = join(upstream, 'v1', 'specification', 'json-schemas');
  const local = join(root, 'local');
  const docs = [
    {
      source: 'graphics/schema.json',
      local: 'graphics-schema.json',
      value: {
        $id: EBU + 'graphics/schema.json',
        type: 'object',
        properties: { $schema: { const: EBU + 'graphics/schema.json' } },
        $ref: EBU + 'lib/action.json#/properties/schema',
      },
    },
    {
      source: 'lib/action.json',
      local: 'action.json',
      value: {
        $id: EBU + 'lib/action.json',
        type: 'object',
        properties: { schema: { $ref: EBU + 'gdd/object.json' } },
      },
    },
    {
      source: 'gdd/object.json',
      local: 'gdd-object.json',
      value: {
        $id: EBU + 'gdd/object.json',
        type: 'object',
        properties: { type: { $ref: EBU + 'gdd/basic-types.json#/$defs/scalar' } },
      },
    },
    {
      source: 'gdd/basic-types.json',
      local: 'gdd-basic-types.json',
      value: {
        $id: EBU + 'gdd/basic-types.json',
        $defs: { scalar: { type: 'string' } },
      },
    },
  ];
  for (const doc of docs) {
    const value =
      doc.source === 'graphics/schema.json' && extraRef
        ? { ...doc.value, unexpected: { $ref: extraRef } }
        : doc.value;
    writeJson(schemaRoot, doc.source, value);
    writeJson(local, doc.local, value);
  }
  return { upstream, local, commit: initGit(upstream) };
}
function initGit(root: string): string {
  execFileSync('git', ['-C', root, 'init', '-q']);
  execFileSync('git', ['-C', root, 'add', '--all']);
  execFileSync('git', [
    '-C',
    root,
    '-c',
    'user.name=OGraf Test',
    '-c',
    'user.email=ograf-test@example.invalid',
    'commit',
    '-qm',
    'seed',
  ]);
  return execFileSync('git', ['-C', root, 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}
afterEach(() => {
  while (roots.length) rmSync(roots.pop()!, { recursive: true, force: true });
});

describe('OGraf schema provenance', () => {
  it('walks closure refs and validates JSON Pointer fragments', () => {
    const { local, upstream } = makeSchemas(temp());
    const result = compareSchemaClosure({ localSchemasPath: local, upstreamCheckout: upstream });
    assert.equal(result.files.length, 4);
    assert.equal(result.closureRefs.length, 3);
    assert.deepEqual(result.unresolvedRefs, []);
    assert.equal(result.allSemanticEqual, true);
  });

  it('separates formatting/key-order differences from semantic differences', () => {
    const { local, upstream } = makeSchemas(temp());
    const file = join(local, 'graphics-schema.json');
    const parsed = JSON.parse(readFileSync(file, 'utf8'));
    writeFileSync(file, JSON.stringify(parsed, null, 4) + '\n');
    const result = compareSchemaClosure({ localSchemasPath: local, upstreamCheckout: upstream });
    const rootResult = result.files.find((entry) => entry.localPath === 'graphics-schema.json');
    assert.equal(rootResult?.byteEqual, false);
    assert.equal(rootResult?.semanticEqual, true);
    assert.equal(result.canonicalClosureSha256, result.upstreamCanonicalClosureSha256);
  });

  it('detects semantic changes and rejects mutated local schemas with the offline lock', () => {
    const { local, upstream } = makeSchemas(temp());
    const initial = compareSchemaClosure({ localSchemasPath: local, upstreamCheckout: upstream });
    const lock = createSchemaProvenanceLock(initial, '2026-10-01');
    assert.equal(verifyOfflineSchemaLock(local, lock).valid, true);
    const file = join(local, 'gdd-basic-types.json');
    const changed = JSON.parse(readFileSync(file, 'utf8'));
    changed.$defs.scalar.type = 'number';
    writeJson(local, 'gdd-basic-types.json', changed);
    assert.equal(
      compareSchemaClosure({ localSchemasPath: local, upstreamCheckout: upstream })
        .allSemanticEqual,
      false,
    );
    assert.equal(verifyOfflineSchemaLock(local, lock).valid, false);
  });

  it('rejects missing closure files and unrecognized external references', () => {
    const absent = makeSchemas(temp(), EBU + 'gdd/absent.json');
    assert.throws(
      () =>
        compareSchemaClosure({ localSchemasPath: absent.local, upstreamCheckout: absent.upstream }),
      /Missing local schema for \$ref/,
    );
    const external = makeSchemas(temp(), 'https://unknown.example/schema.json');
    assert.throws(
      () =>
        compareSchemaClosure({
          localSchemasPath: external.local,
          upstreamCheckout: external.upstream,
        }),
      /Unrecognized external JSON Schema \$ref/,
    );
  });

  it('checks optional commit pin and clean checkout', () => {
    const { local, upstream, commit } = makeSchemas(temp());
    assert.throws(
      () =>
        compareSchemaClosure({
          localSchemasPath: local,
          upstreamCheckout: upstream,
          expectedUpstreamCommit: '0'.repeat(40),
        }),
      /Upstream commit mismatch/,
    );
    assert.equal(
      compareSchemaClosure({
        localSchemasPath: local,
        upstreamCheckout: upstream,
        expectedUpstreamCommit: commit,
      }).sourceCommit,
      commit,
    );
    writeFileSync(join(upstream, 'dirty.txt'), 'dirty\n');
    assert.throws(
      () =>
        compareSchemaClosure({
          localSchemasPath: local,
          upstreamCheckout: upstream,
          expectedUpstreamCommit: commit,
        }),
      /Pinned upstream checkout is dirty/,
    );
  });
});

it('rejects altered provenance claims and mismatched upstream definitions', () => {
  const { local, upstream } = makeSchemas(temp());
  const compared = compareSchemaClosure({ localSchemasPath: local, upstreamCheckout: upstream });
  const lock = createSchemaProvenanceLock(compared, '2026-10-01');
  const audit = { ...compared, accessedOn: '2026-10-01' };
  assert.equal(verifyOfflineSchemaLock(local, lock, 'graphics-schema.json', audit).valid, true);
  for (const [key, value] of [
    ['sourceCommit', 'f'.repeat(40)],
    ['accessedOn', '2026-10-02'],
    ['sourceRepo', 'https://example.invalid'],
  ] as const) {
    assert.equal(
      verifyOfflineSchemaLock(local, { ...lock, [key]: value }, 'graphics-schema.json', audit)
        .valid,
      false,
    );
  }
  assert.throws(
    () => createSchemaProvenanceLock({ ...compared, allSemanticEqual: false }, '2026-10-01'),
    /mismatched/,
  );
});
