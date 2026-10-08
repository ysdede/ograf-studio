import { describe, expect, it } from 'vitest';
import { assertProbeScriptArguments } from './probe-script-arguments';

const nativeProbe = 'scripts/design-kit/native-design-probe.ts';
const headlessProbe = 'scripts/design-kit/headless-probe.ts';
const uiImportProbe = 'scripts/design-kit/ui-import-adoption-probe.ts';
const uiEvidenceArgs = [
  '--saved-package',
  'package.zip',
  '--saved-package-sha256',
  'a'.repeat(64),
  '--retained-report',
  'native-report.json',
  '--retained-report-sha256',
  'b'.repeat(64),
  '--output',
  'design-workspaces/pilot/evidence/import-report.json',
];

describe('probe launcher script-specific argument routing', () => {
  it('rejects output/evidence arguments when the default native probe is selected', () => {
    expect(() => assertProbeScriptArguments(nativeProbe, ['--output', 'report.json'])).toThrow(
      /require --probe-script scripts\/design-kit\/ui-import-adoption-probe\.ts/,
    );
    expect(() => assertProbeScriptArguments(nativeProbe, uiEvidenceArgs)).toThrow(
      /require --probe-script/,
    );
  });

  it('rejects output/evidence arguments when the default headless probe is selected', () => {
    expect(() => assertProbeScriptArguments(headlessProbe, ['--output', 'report.json'])).toThrow(
      /require --probe-script/,
    );
  });

  it('accepts evidence arguments for the explicitly selected UI import adoption script', () => {
    expect(() => assertProbeScriptArguments(uiImportProbe, uiEvidenceArgs)).not.toThrow();
  });

  it('matches the resolved repo-relative script path instead of a basename', () => {
    expect(() =>
      assertProbeScriptArguments('scripts/other/ui-import-adoption-probe.ts', [
        '--output',
        'report.json',
      ]),
    ).toThrow(/require --probe-script/);
  });

  it('allows native and headless probes to use their existing report destinations', () => {
    expect(() => assertProbeScriptArguments(nativeProbe, [])).not.toThrow();
    expect(() => assertProbeScriptArguments(headlessProbe, [])).not.toThrow();
  });
});

it('routes transparency expectations only to the native design probe', () => {
  expect(() =>
    assertProbeScriptArguments(nativeProbe, ['--expect-transparent', 'start,end']),
  ).not.toThrow();
  expect(() => assertProbeScriptArguments(uiImportProbe, ['--expect-transparent', 'end'])).toThrow(
    'requires the native',
  );
  expect(() => assertProbeScriptArguments(headlessProbe, ['--expect-transparent', 'end'])).toThrow(
    'requires the native',
  );
});
