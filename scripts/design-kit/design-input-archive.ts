import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';

const sha = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex');

/** Retain the exact source bytes beside a native probe report for later explicit replay. */
export async function retainDesignInput(
  directory: string,
  originalPath: string,
  bytes: Uint8Array,
) {
  const filename = 'original-design-input.json';
  const absolute = path.resolve(directory, filename);
  if (path.dirname(absolute) !== path.resolve(directory))
    throw new Error('Design input artifact path escaped the report directory.');
  await fs.writeFile(absolute, bytes, { flag: 'wx' });
  return {
    originalPath,
    path: filename,
    sha256: sha(bytes),
    bytes: bytes.byteLength,
    kind: 'design-input' as const,
  };
}
