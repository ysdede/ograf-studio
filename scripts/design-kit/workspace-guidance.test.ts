import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kitDirectory } from './kit';

describe('portable authoring entry guidance', () => {
  it('routes a full source/projects pair without benchmark-only environment assumptions', async () => {
    for (const name of [
      'README.md',
      'START-HERE.md',
      'EXTERNAL_PROJECTS_GUIDE.md',
      'BROWSER_PROBE.md',
      'AUTHORING_PROTOCOL.md',
      'CREATIVE_AGENT_PROMPT.md',
    ]) {
      const guide = await fs.readFile(path.join(kitDirectory, name), 'utf8');
      expect(guide, name).not.toMatch(
        /this workspace is a staging copy|cannot run (?:here|in this workspace)|this workspace cannot|node_modules\/tsx` is absent/i,
      );
    }
    const entry = await fs.readFile(path.join(kitDirectory, 'START-HERE.md'), 'utf8');
    expect(entry).toContain('tools/ograf.mjs doctor');
    expect(entry).not.toContain('ograf_ograf_');
    expect(entry).not.toContain('ograf_render_frame');
  });
});
