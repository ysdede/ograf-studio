import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
test('the current projects clone can resolve its sibling Studio without a machine-specific override', () => {
  const env = { ...process.env };
  delete env.OGRAF_STUDIO_SOURCE;
  const result = spawnSync(process.execPath, [path.join(root, 'tools/ograf.mjs'), 'info'], {
    cwd: root,
    env,
    encoding: 'utf8',
  });
  assert.equal(result.status, 0, result.stderr);
  const info = JSON.parse(result.stdout);
  assert.equal(path.basename(info.studioSource), 'ograf-studio');
});
test('prepare validates a slug before creating files or starting services', () => {
  const result = spawnSync(
    process.execPath,
    [path.join(root, 'tools/ograf.mjs'), 'prepare', '../escape'],
    {
      cwd: root,
      env: { ...process.env, OGRAF_STUDIO_SOURCE: path.join(root, '../ograf-studio') },
      encoding: 'utf8',
    },
  );
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /simple lowercase|workspace name|project name/);
});
