import { describe, expect, it } from 'vitest';
import {
  selectPairedRenderScenarios,
  attachBrowserLayoutAudit,
  compareNativeResourceDescriptors,
  buildRuntimeSamplePlan,
  compareFullJson,
  compareRgbaPixels,
  createOwnedPagePair,
  runImportedRenderRoundTrip,
  stableJson,
  summarizeAlpha,
  verifyRuntimePrefixBytes,
} from './imported-render-roundtrip';
import { browserLayoutChecksSchema } from './browser-layout-audit';

describe('imported render round-trip evidence helpers', () => {
  it('requires byte exact runtime provenance, not text or metadata identity', () => {
    const runtime = Uint8Array.from([0x61, 0x0a, 0x62]);
    expect(verifyRuntimePrefixBytes(Uint8Array.from([0x61, 0x0a, 0x62, 0x7b]), runtime)).toBe(true);
    expect(verifyRuntimePrefixBytes(Uint8Array.from([0x61, 0x0d, 0x62, 0x7b]), runtime)).toBe(
      false,
    );
    expect(verifyRuntimePrefixBytes(Uint8Array.from([0x61, 0x0a]), runtime)).toBe(false);
  });

  it('compares descriptor evidence independent of object property insertion order', () => {
    expect(stableJson({ width: 10, fonts: [{ family: 'Archivo', weight: 700 }] })).toBe(
      stableJson({ fonts: [{ weight: 700, family: 'Archivo' }], width: 10 }),
    );
  });

  it('does not ignore descriptor fields outside the former selected-field projection', () => {
    const baseline = {
      backgroundColor: '#101820',
      updateInterruption: 'queue',
      mediaCues: [{ id: 'cue-a', source: 'clip-a' }],
      collections: [{ id: 'collection-a', capacity: 2 }],
      paintOrder: ['layer-a', 'layer-b'],
      stepKeyframeIds: ['step-a'],
      endKeyframeId: 'end-a',
      customActions: [{ id: 'action-a' }],
      layers: [
        {
          id: 'layer-a',
          keyframes: [{ frame: 8, easing: 'cubic-in' }],
          effects: [{ type: 'blur', radius: 2 }],
        },
      ],
    };
    const omittedFields: Array<(candidate: typeof baseline) => void> = [
      (candidate) => {
        candidate.backgroundColor = '#ffffff';
      },
      (candidate) => {
        candidate.updateInterruption = 'replace';
      },
      (candidate) => {
        candidate.mediaCues[0]!.source = 'clip-b';
      },
      (candidate) => {
        candidate.collections[0]!.capacity = 3;
      },
      (candidate) => {
        candidate.paintOrder.reverse();
      },
      (candidate) => {
        candidate.stepKeyframeIds[0] = 'step-b';
      },
      (candidate) => {
        candidate.endKeyframeId = 'end-b';
      },
      (candidate) => {
        candidate.customActions[0]!.id = 'action-b';
      },
      (candidate) => {
        candidate.layers[0]!.keyframes[0]!.easing = 'linear';
      },
      (candidate) => {
        candidate.layers[0]!.effects[0]!.radius = 3;
      },
    ];
    for (const mutate of omittedFields) {
      const changed = structuredClone(baseline);
      mutate(changed);
      expect(compareFullJson(baseline, changed).equal).toBe(false);
      expect(compareFullJson(baseline, changed).differences.length).toBeGreaterThan(0);
    }
  });

  it('maps authored OUT and End positions after the settled update and scheduled stop', () => {
    expect(
      buildRuntimeSamplePlan({ start: 0, preHold: 14, hold: 28, midOut: 40, end: 46 }, 9),
    ).toEqual([
      { phase: 'IN-start', timestampFrame: 0, compositionFrame: 0 },
      { phase: 'IN-preHOLD', timestampFrame: 14, compositionFrame: 14 },
      { phase: 'update-start-at-HOLD', timestampFrame: 28, compositionFrame: 28 },
      { phase: 'update-midpoint', timestampFrame: 32, compositionFrame: 28 },
      { phase: 'updated-HOLD-settled', timestampFrame: 37, compositionFrame: 28 },
      { phase: 'OUT-start', timestampFrame: 38, compositionFrame: 28 },
      { phase: 'OUT-midpoint', timestampFrame: 50, compositionFrame: 40 },
      { phase: 'OUT-end', timestampFrame: 56, compositionFrame: 46 },
    ]);
  });

  it('counts transparent, partial-alpha, and opaque pixels with visible alpha bounds', () => {
    const rgba = Uint8Array.from([0, 0, 0, 0, 10, 20, 30, 64, 40, 50, 60, 255, 0, 0, 0, 0]);
    expect(summarizeAlpha(rgba, 2, 2)).toEqual({
      transparentPixels: 2,
      partialAlphaPixels: 1,
      opaquePixels: 1,
      nonTransparentBounds: { x: 0, y: 0, width: 2, height: 2 },
      partialAlphaBounds: { x: 1, y: 0, width: 1, height: 1 },
    });
  });

  it('closes the first owned page if creation of its pair fails', async () => {
    let creationCount = 0;
    let closeCount = 0;
    const failure = new Error('second page could not be created');
    const context = {
      newPage: async () => {
        creationCount += 1;
        if (creationCount === 1) {
          return {
            close: async () => {
              closeCount += 1;
            },
          };
        }
        throw failure;
      },
    };
    await expect(createOwnedPagePair(context)).rejects.toBe(failure);
    expect(closeCount).toBe(1);
  });

  it('reports exact decoded RGBA equality and a null change box', () => {
    const pixels = Uint8Array.from([0, 10, 20, 255, 30, 40, 50, 255]);
    expect(compareRgbaPixels(pixels, pixels.slice(), 2, 1)).toMatchObject({
      exactDecodedRgbaEquality: true,
      decodedPixelCount: 2,
      changedPixelCount: 0,
      changedPixelBounds: null,
      maxChannelDelta: 0,
    });
  });

  it('counts differing pixels and bounds their raster region', () => {
    const left = new Uint8Array(4 * 3 * 2);
    const right = left.slice();
    right[(1 * 3 + 2) * 4 + 1] = 1;
    right[(0 * 3 + 1) * 4 + 3] = 255;
    expect(compareRgbaPixels(left, right, 3, 2)).toMatchObject({
      exactDecodedRgbaEquality: false,
      decodedPixelCount: 6,
      changedPixelCount: 2,
      changedPixelBounds: { x: 1, y: 0, width: 2, height: 2 },
      maxChannelDelta: 255,
    });
  });

  it('rejects pixel buffers that do not fit the declared raster size', () => {
    expect(() => compareRgbaPixels(new Uint8Array(3), new Uint8Array(3), 1, 1)).toThrow(
      /dimensions/,
    );
  });
});

