import fs from 'node:fs/promises';
import path from 'node:path';

export async function createExclusiveDirectory(parent: string, name: string): Promise<string> {
  if (
    !path.isAbsolute(parent) ||
    !name ||
    name === '.' ||
    name === '..' ||
    path.basename(name) !== name
  )
    throw new Error('Evidence directory requires an absolute parent and a single safe child name.');
  const target = path.join(parent, name);
  await fs.mkdir(target, { recursive: false });
  return target;
}

export async function writeExclusive(file: string, bytes: Uint8Array | string): Promise<void> {
  if (!path.isAbsolute(file)) throw new Error('Evidence file path must be absolute.');
  await fs.writeFile(file, bytes, { flag: 'wx' });
}
