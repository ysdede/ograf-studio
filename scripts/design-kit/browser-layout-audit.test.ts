import { describe, expect, it } from 'vitest';
import {
  auditBrowserLayout,
  browserLayoutCheckSchema,
  browserLayoutChecksSchema,
  type BrowserLayoutCheck,
} from './browser-layout-audit';
import { buildRuntimeSamplePlan } from './imported-render-roundtrip';

const check = (overrides: Partial<BrowserLayoutCheck> = {}): BrowserLayoutCheck => ({
  id: 'home-name-to-score',
  dataCase: 'Maximum operator strings and score digits',
  phase: 'updated-HOLD-settled',
  side: 'imported',
  from: { layer: 'home-name', box: 'textRange', edge: 'right' },
  to: { layer: 'home-score', box: 'textRange', edge: 'left' },
  minimumGapPx: 0,
  tolerancePx: 0.001,
  ...overrides,
});

function layer(
  name: string,
  bounds: { x: number; y: number; width: number; height: number },
  options: Record<string, any> = {},
) {
  const fontFamily = options.fontFamily ?? '"Barlow Condensed", Arial, sans-serif';
  const fontWeight = options.fontWeight ?? '700';
  return {
    id: `id-${name}`,
    name,
    bounds: { ...bounds, right: bounds.x + bounds.width, bottom: bounds.y + bounds.height },
    hostStyle: {
      opacity: '1',
      display: 'block',
      visibility: 'visible',
      clipPath: 'none',
      maskImage: 'none',
      overflow: 'visible',
      ...(options.hostStyle ?? {}),
    },
    content: {
      opacity: '1',
      display: 'flex',
      visibility: 'visible',
      transform: 'none',
      clipPath: 'none',
      overflow: 'hidden',
      fontFamily,
      fontWeight,
      fontSize: '20px',
      lineHeight: '20px',
      textRanges: options.textRanges ?? [{ text: name, bounds: options.range ?? bounds }],
      ...(options.content ?? {}),
    },
  };
}

function report(layers: any[], options: Record<string, any> = {}): any {
  return {
    status: 'PAIRED_RASTER_EQUAL_SAMPLED_FRAMES',
    provenance: {
      editableMasterSha256Before: 'a'.repeat(64),
      zipSha256: 'b'.repeat(64),
      preserved: { key: 'value' },
    },
    comparisons: [
      {
        scenario: 'Maximum operator strings and score digits',
        phase: 'updated-HOLD-settled',
        timestampFrame: 37,
        compositionFrame: 28,
        compositionFrameScope: 'nominal-plan-not-observed',
        pixelComparison: { exactDecodedRgbaEquality: true },
        imported: {
          metrics: {
            side: 'imported',
            fontsStatus: 'loaded',
            fonts: [{ family: '"Barlow Condensed"', weight: '200 900', status: 'loaded' }],
            layers,
          },
        },
        source: { metrics: { side: 'source', fontsStatus: 'loaded', fonts: [], layers } },
        ...options,
      },
    ],
  };
}