describe('paired raster evidence filenames', () => {
  it('keeps the observed Windows pilot evidence paths below MAX_PATH', async () => {
    const { pairedRasterFilename } = await import('./imported-render-roundtrip');
    const cases = [
      {
        pilot: 'editorial-paper-lower-third-pilot-20261001',
        name: 'Turkish representative with accent override',
        frame: 14,
        phase: 'IN-preHOLD',
      },
      {
        pilot: 'editorial-paper-breaking-news-pilot-20261001',
        name: 'Schema-valid maximum strings for every rendered text leaf timestamp format is not constrained',
        frame: 37,
        phase: 'updated-HOLD-settled',
      },
    ];
    for (const example of cases) {
      const directory = `N:/github/ysdede/ograf-studio-dev/design-workspaces/${example.pilot}/evidence/imported-render-2026-10-02T05-06-33-112Z-4dfe2f37-85e8-4f2b-82cd-97c8aeb4bda4`;
      const filename = pairedRasterFilename(
        6,
        example.name,
        'imported',
        example.frame,
        example.phase,
      );
      // Git on Windows rejected a 260-character path in this real workflow.
      expect((directory + '/' + filename).length).toBeLessThan(260);
      expect(filename).not.toMatch(/[\\/]/);
    }
  });

  it('confines authored labels to a single filename component', async () => {
    const { pairedRasterFilename } = await import('./imported-render-roundtrip');
    expect(pairedRasterFilename(0, '../another-design/unsafe', 'source', 28)).toBe(
      '0--another-design-unsafe-source-frame-28.png',
    );
  });
  it('keeps normalized label collisions distinct by scenario index', async () => {
    const { pairedRasterFilename } = await import('./imported-render-roundtrip');
    expect(pairedRasterFilename(0, 'Turkish / empty', 'source', 28)).not.toBe(
      pairedRasterFilename(1, 'Turkish ? empty', 'source', 28),
    );
  });
});

