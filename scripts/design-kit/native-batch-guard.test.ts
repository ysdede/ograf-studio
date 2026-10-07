import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { buildPackage, call, connection, kitDirectory, sourceIdentity } from './kit';
import { parseDesignPackage } from './schema';

describe('native batch validation before apply', () => {
  it('rejects a schema-valid dry-run failure and preserves the last valid revision', async () => {
    const raw = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'examples/lower-third.design.json'), 'utf8'),
    );
    const identity = await sourceIdentity();
    raw.target = { studioVersion: identity.studioVersion, sourceDigest: identity.sourceDigest };
    raw.batches.push({
      name: 'Invalid effect reference',
      operations: [
        { type: 'add_layer', kind: 'rectangle', name: 'Rejected batch marker' },
        {
          type: 'set_property_track',
          layerName: 'surface',
          property: 'effects.missing-effect.radius',
          keys: [{ frame: 1, value: 4 }],
        },
      ],
    });
    const connected = await connection();
    const sessionId = `native-guard-${randomUUID()}`;
    try {
      await expect(
        buildPackage(connected.client, parseDesignPackage(raw), sessionId),
      ).rejects.toThrow(/dry-run.*native validation.*missing numeric effect parameter/i);
      const current = await call(connected.client, 'get_project', { sessionId });
      expect(current.validation.valid).toBe(true);
      expect(current.project.compositions[0].layers.map((layer: any) => layer.name)).not.toContain(
        'Rejected batch marker',
      );
      expect(
        current.project.compositions[0].layers.find((layer: any) => layer.name === 'surface')
          .animationTracks,
      ).not.toHaveProperty('effects.missing-effect.radius');
    } finally {
      await call(connected.client, 'delete_session', { sessionId, confirm: true }).catch(
        () => undefined,
      );
      await connected.close();
    }
  });
});