describe('retained browser layout rectangle audit', () => {
  it('reproduces the scorebug signed overlap and rectangle intersection', () => {
    const input = report([
      layer(
        'home-name',
        { x: 466, y: 962, width: 237, height: 17 },
        { range: { x: 466, y: 962, width: 237, height: 17 } },
      ),
      layer(
        'home-score',
        { x: 668.375, y: 915.890625, width: 95.625, height: 77 },
        { range: { x: 668.375, y: 915.890625, width: 95.625, height: 77 } },
      ),
    ]);
    const result = auditBrowserLayout(input, [check()]);
    expect(result.status).toBe('FAIL');
    expect(result.results[0]).toMatchObject({
      status: 'FAIL',
      actual: -34.625,
      expected: 0,
      delta: -34.625,
      axis: 'x',
    });
    expect(result.results[0]?.rangeRectIntersection).toMatchObject({
      x: 668.375,
      y: 962,
      width: 34.625,
      height: 17,
      area: 588.625,
    });
    expect(result.results[0]?.metadata.glyphInkIsNotMeasured).toBe(true);
    expect(result.productionAccepted).toBe(false);
  });

  it.each([
    ['positive clearance', 5, 0, 'PASS'],
    ['exact threshold', 0, 0, 'PASS'],
    ['tolerance edge', -0.5, 0.5, 'PASS'],
    ['beyond tolerance', -0.5001, 0.5, 'FAIL'],
    ['negative overlap', -3, 0, 'FAIL'],
  ])('applies signed gap and tolerance for %s', (_label, actual, tolerance, expected) => {
    const from = layer('home-name', { x: 0, y: 0, width: 10, height: 10 });
    const to = layer('home-score', { x: 10 + actual, y: 0, width: 10, height: 10 });
    const result = auditBrowserLayout(report([from, to]), [check({ tolerancePx: tolerance })]);
    expect(result.results[0]?.status).toBe(expected);
    expect(result.results[0]?.actual).toBeCloseTo(actual, 10);
    expect(result.results[0]?.delta).toBeCloseTo(actual, 10);
  });

  it('enforces per-text-anchor applied font floors without allowing a passing gap to overwrite font failure', () => {
    const name = layer(
      'home-name',
      { x: 0, y: 0, width: 10, height: 10 },
      { content: { fontSize: '64px' } },
    );
    const score = layer(
      'home-score',
      { x: 20, y: 0, width: 10, height: 10 },
      { content: { fontSize: '61.8px' } },
    );
    const result = auditBrowserLayout(report([name, score]), [
      check({
        minimumGapPx: 0,
        from: { layer: 'home-name', box: 'textRange', edge: 'right', minimumFontSizePx: 64 } as any,
        to: { layer: 'home-score', box: 'textRange', edge: 'left', minimumFontSizePx: 64 } as any,
      }),
    ]);
    const resultRow = result.results[0];
    expect(resultRow?.status).toBe('FAIL');
    expect(resultRow?.gapStatus).toBe('PASS');
    expect(resultRow?.actual).toBe(10);
    expect(resultRow?.fontRequirements).toMatchObject([
      {
        anchor: 'from',
        actual: 64,
        expected: 64,
        delta: 0,
        tolerance: 0.001,
        units: 'CSS px',
        status: 'PASS',
      },
      {
        anchor: 'to',
        actual: 61.8,
        expected: 64,
        tolerance: 0.001,
        units: 'CSS px',
        status: 'FAIL',
      },
    ]);
    expect((resultRow?.fontRequirements as any[])[1]?.delta).toBeCloseTo(-2.2, 10);
    expect(resultRow?.reason).toContain('Applied content fontSize is below the minimum');
  });

  it('uses font tolerance and fails closed on missing or malformed CSS px while retaining measured gap', () => {
    const floorCheck = check({
      from: { layer: 'home-name', box: 'textRange', edge: 'right', minimumFontSizePx: 64 } as any,
    });
    const threshold = auditBrowserLayout(
      report([
        layer(
          'home-name',
          { x: 0, y: 0, width: 10, height: 10 },
          { content: { fontSize: '63.999px' } },
        ),
        layer('home-score', { x: 20, y: 0, width: 10, height: 10 }),
      ]),
      [floorCheck],
    );
    expect(threshold.results[0]?.status).toBe('PASS');
    expect(threshold.results[0]?.fontRequirements).toMatchObject([
      { actual: 63.999, expected: 64, tolerance: 0.001, status: 'PASS' },
    ]);
    expect((threshold.results[0]?.fontRequirements as any[])[0]?.delta).toBeCloseTo(-0.001, 10);

    for (const fontSize of [undefined, '61.8', 'Infinitypx', '0px', 'NaNpx']) {
      const input = report([
        layer('home-name', { x: 0, y: 0, width: 10, height: 10 }, { content: { fontSize } }),
        layer('home-score', { x: 20, y: 0, width: 10, height: 10 }),
      ]);
      const result = auditBrowserLayout(input, [floorCheck]);
      expect(result.results[0]).toMatchObject({
        status: 'NOT_MEASURABLE',
        gapStatus: 'PASS',
        actual: 10,
        fontRequirements: [
          { actual: null, expected: 64, status: 'NOT_MEASURABLE', units: 'CSS px' },
        ],
      });
      expect(result.results[0]?.reason).toContain(
        'fontSize is missing or not a finite positive CSS px value',
      );
    }
  });

  it('measures host-to-text insets on all axes and preserves clipping and transform metadata', () => {
    const host = layer(
      'home-name',
      { x: 20, y: 30, width: 100, height: 60 },
      {
        hostStyle: { overflow: 'hidden', maskImage: 'url(#m)' },
        content: { transform: 'matrix(1, 0, 0, 1, 3, 4)', clipPath: 'inset(1px)' },
      },
    );
    const text = layer('home-score', { x: 25, y: 35, width: 40, height: 20 });
    const axes: Array<
      [string, 'host' | 'textRange', EdgeForTest, string, 'host' | 'textRange', EdgeForTest, number]
    > = [
      ['home-name', 'host', 'left', 'home-score', 'textRange', 'left', 5],
      ['home-score', 'textRange', 'right', 'home-name', 'host', 'right', 55],
      ['home-name', 'host', 'top', 'home-score', 'textRange', 'top', 5],
      ['home-score', 'textRange', 'bottom', 'home-name', 'host', 'bottom', 35],
    ];
    for (const [fromLayer, fromBox, fromEdge, toLayer, toBox, toEdge, expected] of axes) {
      const result = auditBrowserLayout(report([host, text]), [
        check({
          from: { layer: fromLayer, box: fromBox, edge: fromEdge },
          to: { layer: toLayer, box: toBox, edge: toEdge },
          minimumGapPx: expected,
        }),
      ]);
      expect(result.status).toBe('PASS');
      const meta = result.results[0]?.metadata;
      const hostMeta = fromBox === 'host' ? meta.fromHostStyle : meta.toHostStyle;
      const contentMeta = fromBox === 'host' ? meta.fromContentMetadata : meta.toContentMetadata;
      expect(hostMeta.overflow).toBe('hidden');
      expect(hostMeta.maskImage).toBe('url(#m)');
      expect(contentMeta.transform).toContain('matrix');
      expect(contentMeta.clipPath).toBe('inset(1px)');
    }
  });

  it('fails closed for absent or duplicated samples/layers and absent side evidence', () => {
    const layers = [
      layer('home-name', { x: 0, y: 0, width: 10, height: 10 }),
      layer('home-score', { x: 20, y: 0, width: 10, height: 10 }),
    ];
    expect(
      auditBrowserLayout(report(layers, { phase: 'IN-start' }), [check()]).results[0]?.status,
    ).toBe('NOT_MEASURABLE');
    expect(auditBrowserLayout(report(layers, { extra: 1 }), [check()]).results[0]?.status).toBe(
      'PASS',
    );
    const duplicateSample = report(layers);
    duplicateSample.comparisons.push(structuredClone(duplicateSample.comparisons[0]));
    expect(auditBrowserLayout(duplicateSample, [check()]).results[0]?.status).toBe(
      'NOT_MEASURABLE',
    );
    expect(
      auditBrowserLayout(report([layers[0], layers[0], layers[1]]), [check()]).results[0]?.status,
    ).toBe('NOT_MEASURABLE');
    expect(
      auditBrowserLayout(report(layers, { imported: null }), [check()]).results[0]?.status,
    ).toBe('NOT_MEASURABLE');
  });

  it('rejects empty, multiple, zero and nonfinite ranges; hidden or loading-font samples never pass', () => {
    const goodName = layer('home-name', { x: 0, y: 0, width: 10, height: 10 });
    const score = layer('home-score', { x: 20, y: 0, width: 10, height: 10 });
    for (const textRanges of [
      [],
      [goodName.content.textRanges[0], goodName.content.textRanges[0]],
      [{ text: 'x', bounds: { x: 0, y: 0, width: 0, height: 10 } }],
      [{ text: 'x', bounds: { x: Infinity, y: 0, width: 1, height: 1 } }],
    ]) {
      expect(
        auditBrowserLayout(
          report([
            layer('home-name', { x: 0, y: 0, width: 10, height: 10 }, { textRanges }),
            score,
          ]),
          [check()],
        ).results[0]?.status,
      ).toBe('NOT_MEASURABLE');
    }
    for (const hostStyle of [{ opacity: '0' }, { display: 'none' }, { visibility: 'hidden' }])
      expect(
        auditBrowserLayout(
          report([layer('home-name', { x: 0, y: 0, width: 10, height: 10 }, { hostStyle }), score]),
          [check()],
        ).results[0]?.status,
      ).toBe('NOT_MEASURABLE');
    expect(
      auditBrowserLayout(
        report([
          layer(
            'home-name',
            { x: 0, y: 0, width: 10, height: 10 },
            { hostStyle: { visibility: 'partially-visible' } },
          ),
          score,
        ]),
        [check()],
      ).results[0],
    ).toMatchObject({
      status: 'NOT_MEASURABLE',
      reason: expect.stringContaining('metadata is missing or invalid'),
    });
    expect(
      auditBrowserLayout(
        report([
          layer(
            'home-name',
            { x: 0, y: 0, width: 10, height: 10 },
            { hostStyle: { opacity: undefined, display: 'block', visibility: 'visible' } },
          ),
          score,
        ]),
        [check()],
      ).results[0],
    ).toMatchObject({
      status: 'NOT_MEASURABLE',
      reason: expect.stringContaining('metadata is missing or invalid'),
    });
    expect(
      auditBrowserLayout(
        report([
          layer(
            'home-name',
            { x: 0, y: 0, width: 10, height: 10 },
            { content: { opacity: 'NaN' } },
          ),
          score,
        ]),
        [check()],
      ).results[0]?.status,
    ).toBe('NOT_MEASURABLE');
    const unloaded = report([goodName, score]);
    unloaded.comparisons[0].imported.metrics.fontsStatus = 'loading';
    expect(auditBrowserLayout(unloaded, [check()]).results[0]?.status).toBe('NOT_MEASURABLE');
    const unmatched = report([goodName, score]);
    unmatched.comparisons[0].imported.metrics.fonts[0].family = 'Other';
    expect(auditBrowserLayout(unmatched, [check()]).results[0]?.status).toBe('NOT_MEASURABLE');
  });

  it('preserves clocks/provenance and does not accept unrelated raster parity', () => {
    const input = report([
      layer('home-name', { x: 0, y: 0, width: 10, height: 10 }),
      layer('home-score', { x: 20, y: 0, width: 10, height: 10 }),
    ]);
    input.retainedArtifactSha256 = 'invalid-hash';
    const result = auditBrowserLayout(input, [check()]);
    expect(result.results[0]).toMatchObject({
      timestampFrame: 37,
      compositionFrame: 28,
      compositionFrameScope: 'nominal-plan-not-observed',
      scenarioMeaning: expect.stringContaining('Scheduled update'),
    });
    expect(result.bindings).toMatchObject({
      sourceDesignSha256: null,
      editableMasterSha256: 'a'.repeat(64),
      exportedZipSha256: 'b'.repeat(64),
      importedRenderReportHashKind: 'canonical-report-object-sha256',
    });
    expect(result.bindings.importedRenderReportSha256).toMatch(/^[a-f0-9]{64}$/);
    expect(result.provenance).toEqual(input.provenance);
    expect(result.status).toBe('PASS');
    input.retainedArtifactSha256 = 'c'.repeat(64);
    input.sourceDesignSha256 = 'd'.repeat(64);
    const exact = auditBrowserLayout(input, [check()]);
    expect(exact.bindings).toMatchObject({
      sourceDesignSha256: 'd'.repeat(64),
      editableMasterSha256: 'a'.repeat(64),
      importedRenderReportSha256: 'c'.repeat(64),
      importedRenderReportHashKind: 'caller-supplied-retained-artifact-sha256',
    });
    const mixed = auditBrowserLayout(input, [
      check(),
      check({ id: 'missing', dataCase: 'missing' }),
    ]);
    expect(mixed.status).toBe('NOT_MEASURABLE');
    expect(mixed.productionAccepted).toBe(false);
  });

  it('strictly validates check fields, unique IDs, and compatible axes', () => {
    expect(browserLayoutCheckSchema.safeParse(check({ extra: true } as any)).success).toBe(false);
    expect(browserLayoutChecksSchema.safeParse([check(), check()]).success).toBe(false);
    expect(
      browserLayoutCheckSchema.safeParse(
        check({ to: { layer: 'home-score', box: 'textRange', edge: 'top' } }),
      ).success,
    ).toBe(false);
    expect(browserLayoutCheckSchema.safeParse(check({ tolerancePx: 1.01 })).success).toBe(false);
    expect(
      browserLayoutCheckSchema.safeParse(
        check({
          from: { layer: 'home-name', box: 'host', edge: 'right', minimumFontSizePx: 12 } as any,
        }),
      ).success,
    ).toBe(false);
    expect(
      browserLayoutCheckSchema.safeParse(
        check({
          from: {
            layer: 'home-name',
            box: 'textRange',
            edge: 'right',
            minimumFontSizePx: 0,
          } as any,
        }),
      ).success,
    ).toBe(false);
    expect(
      browserLayoutCheckSchema.safeParse(
        check({
          from: {
            layer: 'home-name',
            box: 'textRange',
            edge: 'right',
            minimumFontSizePx: Infinity,
          } as any,
        }),
      ).success,
    ).toBe(false);
    expect(
      browserLayoutCheckSchema.safeParse(
        check({
          from: {
            layer: 'home-name',
            box: 'textRange',
            edge: 'right',
            minimumFontSizePx: 64,
          } as any,
        }),
      ).success,
    ).toBe(true);
  });

  it('keeps the accepted phase vocabulary synchronized with the retained sample-plan builder', () => {
    const frames = { start: 0, preHold: 14, hold: 28, midOut: 40, end: 46 };
    const observed = [
      ...new Set(
        [...buildRuntimeSamplePlan(frames, 0), ...buildRuntimeSamplePlan(frames, 4)].map(
          (sample) => sample.phase,
        ),
      ),
    ].sort();
    const expected = [
      'IN-preHOLD',
      'IN-start',
      'OUT-end',
      'OUT-midpoint',
      'OUT-start',
      'update-midpoint',
      'update-start-at-HOLD',
      'updated-HOLD-settled',
    ].sort();
    expect(observed).toEqual(expected);
    for (const phase of observed)
      expect(
        browserLayoutCheckSchema.safeParse(check({ phase: phase as BrowserLayoutCheck['phase'] }))
          .success,
      ).toBe(true);
  });
});