describe('actual imported-render native descriptor comparison', () => {
  const face = (id: string, licenseName = 'OFL 1.1') => ({
    fonts: [
      {
        family: 'Face',
        source: 'asset:' + id,
        licenseSource: 'licenses/' + id + '-LICENSE.txt',
        licenseName,
      },
    ],
  });
  const assets = (id: string, licenseText = '\uFEFFExact license\n') => [
    { id, kind: 'font' as const, dataUri: 'data:font/woff2;base64,AAAA', licenseText },
  ];
  it('distinguishes strict package paths from semantically identical imported license resources', () => {
    const left = face('old'),
      right = face('new');
    expect(compareFullJson(left, right).equal).toBe(false);
    expect(compareNativeResourceDescriptors(left, assets('old'), right, assets('new')).equal).toBe(
      true,
    );
  });
  it('keeps exact license text, BOM, name and descriptor differences visible', () => {
    const left = face('old');
    expect(
      compareNativeResourceDescriptors(
        left,
        assets('old'),
        face('new'),
        assets('new', 'Exact license\n'),
      ).equal,
    ).toBe(false);
    expect(
      compareNativeResourceDescriptors(left, assets('old'), face('new', 'OFL 1.1.'), assets('new'))
        .equal,
    ).toBe(false);
    expect(
      compareNativeResourceDescriptors(
        { ...left, width: 1920 },
        assets('old'),
        { ...face('new'), width: 1919 },
        assets('new'),
      ).equal,
    ).toBe(false);
  });
});

