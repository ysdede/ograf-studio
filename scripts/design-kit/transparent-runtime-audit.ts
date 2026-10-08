export type TransparentPhase = 'start' | 'end';

export function parseTransparentPhases(value: string | undefined): TransparentPhase[] | undefined {
  if (value === undefined) return undefined;
  const parts = value.split(',');
  if (
    !parts.length ||
    parts.some((part) => part !== 'start' && part !== 'end') ||
    new Set(parts).size !== parts.length
  )
    throw new Error('--expect-transparent requires start, end or start,end without duplicates.');
  return parts as TransparentPhase[];
}

/** Explicit custom frame selections cannot relabel an earlier timestamp as the true endpoint. */
export function assertTransparentEndpointFrames(
  phases: readonly TransparentPhase[] | undefined,
  frames: readonly number[] | undefined,
  totalFrames: number,
) {
  if (phases === undefined) return;
  parseTransparentPhases(phases.join(','));
  if (!Number.isSafeInteger(totalFrames) || totalFrames < 0)
    throw new Error('Transparency requires a valid native lifecycle duration.');
  if (frames && (!frames.includes(0) || !frames.includes(totalFrames)))
    throw new Error(
      '--expect-transparent with --frames requires both native Start 0 and true End ' +
        totalFrames +
        '.',
    );
}

export function auditTransparentRuntimePngs(input: {
  phases: readonly TransparentPhase[];
  width: number;
  height: number;
  samples: Array<{ mode?: string; label?: string; path?: string; sha256?: string; pngAlpha?: any }>;
}) {
  const validPhases =
    input.phases.length > 0 &&
    input.phases.every((phase) => phase === 'start' || phase === 'end') &&
    new Set(input.phases).size === input.phases.length;
  const targets = input.phases.flatMap<{ phase: TransparentPhase; mode: string; label: string }>(
    (phase) =>
      phase === 'start'
        ? [{ phase, mode: 'non-realtime', label: 'IN-start' }]
        : [
            { phase, mode: 'non-realtime', label: 'OUT-end' },
            { phase, mode: 'realtime', label: 'exit-settled' },
          ],
  );
  const validDimensions =
    Number.isSafeInteger(input.width) &&
    input.width > 0 &&
    Number.isSafeInteger(input.height) &&
    input.height > 0 &&
    Number.isSafeInteger(input.width * input.height);
  const checks = targets.map((target) => {
    const matches = input.samples.filter(
      (sample) => sample.mode === target.mode && sample.label === target.label,
    );
    const sample = matches.length === 1 ? matches[0] : undefined;
    const alpha = sample?.pngAlpha;
    const counts = alpha && [
      alpha.totalPixelCount,
      alpha.transparentPixelCount,
      alpha.opaquePixelCount,
      alpha.partialPixelCount,
    ];
    const validCounts =
      counts &&
      counts.every((count: unknown) => Number.isSafeInteger(count) && (count as number) >= 0) &&
      alpha.transparentPixelCount + alpha.opaquePixelCount + alpha.partialPixelCount ===
        alpha.totalPixelCount;
    const pass =
      validDimensions &&
      matches.length === 1 &&
      alpha &&
      validCounts &&
      alpha.width === input.width &&
      alpha.height === input.height &&
      alpha.totalPixelCount === input.width * input.height &&
      alpha.transparentPixelCount === alpha.totalPixelCount &&
      alpha.opaquePixelCount === 0 &&
      alpha.partialPixelCount === 0;
    return {
      ...target,
      status: pass ? 'pass' : 'fail',
      matchingSamples: matches.length,
      path: sample?.path ?? null,
      sha256: sample?.sha256 ?? null,
      pngAlpha: alpha ?? null,
      expected: {
        width: input.width,
        height: input.height,
        transparentPixelCount: input.width * input.height,
        opaquePixelCount: 0,
        partialPixelCount: 0,
      },
    };
  });
  return {
    status:
      validPhases && checks.length > 0 && checks.every((check) => check.status === 'pass')
        ? 'pass'
        : 'fail',
    checks,
    scope:
      'Decoded runtime PNG alpha only: non-realtime initial Start and selected-update End; realtime observed settled exit, not exact exit timing. No all-case, UI import, reference, matte/video or production approval is inferred.',
  };
}