type EdgeForTest = 'left' | 'right' | 'top' | 'bottom';

describe('layout audit evidence boundaries', () => {
  it('labels an asserted report digest as caller-supplied without claiming byte verification', () => {
    const input = report([
      layer('home-name', { x: 0, y: 0, width: 10, height: 10 }),
      layer('home-score', { x: 20, y: 0, width: 10, height: 10 }),
    ]);
    input.retainedArtifactSha256 = 'f'.repeat(64);
    const result = auditBrowserLayout(input, [check()]);
    expect(result.bindings.importedRenderReportHashKind).toBe(
      'caller-supplied-retained-artifact-sha256',
    );
    expect(result.bindings.importedRenderReportBytesVerifiedByAudit).toBe(false);
  });
  it('keeps a measured failure as aggregate FAIL even when another check is unmeasurable', () => {
    const input = report([
      layer('home-name', { x: 0, y: 0, width: 10, height: 10 }),
      layer('home-score', { x: 5, y: 0, width: 10, height: 10 }),
    ]);
    const result = auditBrowserLayout(input, [
      check(),
      check({ id: 'missing-case', dataCase: 'missing' }),
    ]);
    expect(result.results.map((x) => x.status)).toEqual(['FAIL', 'NOT_MEASURABLE']);
    expect(result.status).toBe('FAIL');
  });
});
