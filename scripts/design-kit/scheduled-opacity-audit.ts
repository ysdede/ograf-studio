import type { CompiledGraphicDescriptor } from '@ograf-editor/ograf-types';
import { RuntimeVisualRules } from '../../packages/ograf-runtime/src/runtimeVisualRules';

/** Match the runtime's root-key selection, including cross-layer data-rule targets. */
export function scheduledOpacityLayerIds(
  descriptor: CompiledGraphicDescriptor,
  payload: Record<string, unknown>,
): string[] {
  if ((descriptor.updateTransitionFrames ?? 0) <= 0) return [];
  const rules = new RuntimeVisualRules(descriptor.layers, descriptor.frameRate);
  return descriptor.layers
    .filter((layer) =>
      [
        ...(layer.bindings ?? (layer.binding ? [layer.binding] : [])).map(
          (binding) => binding.dataKey,
        ),
        ...(layer.collectionItem ? [layer.collectionItem.dataKey] : []),
        ...rules.dataKeysFor(layer.id),
      ].some((key) => Object.hasOwn(payload, key)),
    )
    .map((layer) => layer.id);
}

/** Verify native scheduled opacity survives the browser animation/style cascade. */
export function auditScheduledContentOpacity(
  metrics: unknown,
  expectedLayerIds: readonly string[] = [],
) {
  const tolerance = 0.000001;
  const layers = (metrics as { layers?: unknown } | null)?.layers;
  if (
    !Array.isArray(layers) ||
    layers.length === 0 ||
    layers.some(
      (layer) =>
        !layer ||
        typeof layer !== 'object' ||
        typeof layer.id !== 'string' ||
        !Object.prototype.hasOwnProperty.call(layer, 'content') ||
        (layer.content !== null && typeof layer.content !== 'object'),
    )
  ) {
    return { status: 'not-measurable', checks: [], failure: 'Runtime layer metrics are missing.' };
  }
  const checks = layers.flatMap((layer: any) => {
    if (!layer.content) return [];
    const expectedRaw = layer.content.inlineOpacity;
    if (expectedRaw === '') return [];
    const actualRaw = layer.content.opacity;
    const parse = (value: unknown) => {
      if (typeof value !== 'string' || !/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(value))
        return null;
      const number = Number(value);
      return Number.isFinite(number) && number >= 0 && number <= 1 ? number : null;
    };
    const expected = parse(expectedRaw),
      actual = parse(actualRaw);
    const delta = expected === null || actual === null ? null : actual - expected;
    return [
      {
        layerId: layer.id ?? null,
        layerName: layer.name ?? null,
        expectedRaw,
        actualRaw,
        expected,
        actual,
        delta,
        tolerance,
        units: 'unitless',
        status: delta === null ? 'not-measurable' : Math.abs(delta) <= tolerance ? 'pass' : 'fail',
      },
    ];
  });
  for (const layerId of expectedLayerIds) {
    if (!checks.some((check) => check.layerId === layerId))
      checks.push({
        layerId,
        layerName: null,
        expectedRaw: null,
        actualRaw: null,
        expected: null,
        actual: null,
        delta: null,
        tolerance,
        units: 'unitless',
        status: 'not-measurable',
      });
  }
  return {
    status: checks.some((check) => check.status === 'fail')
      ? 'fail'
      : checks.some((check) => check.status === 'not-measurable')
        ? 'not-measurable'
        : checks.length
          ? 'pass'
          : 'not-applicable',
    checks,
    scope:
      'Non-realtime native numeric inline scheduled opacity versus computed content opacity; not a glyph, raster or realtime timing assertion.',
  };
}
