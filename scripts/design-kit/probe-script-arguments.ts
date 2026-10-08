const UI_IMPORT_ADOPTION_PROBE = 'scripts/design-kit/ui-import-adoption-probe.ts';

const uiImportOnlyArguments = [
  '--output',
  '--saved-package',
  '--saved-package-sha256',
  '--retained-report',
  '--retained-report-sha256',
] as const;

/** Reject UI-import evidence inputs when the resolved launcher target is another probe. */
export function assertProbeScriptArguments(
  resolvedRepoRelativeScript: string,
  argv: readonly string[],
): void {
  if (
    argv.includes('--expect-transparent') &&
    resolvedRepoRelativeScript !== 'scripts/design-kit/native-design-probe.ts'
  )
    throw new Error('--expect-transparent requires the native design probe.');
  const mismatched = uiImportOnlyArguments.filter((flag) => argv.includes(flag));
  if (!mismatched.length || resolvedRepoRelativeScript === UI_IMPORT_ADOPTION_PROBE) return;
  throw new Error(
    `${mismatched.join(', ')} require --probe-script ${UI_IMPORT_ADOPTION_PROBE}; ` +
      'native and headless probes write to their own report locations.',
  );
}
