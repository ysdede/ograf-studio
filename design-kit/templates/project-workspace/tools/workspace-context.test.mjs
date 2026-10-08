import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { required, resolveContext, inspectFiles, bootstrap } from './workspace-context.mjs';
function fixture() {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'ograf relocation '));
  const root = path.join(temp, 'projects space');
  const source = path.join(temp, 'Studio copy');
  fs.mkdirSync(root);
  fs.mkdirSync(source);
  for (const rel of Object.values(required)) {
    const f = path.join(source, rel);
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, 'fixture');
  }
  const skill = fs.readFileSync(path.join(source, required.skill));
  fs.writeFileSync(
    path.join(source, required.sourceLock),
    JSON.stringify({
      studioVersion: 'test',
      sourceDigest: 'baseline',
      sources: [{ file: required.skill, sha256: createHash('sha256').update(skill).digest('hex') }],
    }),
  );
  fs.mkdirSync(path.join(source, 'node_modules/tsx'), { recursive: true });
  fs.writeFileSync(path.join(source, 'node_modules/tsx/package.json'), '{}');
  fs.writeFileSync(
    path.join(root, 'ograf-projects.json'),
    JSON.stringify({ studioSource: '../Studio copy', expectedSourceDigest: 'baseline' }),
  );
  return {
    temp,
    root,
    source,
    clean() {
      fs.rmSync(temp, { recursive: true, force: true });
    },
  };
}
test('relative sibling bindings survive moving both folders with spaces', () => {
  const f = fixture();
  try {
    assert.equal(resolveContext(f.root, { env: {} }).studioSource, f.source);
    const moved = f.temp + ' moved';
    fs.renameSync(f.temp, moved);
    f.temp = moved;
    f.clean = () => fs.rmSync(moved, { recursive: true, force: true });
    const ctx = resolveContext(path.join(moved, 'projects space'), { env: {} });
    assert.equal(inspectFiles(ctx).status, 'FILES_READY');
  } finally {
    f.clean();
  }
});
test('explicit invalid environment binding fails rather than silently using default', () => {
  const f = fixture();
  try {
    assert.throws(
      () => resolveContext(f.root, { env: { OGRAF_STUDIO_SOURCE: 'missing' } }),
      /missing/i,
    );
  } finally {
    f.clean();
  }
});
test('bootstrap writes local binding and physical context; source unchanged', () => {
  const f = fixture();
  try {
    bootstrap(f.root, f.source);
    assert.equal(resolveContext(f.root, { env: {} }).binding, 'local');
    assert.ok(
      fs.readFileSync(path.join(f.root, '.ograf/agent-context.md'), 'utf8').includes(f.source),
    );
    assert.equal(inspectFiles(resolveContext(f.root, { env: {} })).status, 'FILES_READY');
  } finally {
    f.clean();
  }
});
test('changed source bytes produce exact drift paths and block bootstrap', () => {
  const f = fixture();
  try {
    fs.writeFileSync(path.join(f.source, required.skill), 'changed');
    const result = inspectFiles(resolveContext(f.root, { env: {} }));
    assert.equal(result.status, 'REPAIR_REQUIRED');
    assert.equal(result.drift[0].path, required.skill);
    assert.throws(() => bootstrap(f.root, f.source), /not ready/);
    assert.equal(fs.existsSync(path.join(f.root, 'ograf-projects.local.json')), false);
  } finally {
    f.clean();
  }
});
test('missing customized guides and dependencies are detected', () => {
  const f = fixture();
  try {
    fs.unlinkSync(path.join(f.source, 'node_modules/tsx/package.json'));
    assert.equal(inspectFiles(resolveContext(f.root, { env: {} })).dependencyReady, false);
    fs.unlinkSync(path.join(f.source, required.skill));
    assert.throws(() => resolveContext(f.root, { env: {} }), /missing skill/);
  } finally {
    f.clean();
  }
});
