import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kitDirectory } from './kit';
import { parseDesignPackage } from './schema';

async function example() {
  const raw = JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'examples/lower-third.design.json'), 'utf8'),
  );
  raw.domains.assetsMedia = {
    status: 'used',
    plan: 'Register test resources.',
    acceptance: ['Check asset intent requirements.'],
  };
  return raw;
}

describe('production asset and field intent requirements', () => {
  it('accepts policies matching native image, media and source resources', async () => {
    for (const [extension, use] of [
      [
        '.PNG',
        { kind: 'image', crop: 'Contain', aspect: '1:1', alpha: 'required', resolution: '1080px' },
      ],
      [
        '.svg',
        { kind: 'image', crop: 'Contain', aspect: '1:1', alpha: 'required', resolution: 'Vector' },
      ],
      [
        '.mp3',
        {
          kind: 'media',
          source: 'Packaged',
          timing: 'Full source',
          triggers: 'Start',
          failure: 'Block',
        },
      ],
      [
        '.mp4',
        {
          kind: 'media',
          source: 'Packaged',
          timing: 'Full source',
          triggers: 'Start',
          failure: 'Block',
        },
      ],
      ['.txt', { kind: 'attachment', use: 'Operator reference' }],
    ]) {
      const raw = await example();
      raw.stage = 'production';
      raw.fieldIntents = [];
      raw.assets.push({
        key: 'asset',
        path: 'assets/resource' + extension,
        sha256: '0'.repeat(64),
        intent: {
          purpose: 'Broadcast resource',
          provenance: { source: 'Original', rights: 'Owned' },
          missing: { behavior: 'block', reason: 'Required' },
          use,
        },
      });
      expect(() => parseDesignPackage(raw)).not.toThrow();
    }
  });

  it.each(['.png', '.svg', '.mp3', '.mp4'])(
    'rejects attachment label bypass for %s',
    async (extension) => {
      const raw = await example();
      raw.stage = 'production';
      raw.fieldIntents = [];
      raw.assets.push({
        key: 'asset',
        path: 'assets/resource' + extension,
        sha256: '0'.repeat(64),
        intent: {
          purpose: 'Broadcast resource',
          provenance: { source: 'Original', rights: 'Owned' },
          missing: { behavior: 'block', reason: 'Required' },
          use: { kind: 'attachment', use: 'Generic attachment' },
        },
      });
      expect(() => parseDesignPackage(raw)).toThrow(/require .* use intent/);
    },
  );

  it('rejects production without explicit field intent declarations', async () => {
    const raw = await example();
    raw.stage = 'production';
    delete raw.fieldIntents;
    expect(() => parseDesignPackage(raw)).toThrow(/fieldIntents/);
  });

  it('rejects a production resource without purpose, provenance and fallback decisions', async () => {
    const raw = await example();
    raw.stage = 'production';
    raw.fieldIntents = [];
    raw.assets.push({ key: 'logo', path: 'assets/logo.png', sha256: '0'.repeat(64) });
    expect(() => parseDesignPackage(raw)).toThrow(/intent/);
  });

  it('rejects incomplete font registration even in a technical example', async () => {
    const raw = await example();
    raw.assets.push({
      key: 'font',
      path: 'assets/font.ttf',
      sha256: '0'.repeat(64),
      fontFamily: 'Test',
    });
    expect(() => parseDesignPackage(raw)).toThrow(/fontWeight/);
  });
});
