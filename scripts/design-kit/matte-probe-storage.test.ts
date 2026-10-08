import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createExclusiveDirectory, writeExclusive } from './matte-probe-storage';

const roots: string[] = [];
async function temp() {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'ograf-matte-storage-'));
  roots.push(root);
  return root;
}
afterEach(async () => {
  const tempRoot = path.resolve(os.tmpdir());
  for (const root of roots.splice(0)) {
    const target = path.resolve(root);
    const relative = path.relative(tempRoot, target);
    if (
      relative.startsWith('..') ||
      path.isAbsolute(relative) ||
      !path.basename(target).startsWith('ograf-matte-storage-')
    )
      throw new Error('Refusing to remove a test directory outside the owned temporary prefix.');
    await fs.rm(target, { recursive: true, force: true });
  }
});

describe('realtime matte evidence storage', () => {
  it('reserves unique attempt and per-matte directories without reusing existing evidence', async () => {
    const root = await temp();
    const attempt = await createExclusiveDirectory(root, 'realtime-mattes-attempt-1');
    const matte = await createExclusiveDirectory(attempt, 'black');
    await fs.writeFile(path.join(matte, 'existing.png'), 'preserve');
    await expect(createExclusiveDirectory(root, 'realtime-mattes-attempt-1')).rejects.toMatchObject(
      { code: 'EEXIST' },
    );
    await expect(fs.readFile(path.join(matte, 'existing.png'), 'utf8')).resolves.toBe('preserve');
  });

  it('uses exclusive file creation and keeps a prior artifact intact on collision', async () => {
    const root = await temp();
    const target = path.join(root, 'report.json');
    await writeExclusive(target, 'first');
    await expect(writeExclusive(target, 'replacement')).rejects.toMatchObject({ code: 'EEXIST' });
    await expect(fs.readFile(target, 'utf8')).resolves.toBe('first');
  });

  it('rejects unsafe evidence names and non-absolute file destinations', async () => {
    const root = await temp();
    await expect(createExclusiveDirectory(root, '../collision')).rejects.toThrow(
      'single safe child name',
    );
    await expect(writeExclusive('relative.png', 'new')).rejects.toThrow('absolute');
  });
});
