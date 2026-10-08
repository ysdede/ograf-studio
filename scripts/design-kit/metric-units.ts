/** Units of native measurements, separate from a runtime data payload. */
export function inferredMetricUnit(metric: string): string | undefined {
  const property = metric.replace(/^element\./, '').replace(/^aabb\./, '');
  if (
    [
      'x',
      'y',
      'width',
      'height',
      'right',
      'bottom',
      'centerX',
      'centerY',
      'fontSize',
      'minFontSize',
      'letterSpacing',
      'baselineShift',
      'strokeWidth',
    ].includes(property)
  )
    return 'px';
  if (property === 'rotation') return 'degrees';
  if (
    /opacity$/i.test(property) ||
    /^(motionPathProgress|transformOrigin[XY]|fontWeight|lineHeight)$/.test(property) ||
    /^fill\.stops\[\d+\]\.offset$/.test(property)
  )
    return 'unitless';
  return undefined;
}

export function numericMeasurementContext(
  metric: string,
  unit: string | undefined,
  frameRate: number,
  compositionFrame: number,
  loopElapsedFrame?: number,
) {
  const inferred = inferredMetricUnit(metric);
  if (!unit && !inferred)
    throw new Error(`Unknown metric unit for ${metric}; declare its native unit.`);
  if (unit && inferred && unit !== inferred)
    throw new Error(`Metric ${metric} uses ${inferred}, not ${unit}.`);
  return {
    unit: unit ?? inferred!,
    unitSource: inferred ? 'canonical-native-metric' : 'author-declared',
    frameContext: { compositionFrame, frameRate, loopElapsedFrame: loopElapsedFrame ?? null },
    dataContext: { kind: 'authored-native-model', runtimePayloadApplied: false },
  };
}
