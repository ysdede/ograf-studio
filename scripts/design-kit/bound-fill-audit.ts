import { isDeepStrictEqual } from 'node:util';
import { resolveBoundElement } from '../../packages/ograf-runtime/src/renderElement';
import type { CompiledGraphicDescriptor } from '@ograf-editor/ograf-types';

type RecordValue = Record<string, any>;

/** Deliberately narrow: native six-digit solid colors on rectangle/ellipse backgrounds or SVG paths. */
export function solidHexToComputedColor(value: unknown): string | null {
  if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) return null;
  return `rgb(${parseInt(value.slice(1, 3), 16)}, ${parseInt(value.slice(3, 5), 16)}, ${parseInt(value.slice(5, 7), 16)})`;
}

export function boundFillExpectations(
  descriptor: CompiledGraphicDescriptor,
  payload: Record<string, unknown>,
) {
  return descriptor.layers.flatMap((layer) => {
    const bindings = layer.bindings ?? (layer.binding ? [layer.binding] : []);
    if (!bindings.some((binding) => binding.targetProperty === 'fill')) return [];
    const element = resolveBoundElement(layer, payload) as unknown as RecordValue;
    const expectedColor = ['rectangle', 'ellipse', 'path'].includes(element.type)
      ? solidHexToComputedColor(element.fill)
      : null;
    return [
      {
        layerId: layer.id,
        elementType: element.type,
        expectedColor,
        fill: element.fill,
        measurable: expectedColor !== null,
      },
    ];
  });
}

export function auditBoundFills(
  expected: ReturnType<typeof boundFillExpectations>,
  metrics: RecordValue,
) {
  const byId = new Map<string, RecordValue>(
    (metrics.layers ?? []).map((layer: RecordValue) => [layer.id, layer]),
  );
  const checks = expected.map((item) => {
    const content = byId.get(item.layerId)?.content;
    const svgPathFills = content?.svgPathFills;
    // Stretched paths have multiple SVG slices. Inspect every ordinary content path;
    // a matching host background or first slice cannot stand in for the remaining fills.
    const paintMatches =
      item.elementType === 'path'
        ? Array.isArray(svgPathFills) &&
          svgPathFills.length > 0 &&
          svgPathFills.every((fill) => typeof fill === 'string' && fill === item.expectedColor)
        : content?.backgroundColor === item.expectedColor && content?.backgroundImage === 'none';
    return {
      ...item,
      actualColor: content?.backgroundColor ?? null,
      actualImage: content?.backgroundImage ?? null,
      actualSvgPathFills: svgPathFills ?? null,
      status: !item.measurable ? 'not-measurable' : paintMatches ? 'pass' : 'fail',
    };
  });
  return { checks, failures: checks.filter((check) => check.status !== 'pass') };
}

/** Changed inputs for targets outside text content / measured solid fill remain unverified. */
export function unsupportedChangedBindings(
  descriptor: CompiledGraphicDescriptor,
  initial: Record<string, unknown>,
  updated: Record<string, unknown>,
) {
  const read = (payload: Record<string, unknown>, binding: RecordValue): unknown => {
    let value: any = payload[binding.dataKey];
    for (const part of binding.sourcePath ?? []) value = value?.[part];
    return value;
  };
  return descriptor.layers.flatMap((layer) => {
    const bindings = layer.bindings ?? (layer.binding ? [layer.binding] : []);
    return bindings.flatMap((binding) => {
      if (isDeepStrictEqual(read(initial, binding), read(updated, binding))) return [];
      if (layer.element.type === 'text' && binding.targetProperty === 'content') return [];
      if (
        binding.targetProperty === 'fill' &&
        ['rectangle', 'ellipse', 'path'].includes(layer.element.type)
      ) {
        const before = resolveBoundElement(layer, initial) as unknown as RecordValue;
        const after = resolveBoundElement(layer, updated) as unknown as RecordValue;
        if (solidHexToComputedColor(before.fill) && solidHexToComputedColor(after.fill)) return [];
      }
      return [
        {
          layerId: layer.id,
          targetProperty: binding.targetProperty,
          dataKey: binding.dataKey,
          reason:
            'Changed binding has no supported rendered-property assertion in this diagnostic.',
        },
      ];
    });
  });
}

export function boundUpdateStatus(input: {
  changedTextCount: number;
  changedFillCount: number;
  textFailures: number;
  paintFailures: number;
  repeatFailures: number;
  unsupportedCount: number;
}) {
  return input.changedTextCount + input.changedFillCount > 0 &&
    input.textFailures === 0 &&
    input.paintFailures === 0 &&
    input.repeatFailures === 0 &&
    input.unsupportedCount === 0
    ? 'pass'
    : 'fail';
}
