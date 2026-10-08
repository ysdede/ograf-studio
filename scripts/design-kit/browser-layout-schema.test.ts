import fs from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { kitDirectory } from './kit';
import { parseDesignPackage } from './schema';
import { browserLayoutChecksSchema } from './browser-layout-audit';

async function packageExample() {
  return JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'examples/lower-third.design.json'), 'utf8'),
  );
}

const layoutCheck = (dataCase: string) => ({
  id: 'headline-clearance',
  dataCase,
  phase: 'updated-HOLD-settled',
  side: 'imported',
  from: { layer: 'guest-name', box: 'textRange', edge: 'right' },
  to: { layer: 'live-status', box: 'textRange', edge: 'left' },
  minimumGapPx: 4,
});

describe('optional browser layout checks in v2 packages', () => {
  it('keeps the new section optional and accepts a valid expected-valid data case', async () => {
    const without = await packageExample();
    expect(parseDesignPackage(without)).not.toHaveProperty('browserLayoutChecks');
    const withCheck = await packageExample();
    const expectedValid = withCheck.dataCases.find((item: any) => item.expectedSchema === 'valid');
    withCheck.browserLayoutChecks = [layoutCheck(expectedValid.name)];
    expect(parseDesignPackage(withCheck).browserLayoutChecks).toMatchObject([
      { id: 'headline-clearance', dataCase: expectedValid.name, tolerancePx: 0.001 },
    ]);
  });

  it('accepts minimum font size only on textRange anchors in the existing check format', async () => {
    const raw = await packageExample();
    const expectedValid = raw.dataCases.find((item: any) => item.expectedSchema === 'valid');
    raw.browserLayoutChecks = [
      {
        ...layoutCheck(expectedValid.name),
        from: { layer: 'guest-name', box: 'textRange', edge: 'right', minimumFontSizePx: 64 },
      },
    ];
    expect(parseDesignPackage(raw).browserLayoutChecks?.[0]?.from).toMatchObject({
      minimumFontSizePx: 64,
    });
    raw.browserLayoutChecks[0].from = {
      layer: 'guest-name',
      box: 'host',
      edge: 'right',
      minimumFontSizePx: 64,
    };
    expect(() => parseDesignPackage(raw)).toThrow(/textRange anchors/);
  });

  it('keeps the fillable template within the same strict check schema', async () => {
    const template = JSON.parse(
      await fs.readFile(
        path.join(kitDirectory, 'templates/browser-layout-checks.template.json'),
        'utf8',
      ),
    );
    expect(() => browserLayoutChecksSchema.parse(template.browserLayoutChecks)).not.toThrow();
  });

  it('requires each check to reference an expected-valid case and rejects malformed strict entries', async () => {
    const raw = await packageExample();
    const invalidCase = { name: 'invalid-payload-case', payload: {}, expectedSchema: 'invalid' };
    raw.dataCases.push(invalidCase);
    raw.browserLayoutChecks = [layoutCheck(invalidCase.name)];
    expect(() => parseDesignPackage(raw)).toThrow(/expected-valid data case/);

    const nonexistent = await packageExample();
    nonexistent.browserLayoutChecks = [layoutCheck('typo-case')];
    expect(() => parseDesignPackage(nonexistent)).toThrow(/expected-valid data case/);

    const extraKey = await packageExample();
    const expected = extraKey.dataCases.find((item: any) => item.expectedSchema === 'valid');
    extraKey.browserLayoutChecks = [{ ...layoutCheck(expected.name), metric: 'x' }];
    expect(() => parseDesignPackage(extraKey)).toThrow();

    const duplicateIds = await packageExample();
    const duplicateCase = duplicateIds.dataCases.find(
      (item: any) => item.expectedSchema === 'valid',
    );
    duplicateIds.browserLayoutChecks = [
      layoutCheck(duplicateCase.name),
      { ...layoutCheck(duplicateCase.name), from: { layer: 'other', box: 'host', edge: 'left' } },
    ];
    expect(() => parseDesignPackage(duplicateIds)).toThrow(/unique/);
  });
});
