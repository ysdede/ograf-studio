/**
 * Pure post-render audit of DOM Range/host rectangles retained by
 * imported-render-roundtrip. This is a CSS-pixel layout measurement only.
 */
import { createHash } from 'node:crypto';
import * as z from 'zod/v4';

const runtimePhases = [
  'IN-start',
  'IN-preHOLD',
  'update-start-at-HOLD',
  'update-midpoint',
  'updated-HOLD-settled',
  'OUT-start',
  'OUT-midpoint',
  'OUT-end',
] as const;
const sideSchema = z.enum(['source', 'imported']);
const edgeSchema = z.enum(['left', 'right', 'top', 'bottom']);
const anchorSchema = z
  .object({
    layer: z.string().trim().min(1),
    box: z.enum(['textRange', 'host']),
    edge: edgeSchema,
    minimumFontSizePx: z.number().finite().positive().optional(),
  })
  .strict()
  .superRefine((anchor, context) => {
    if (anchor.minimumFontSizePx !== undefined && anchor.box !== 'textRange')
      context.addIssue({
        code: 'custom',
        path: ['minimumFontSizePx'],
        message: 'Minimum font size is supported only for textRange anchors.',
      });
  });

export const browserLayoutCheckSchema = z
  .object({
    id: z.string().trim().min(1),
    dataCase: z.string().trim().min(1),
    phase: z.enum(runtimePhases),
    side: sideSchema,
    from: anchorSchema,
    to: anchorSchema,
    minimumGapPx: z.number().finite().min(0),
    tolerancePx: z.number().finite().min(0).max(1).default(0.001),
  })
  .strict()
  .superRefine((check, context) => {
    const fromAxis = axisFor(check.from.edge);
    const toAxis = axisFor(check.to.edge);
    if (fromAxis !== toAxis)
      context.addIssue({
        code: 'custom',
        path: ['to', 'edge'],
        message: 'Selected edges must share an axis.',
      });
  });

export const browserLayoutChecksSchema = z
  .array(browserLayoutCheckSchema)
  .min(1)
  .superRefine((checks, context) => {
    const ids = checks.map((check) => check.id);
    if (new Set(ids).size !== ids.length)
      context.addIssue({ code: 'custom', message: 'Browser layout check IDs must be unique.' });
  });

export type BrowserLayoutCheck = z.infer<typeof browserLayoutCheckSchema>;
type Edge = z.infer<typeof edgeSchema>;
type Rect = { x: number; y: number; width: number; height: number };
type JsonRecord = Record<string, any>;

const rectSchema = z
  .object({
    x: z.number().finite(),
    y: z.number().finite(),
    width: z.number().finite(),
    height: z.number().finite(),
  })
  .passthrough();