describe('optional browser layout result attachment', () => {
  const hostLayer = (name: string, x: number) => ({
    id: `id-${name}`,
    name,
    bounds: { x, y: 0, width: 20, height: 20, right: x + 20, bottom: 20 },
    hostStyle: {
      opacity: '1',
      display: 'block',
      visibility: 'visible',
      clipPath: 'none',
      maskImage: 'none',
      overflow: 'visible',
    },
    content: null,
  });
  const retainedReport = (): any => ({
    status: 'PAIRED_RASTER_EQUAL_SAMPLED_FRAMES',
    gates: { rasterParity: 'paired pixels equal', browserLayout: 'not-declared/not-run' },
    comparisons: [
      {
        scenario: 'scheduled-update',
        phase: 'updated-HOLD-settled',
        timestampFrame: 37,
        compositionFrame: 28,
        compositionFrameScope: 'nominal-plan-not-observed',
        pixelComparison: { exactDecodedRgbaEquality: true },
        imported: {
          metrics: {
            side: 'imported',
            fontsStatus: 'loaded',
            fonts: [],
            layers: [hostLayer('left', 0), hostLayer('right', 10)],
          },
        },
        source: null,
      },
    ],
  });
  const checkFor = (dataCase: string) =>
    browserLayoutChecksSchema.parse([
      {
        id: 'host-spacing',
        dataCase,
        phase: 'updated-HOLD-settled',
        side: 'imported',
        from: { layer: 'left', box: 'host', edge: 'right' },
        to: { layer: 'right', box: 'host', edge: 'left' },
        minimumGapPx: 0,
      },
    ]);

  it('attaches a separate failed DOM check without changing exact raster parity state', () => {
    const report = retainedReport();
    report.sourceDesignSha256 = 'd'.repeat(64);
    report.provenance = { zipSha256: 'b'.repeat(64), editableMasterSha256Before: 'a'.repeat(64) };
    const result = attachBrowserLayoutAudit(report, checkFor('scheduled-update'));
    expect(result).toMatchObject({ status: 'FAIL', productionAccepted: false });
    expect(result?.results[0]).toMatchObject({
      status: 'FAIL',
      actual: -10,
      expected: 0,
      delta: -10,
    });
    expect(result?.bindings).toMatchObject({
      sourceDesignSha256: 'd'.repeat(64),
      editableMasterSha256: 'a'.repeat(64),
      exportedZipSha256: 'b'.repeat(64),
    });
    expect(report.status).toBe('PAIRED_RASTER_EQUAL_SAMPLED_FRAMES');
    expect(report.gates.browserLayout).toBe('FAIL');
    expect(report.comparisons[0]?.pixelComparison.exactDecodedRgbaEquality).toBe(true);
    expect(report.browserLayoutAudit).toBe(result);
  });

  it('does not synthesize a default scenario sample and leaves the audit absent when omitted', () => {
    const report = retainedReport();
    const result = attachBrowserLayoutAudit(report, checkFor('default'));
    expect(result?.status).toBe('NOT_MEASURABLE');
    expect(result?.results[0]?.reason).toMatch(/sample is missing/);
    const withoutChecks = retainedReport();
    expect(attachBrowserLayoutAudit(withoutChecks)).toBeNull();
    expect(withoutChecks.gates.browserLayout).toBe('not-declared/not-run');
    expect(withoutChecks).not.toHaveProperty('browserLayoutAudit');
    expect(() => attachBrowserLayoutAudit(retainedReport(), [])).toThrow();
  });

  it('rejects a malformed caller supplied source design digest before reading artifacts', async () => {
    await expect(
      runImportedRenderRoundTrip({ sourceDesignSha256: 'not-a-sha256' } as any),
    ).rejects.toThrow(/sourceDesignSha256/);
  });
});

describe('paired rendering scenario coverage', () => {
  const baseline = { name: 'default', payload: { headline: 'Representative' } };
  const update = { name: 'Turkish', payload: { headline: 'İstanbul' } };
  it('actually schedules the baseline payload when a declared layout check requires it', () => {
    const cases = [baseline, update];
    const before = structuredClone(cases);
    const selected = selectPairedRenderScenarios(cases, [{ dataCase: 'default' }]);
    expect(selected).toEqual([baseline, update]);
    expect(selected[0]).toBe(baseline);
    expect(cases).toEqual(before);
    expect(
      buildRuntimeSamplePlan({ start: 0, preHold: 12, hold: 24, midOut: 36, end: 42 }, 6).some(
        (sample) => sample.phase === 'updated-HOLD-settled',
      ),
    ).toBe(true);
  });
  it('keeps the existing update scenarios when no baseline check is declared', () => {
    expect(selectPairedRenderScenarios([baseline, update])).toEqual([update]);
    expect(selectPairedRenderScenarios([baseline, update], [{ dataCase: 'Turkish' }])).toEqual([
      update,
    ]);
  });
  it('keeps a real baseline-only schedule and rejects a missing baseline', () => {
    expect(selectPairedRenderScenarios([baseline])).toEqual([baseline]);
    expect(selectPairedRenderScenarios([baseline], [{ dataCase: 'default' }])).toEqual([baseline]);
    expect(() => selectPairedRenderScenarios([update])).toThrow(/default/);
  });
});
