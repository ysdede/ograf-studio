import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kitDirectory } from './kit';
import { parseDesignPackage } from './schema';
import {
  assertCustomizedProduction,
  assertLiveSubmission,
  assertOperationCoverage,
  DOMAIN_KEYS,
  migrateV1Draft,
  submissionIssues,
} from './coverage';

async function example() {
  const raw = JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'examples/lower-third.design.json'), 'utf8'),
  );
  raw.fieldIntents = []; // Schema shape tests; final native coverage is inspected separately.
  return raw;
}

describe('creative contract completion and drift', () => {
  it('requires every domain decision and rejects contradictions', async () => {
    const raw = await example();
    delete raw.domains.typography;
    expect(() => parseDesignPackage(raw)).toThrow();
    const contradiction = await example();
    contradiction.domains.typography = { status: 'not-needed', reason: 'No text in this graphic.' };
    expect(() => parseDesignPackage(contradiction)).toThrow(/typography is used/);
    contradiction.domains.typography = { status: 'not-needed', reason: '' };
    expect(() => parseDesignPackage(contradiction)).toThrow();
  });

  it('requires production profile/renderer decisions and rejects unchanged starter placeholders', async () => {
    const raw = await example();
    raw.stage = 'production';
    expect(() => parseDesignPackage(raw)).not.toThrow();
    delete raw.delivery;
    expect(() => parseDesignPackage(raw)).toThrow();
    const placeholder = await example();
    placeholder.stage = 'production';
    placeholder.brief.intent = 'REPLACE — your graphic purpose';
    expect(() => parseDesignPackage(placeholder)).toThrow(/placeholder/);
    const domainPlaceholder = await example();
    domainPlaceholder.stage = 'production';
    domainPlaceholder.domains.typography.plan = 'REPLACE — actual font and fit policy';
    expect(() => parseDesignPackage(domainPlaceholder)).toThrow(/placeholder/);
  });

  it('accepts the canonical replace interruption enum without accepting design placeholders', async () => {
    const raw = await example();
    raw.stage = 'production';
    raw.batches.unshift({
      name: 'Explicit interruption policy',
      operations: [{ type: 'set_composition', updateInterruption: 'replace' }],
    });
    expect(() => parseDesignPackage(raw)).not.toThrow();
    raw.brief.intent = 'replace';
    expect(() => parseDesignPackage(raw)).toThrow(/placeholder/);
    raw.brief.intent = 'A deliberate live bulletin.';
    raw.batches[0].operations[0].updateInterruption = 'REPLACE';
    expect(() => parseDesignPackage(raw)).toThrow();
  });
  it('preserves v1 authored inputs and target during an explicit unapproved migration', async () => {
    const raw = await example();
    delete raw.stage;
    delete raw.domains;
    delete raw.delivery;
    raw.formatVersion = 1;
    expect(() => parseDesignPackage(raw)).toThrow(/migrate-v1/);
    const before = structuredClone(raw);
    const migrated = migrateV1Draft(raw);
    expect(raw).toEqual(before);
    expect(migrated.batches).toEqual(before.batches);
    expect(migrated.target).toEqual(before.target);
    expect(parseDesignPackage(migrated).stage).toBe('starter');
    expect(Object.keys(migrated.domains)).toEqual([...DOMAIN_KEYS]);
    expect(submissionIssues(migrated)).toHaveLength(13);
    migrated.stage = 'production';
    expect(() => parseDesignPackage(migrated)).toThrow(/placeholder/);
  });

  it('detects new and removed canonical operations instead of silently classifying them', async () => {
    const index = JSON.parse(
      await fs.readFile(path.join(kitDirectory, 'generated/feature-index.json'), 'utf8'),
    );
    const operations = index.operations.map((operation: any) => operation.type);
    expect(() => assertOperationCoverage(operations)).not.toThrow();
    expect(() => assertOperationCoverage([...operations, 'new_unreviewed_native_feature'])).toThrow(
      /coverage gap/,
    );
    expect(() => assertOperationCoverage(operations.slice(1))).toThrow(/Removed operation/);
  });

  it('keeps blocked production declarations distinct from numeric correctness', async () => {
    const raw = await example();
    raw.stage = 'production';
    raw.domains.assetsMedia = { status: 'blocked', gap: 'Approved font file not supplied.' };
    const parsed = parseDesignPackage(raw);
    expect(submissionIssues(parsed)).toEqual(['assetsMedia: Approved font file not supplied.']);
    expect(() => assertLiveSubmission(parsed)).toThrow(/remain blocked/);
    parsed.stage = 'starter';
    expect(() => assertLiveSubmission(parsed)).toThrow(/starter cannot/);
    parsed.stage = 'example';
    expect(() => assertLiveSubmission(parsed)).not.toThrow();
  });

  it('rejects relabeling an unchanged example as production, including object-key reordering', async () => {
    const baseline = await example();
    const copied = structuredClone(baseline);
    copied.stage = 'production';
    copied.brief.name = 'Claimed original design';
    copied.canvas = Object.fromEntries(Object.entries(copied.canvas).reverse());
    copied.checks[0].expected = 42; // Editing evidence alone does not create a different native design.
    expect(() => assertCustomizedProduction(copied, [baseline])).toThrow(
      /Unchanged contract example/,
    );
    copied.batches[1].operations[0].transform.x += 1;
    expect(() => assertCustomizedProduction(copied, [baseline])).not.toThrow();
  });

  it('rejects recipe domains declared unused and placeholders inside native authoring', async () => {
    for (const type of [
      'create_bug',
      'create_clock',
      'create_lower_third',
      'create_scoreboard',
      'create_ticker',
    ]) {
      const raw = await example();
      raw.batches = [{ name: 'Recipe', operations: [{ type }] }];
      raw.domains.typography = { status: 'not-needed', reason: 'Claimed no text.' };
      raw.domains.data = { status: 'not-needed', reason: 'Claimed no data.' };
      expect(() => parseDesignPackage(raw)).toThrow(/typography is used/);
    }
    const raw = await example();
    raw.stage = 'production';
    raw.batches
      .flatMap((batch: any) => batch.operations)
      .find((op: any) => op.kind === 'text').element.content = 'REPLACE — actual headline';
    raw.checks[0].expected = 42;
    expect(() => parseDesignPackage(raw)).toThrow(/placeholder/);
    const realText = await example();
    realText.stage = 'production';
    realText.brief.intent =
      'Explain how operators replace a headline without replaying the graphic.';
    expect(() => parseDesignPackage(realText)).not.toThrow();
  });
});