function axisFor(edge: Edge): 'x' | 'y' {
  return edge === 'left' || edge === 'right' ? 'x' : 'y';
}
function edgeValue(rect: Rect, edge: Edge): number {
  switch (edge) {
    case 'left':
      return rect.x;
    case 'right':
      return rect.x + rect.width;
    case 'top':
      return rect.y;
    case 'bottom':
      return rect.y + rect.height;
  }
}
function intersection(a: Rect, b: Rect) {
  const left = Math.max(a.x, b.x),
    top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  const width = Math.max(0, right - left),
    height = Math.max(0, bottom - top);
  return { x: left, y: top, width, height, area: width * height };
}
function normalizeFamily(value: string): string {
  return value
    .trim()
    .replace(/^(['"])(.*)\1$/, '$2')
    .trim()
    .toLocaleLowerCase('en-US');
}
function declaredFamilies(value: string): string[] {
  // Computed font-family values quote family names containing spaces.
  return value
    .split(/,(?=(?:[^"']|"[^"]*"|'[^']*')*$)/)
    .map(normalizeFamily)
    .filter(Boolean);
}
function numericWeight(value: string): number | null {
  const normalized = value.trim().toLowerCase();
  if (normalized === 'normal') return 400;
  if (normalized === 'bold') return 700;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) && parsed >= 1 && parsed <= 1000 ? parsed : null;
}
function faceCoversWeight(faceWeight: string, computedWeight: string): boolean {
  const requested = numericWeight(computedWeight);
  if (requested === null) return false;
  const values = faceWeight.trim().toLowerCase().split(/\s+/).map(numericWeight);
  if (values.length === 1 && values[0] != null) return values[0] === requested;
  if (values.length === 2 && values[0] != null && values[1] != null)
    return (
      requested >= Math.min(values[0], values[1]) && requested <= Math.max(values[0], values[1])
    );
  return false;
}

function familyFaceMatches(metrics: JsonRecord, layer: JsonRecord): boolean {
  if (metrics.fontsStatus !== 'loaded' || !layer.content || !Array.isArray(metrics.fonts))
    return false;
  const families = declaredFamilies(String(layer.content.fontFamily ?? ''));
  const primaryFamily = families[0];
  const weight = String(layer.content.fontWeight ?? '');
  if (!primaryFamily || !weight) return false;
  return metrics.fonts.some(
    (font: JsonRecord) =>
      font &&
      typeof font.family === 'string' &&
      font.status === 'loaded' &&
      normalizeFamily(font.family) === primaryFamily &&
      typeof font.weight === 'string' &&
      faceCoversWeight(font.weight, weight),
  );
}

function visibilityState(style: unknown): 'visible' | 'hidden' | 'invalid' {
  if (!style || typeof style !== 'object') return 'invalid';
  const value = style as JsonRecord;
  const opacity = Number(value.opacity);
  if (
    typeof value.display !== 'string' ||
    !value.display.trim() ||
    typeof value.visibility !== 'string' ||
    !['visible', 'hidden', 'collapse'].includes(value.visibility) ||
    typeof value.opacity !== 'string' ||
    !value.opacity.trim() ||
    !Number.isFinite(opacity) ||
    opacity < 0 ||
    opacity > 1
  )
    return 'invalid';
  return value.display === 'none' ||
    value.visibility === 'hidden' ||
    value.visibility === 'collapse' ||
    opacity === 0
    ? 'hidden'
    : 'visible';
}
function layerRect(
  layer: JsonRecord,
  box: 'host' | 'textRange',
): { rect: Rect | null; reason?: string } {
  if (box === 'host') {
    const parsed = rectSchema.safeParse(layer.bounds);
    if (!parsed.success) return { rect: null, reason: 'Host rectangle is missing or nonfinite.' };
    if (parsed.data.width <= 0 || parsed.data.height <= 0)
      return { rect: null, reason: 'Host rectangle has zero area.' };
    return { rect: parsed.data };
  }
  if (
    !layer.content ||
    !Array.isArray(layer.content.textRanges) ||
    layer.content.textRanges.length !== 1
  )
    return {
      rect: null,
      reason:
        'V1 requires exactly one retained text Range; empty and multi-run text are unsupported.',
    };
  if (
    typeof layer.content.textRanges[0]?.text !== 'string' ||
    !layer.content.textRanges[0].text.trim()
  )
    return { rect: null, reason: 'The retained text Range has empty or whitespace-only content.' };
  const parsed = rectSchema.safeParse(layer.content.textRanges[0]?.bounds);
  if (!parsed.success)
    return { rect: null, reason: 'Text Range rectangle is missing or nonfinite.' };
  if (parsed.data.width <= 0 || parsed.data.height <= 0)
    return { rect: null, reason: 'Text Range rectangle has zero area.' };
  return { rect: parsed.data };
}

function canonicalObjectHash(value: unknown): string {
  const normalize = (item: any): any => {
    if (Array.isArray(item)) return item.map(normalize);
    if (item && typeof item === 'object')
      return Object.fromEntries(
        Object.keys(item)
          .sort()
          .map((key) => [key, normalize(item[key])]),
      );
    return item;
  };
  return createHash('sha256')
    .update(JSON.stringify(normalize(value)))
    .digest('hex');
}
function validSha256(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{64}$/i.test(value);
}
function normalizedSha256(value: unknown): string | null {
  return validSha256(value) ? value.toLowerCase() : null;
}
function cssPixelFontSize(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const match = /^([+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?)px$/i.exec(value.trim());
  if (!match) return null;
  const parsed = Number(match[1]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

export type BrowserLayoutAuditResult = {
  status: 'PASS' | 'FAIL' | 'NOT_MEASURABLE';
  results: Array<JsonRecord & { status: 'PASS' | 'FAIL' | 'NOT_MEASURABLE' }>;
  productionAccepted: false;
  scope: 'retained-dom-gap-and-content-font-size-css-px';
  bindings: JsonRecord;
  provenance: unknown;
  limitations: string[];
};

/** Audit checks against an imported-render-roundtrip report without rerunning rendering. */
export function auditBrowserLayout(
  reportInput: unknown,
  checkInput: unknown,
): BrowserLayoutAuditResult {
  const checks = browserLayoutChecksSchema.parse(checkInput);
  if (!reportInput || typeof reportInput !== 'object' || Array.isArray(reportInput))
    throw new Error('Expected an imported-render-roundtrip report object.');
  const report = reportInput as JsonRecord;
  if (!Array.isArray(report.comparisons))
    throw new Error('Imported-render report has no comparisons array.');
  const provenance = report.provenance ?? null;
  const suppliedReportHash =
    report.retainedArtifactSha256 ??
    report.reportSha256 ??
    provenance?.importedRenderReportSha256 ??
    provenance?.reportSha256;
  const validExactReportHash = validSha256(suppliedReportHash);
  const reportHash = validExactReportHash
    ? suppliedReportHash.toLowerCase()
    : canonicalObjectHash(report);
  const bindings = {
    sourceDesignSha256: normalizedSha256(
      report.sourceDesignSha256 ?? provenance?.sourceDesignSha256,
    ),
    editableMasterSha256: normalizedSha256(provenance?.editableMasterSha256Before),
    exportedZipSha256: normalizedSha256(provenance?.zipSha256),
    importedRenderReportSha256: reportHash,
    importedRenderReportBytesVerifiedByAudit: false,
    importedRenderReportHashKind: validExactReportHash
      ? 'caller-supplied-retained-artifact-sha256'
      : 'canonical-report-object-sha256',
  };
  const results = checks.map((check) => {
    const base: JsonRecord & { status: 'PASS' | 'FAIL' | 'NOT_MEASURABLE' } = {
      id: check.id,
      status: 'NOT_MEASURABLE',
      dataCase: check.dataCase,
      scenario: check.dataCase,
      scenarioMeaning:
        'Scheduled update case name; phase state is read from retained DOM evidence and is not inferred from the case name.',
      phase: check.phase,
      side: check.side,
      from: check.from,
      to: check.to,
      expected: check.minimumGapPx,
      tolerance: check.tolerancePx,
      units: 'CSS px',
      expectedPx: check.minimumGapPx,
      tolerancePx: check.tolerancePx,
      actual: null,
      actualPx: null,
      delta: null,
      deltaPx: null,
      gapStatus: 'NOT_MEASURABLE',
      fontRequirements: [],
      axis: axisFor(check.from.edge),
      rangeRectIntersection: null,
      anchorRectIntersection: null,
      timestampFrame: null,
      compositionFrame: null,
      compositionFrameScope: null,
      reason: null,
      metadata: null,
    };
    const samples = report.comparisons.filter(
      (sample: JsonRecord) => sample?.scenario === check.dataCase && sample?.phase === check.phase,
    );
    if (samples.length !== 1) {
      base.reason = samples.length
        ? 'Scenario and phase sample is ambiguous.'
        : 'Scenario and phase sample is missing.';
      return base;
    }
    const sample = samples[0];
    base.timestampFrame = Number.isFinite(sample.timestampFrame) ? sample.timestampFrame : null;
    base.compositionFrame = Number.isFinite(sample.compositionFrame)
      ? sample.compositionFrame
      : null;
    base.compositionFrameScope = sample.compositionFrameScope ?? null;
    if (
      sample.compositionFrameScope !== 'nominal-plan-not-observed' ||
      !Number.isFinite(sample.timestampFrame) ||
      !Number.isFinite(sample.compositionFrame)
    ) {
      base.reason = 'Required separate timestamp and nominal composition-frame labels are missing.';
      return base;
    }
    const sideSample = sample[check.side];
    const metrics = sideSample?.metrics;
    if (!metrics || metrics.side !== check.side || !Array.isArray(metrics.layers)) {
      base.reason = `The ${check.side} side has no retained DOM metrics.`;
      return base;
    }
    const findLayer = (name: string): JsonRecord | null => {
      const named = metrics.layers.filter((layer: JsonRecord) => layer?.name === name);
      if (named.length !== 1) return null;
      return named[0];
    };
    const fromLayer = findLayer(check.from.layer),
      toLayer = findLayer(check.to.layer);
    const fontAnchors = [
      { name: 'from', anchor: check.from, layer: fromLayer },
      { name: 'to', anchor: check.to, layer: toLayer },
    ].filter(({ anchor }) => anchor.minimumFontSizePx !== undefined);
    base.fontRequirements = fontAnchors.map(({ name, anchor }) => ({
      anchor: name,
      layer: anchor.layer,
      actual: null,
      expected: anchor.minimumFontSizePx,
      delta: null,
      tolerance: check.tolerancePx,
      units: 'CSS px',
      status: 'NOT_MEASURABLE',
      reason: 'Required text font size has not been measured.',
    }));
    if (!fromLayer || !toLayer) {
      base.reason = 'A named layer is missing or ambiguous in the retained sample.';
      return base;
    }
    const visibility = [
      visibilityState(fromLayer.hostStyle),
      visibilityState(toLayer.hostStyle),
      ...(check.from.box === 'textRange' ? [visibilityState(fromLayer.content)] : []),
      ...(check.to.box === 'textRange' ? [visibilityState(toLayer.content)] : []),
    ];
    if (visibility.includes('invalid')) {
      base.reason = 'Required display, visibility, or opacity metadata is missing or invalid.';
      return base;
    }
    if (visibility.includes('hidden')) {
      base.reason = 'A selected host or text content is hidden by display, visibility, or opacity.';
      return base;
    }
    const selectedTextLayers = [
      ...(check.from.box === 'textRange' ? [fromLayer] : []),
      ...(check.to.box === 'textRange' ? [toLayer] : []),
    ];
    if (selectedTextLayers.some((layer) => !familyFaceMatches(metrics, layer))) {
      base.reason =
        'Fonts are not explicitly loaded or the selected text family/weight has no matching loaded registered face.';
      return base;
    }
    for (const requirement of base.fontRequirements as JsonRecord[]) {
      const layer = requirement.anchor === 'from' ? fromLayer : toLayer;
      const actualFontSize = cssPixelFontSize(layer.content?.fontSize);
      requirement.actual = actualFontSize;
      requirement.delta = actualFontSize === null ? null : actualFontSize - requirement.expected;
      requirement.status =
        actualFontSize === null
          ? 'NOT_MEASURABLE'
          : actualFontSize >= requirement.expected - requirement.tolerance
            ? 'PASS'
            : 'FAIL';
      requirement.reason =
        actualFontSize === null
          ? 'Computed content fontSize is missing or not a finite positive CSS px value.'
          : requirement.status === 'FAIL'
            ? 'Applied content fontSize is below the minimum after tolerance.'
            : null;
    }
    const fontRequirements = base.fontRequirements as JsonRecord[];
    const fontFailed = fontRequirements.some((requirement) => requirement.status === 'FAIL');
    const fontUnmeasurable = fontRequirements.some(
      (requirement) => requirement.status === 'NOT_MEASURABLE',
    );
    const fromRect = layerRect(fromLayer, check.from.box),
      toRect = layerRect(toLayer, check.to.box);
    if (!fromRect.rect || !toRect.rect) {
      base.reason = fromRect.reason ?? toRect.reason;
      if (fontFailed) base.status = 'FAIL';
      return base;
    }
    const actual =
      edgeValue(toRect.rect, check.to.edge) - edgeValue(fromRect.rect, check.from.edge);
    const delta = actual - check.minimumGapPx;
    base.actual = actual;
    base.actualPx = actual;
    base.delta = delta;
    base.deltaPx = delta;
    base.gapStatus = actual >= check.minimumGapPx - check.tolerancePx ? 'PASS' : 'FAIL';
    base.status =
      base.gapStatus === 'FAIL' || fontFailed
        ? 'FAIL'
        : fontUnmeasurable
          ? 'NOT_MEASURABLE'
          : 'PASS';
    const failureReasons = [
      ...(base.gapStatus === 'FAIL'
        ? ['Measured signed edge gap is below the requested minimum beyond tolerance.']
        : []),
      ...fontRequirements
        .filter((requirement) => requirement.reason)
        .map((requirement) => `${requirement.anchor} anchor: ${requirement.reason}`),
    ];
    base.reason = failureReasons.length ? failureReasons.join(' ') : null;
    base.anchorRectIntersection = intersection(fromRect.rect, toRect.rect);
    if (check.from.box === 'textRange' && check.to.box === 'textRange')
      base.rangeRectIntersection = base.anchorRectIntersection;
    base.metadata = {
      fromRect: fromRect.rect,
      toRect: toRect.rect,
      fromHostStyle: fromLayer.hostStyle,
      toHostStyle: toLayer.hostStyle,
      fromContentMetadata: fromLayer.content ?? null,
      toContentMetadata: toLayer.content ?? null,
      clippingAndEffectsAreNotMeasured: true,
      glyphInkIsNotMeasured: true,
      ancestorClippingUnobserved: true,
    };
    return base;
  });
  const status = results.some((result) => result.status === 'FAIL')
    ? 'FAIL'
    : results.some((result) => result.status === 'NOT_MEASURABLE')
      ? 'NOT_MEASURABLE'
      : 'PASS';
  return {
    status,
    results,
    productionAccepted: false,
    scope: 'retained-dom-gap-and-content-font-size-css-px',
    bindings,
    provenance,
    limitations: [
      'The scenario label identifies the scheduled update case. Before its update phase, the DOM may still show the default payload.',
      'DOM Range and host rectangles are viewport CSS pixel axis-aligned bounds, not glyph ink, effects, or clipped painted pixels.',
      'Ancestor clipping and masks outside the selected host/content metadata are not observed; transforms remain rectangle bounds.',
      'Requested timestampFrame is a seek request; compositionFrame is nominal plan metadata, not an observed internal runtime frame.',
      'Loaded font-face family/weight does not prove glyph coverage or target broadcast renderer parity.',
      'Optional minimumFontSizePx checks the retained computed content fontSize in CSS pixels, not glyph ink, cap height, or visual legibility.',
      'Raster parity and authored numeric checks are independent and cannot grant this browser-layout result PASS.',
    ],
  };
}
