import fs from 'node:fs/promises';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { repo, kitDirectory, sourceIdentity } from './kit';

const args = process.argv.slice(2);
function option(name: string) {
  const at = args.indexOf(name);
  if (at < 0 || !args[at + 1]) throw new Error(`Required ${name}`);
  return args[at + 1]!;
}

const mcp = new URL(option('--mcp'));
const editor = new URL(option('--editor'));
for (const url of [mcp, editor]) {
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    ['4318', '5173'].includes(url.port)
  ) {
    throw new Error(
      'Use dedicated loopback endpoints, excluding user service ports 4318 and 5173.',
    );
  }
}

const directory = path.join(
  kitDirectory,
  'reports/overflow-wrap-browser-probe',
  new Date().toISOString().replace(/[:.]/g, '-'),
);
await fs.mkdir(directory, { recursive: true });
const report: any = {
  startedAt: new Date().toISOString(),
  source: await sourceIdentity(),
  snapshot: { editor: editor.href, mcp: mcp.href, viewport: { width: 1920, height: 1080 } },
  scope:
    'Focused DOM text-wrap regressions using the served development source; not a visual approval or renderer-parity certification.',
  status: 'RUNNING',
  checks: [],
  rows: [],
  fonts: [],
  browserErrors: [],
};
const playwright = createRequire(import.meta.url)(path.resolve(option('--playwright-module')));
let browser: any;

try {
  const healthResponse = await fetch(new URL('/health', mcp), {
    signal: AbortSignal.timeout(5000),
  });
  if (!healthResponse.ok) throw new Error(`MCP health returned HTTP ${healthResponse.status}.`);
  const health = await healthResponse.json();
  if ((await fs.realpath(health.workspaceRoot)) !== (await fs.realpath(repo))) {
    throw new Error(`Wrong MCP workspace identity: ${health.workspaceRoot}`);
  }
  report.mcpIdentity = { workspaceRoot: await fs.realpath(health.workspaceRoot) };

  const relative =
    'fixtures/ograf-fonts/source-serif-4/SourceSerif4opszwght.ttf';
  const fontBytes = await fs.readFile(path.join(repo, relative));
  const fonts = [
    {
      family: 'Source Serif 4',
      weight: '200 900',
      path: relative,
      sha256: createHash('sha256').update(fontBytes).digest('hex'),
      data: `data:font/ttf;base64,${fontBytes.toString('base64')}`,
    },
  ];
  report.fonts = fonts.map(({ data: _data, ...font }) => font);

  browser = await playwright.chromium.launch({
    executablePath: option('--executable'),
    headless: true,
    args: ['--disable-gpu'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (error: Error) => report.browserErrors.push(error.message));
  await page.addInitScript('globalThis.__name = (target) => target;');
  await page.goto(editor.href, { waitUntil: 'networkidle', timeout: 45000 });

  const result = await page.evaluate(
    async ({ sourceRoot, fontFaces }: any) => {
      const runtime = await import(`/@fs/${sourceRoot}/packages/ograf-runtime/src/index.ts`);
      const model = await import(`/@fs/${sourceRoot}/packages/scene-model/src/index.ts`);
      for (const item of fontFaces) {
        const face = new FontFace(item.family, `url("${item.data}")`, {
          weight: item.weight,
          style: 'normal',
        });
        await face.load();
        document.fonts.add(face);
      }
      await document.fonts.ready;
      const fontReady = document.fonts.check('600 52px "Source Serif 4"');
      const settle = () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      const sourceText = 'W'.repeat(64);
      const rows: any[] = [];

      async function render(
        name: string,
        overrides: Record<string, unknown>,
        width: number,
        height: number,
        frame = 60,
      ) {
        const element = model.createTextElement({
          content: sourceText,
          fontFamily: 'Source Serif 4',
          fontSize: 52,
          fontWeight: 600,
          lineHeight: 1.02,
          minFontSize: 44,
          autoFit: 'shrink-to-fit',
          overflowWrap: 'normal',
          overflowPolicy: 'visible',
          color: '#ffffff',
          verticalAlign: 'middle',
          language: 'tr',
          ...overrides,
        });
        const host = document.createElement('div');
        Object.assign(host.style, {
          position: 'fixed',
          left: '20px',
          top: '20px',
          width: `${width}px`,
          height: `${height}px`,
          background: '#152028',
        });
        document.body.append(host);
        try {
          runtime.renderElementContent(host, element, frame, { frameRate: 60 });
          await runtime.waitForElementContentReady(host);
          await settle();
          const content = host.firstElementChild as HTMLElement;
          const flow = content.querySelector('[data-ograf-text-flow]') as HTMLElement | null;
          const rangeRoot = flow ?? content;
          const rects: DOMRect[] = [];
          const walker = document.createTreeWalker(rangeRoot, NodeFilter.SHOW_TEXT);
          for (let node = walker.nextNode(); node; node = walker.nextNode()) {
            if (!node.textContent) continue;
            const range = document.createRange();
            range.selectNodeContents(node);
            rects.push(
              ...[...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0),
            );
            range.detach();
          }
          const origin = host.getBoundingClientRect();
          const left = rects.length
            ? Math.min(...rects.map((rect) => rect.left)) - origin.left
            : null;
          const top = rects.length ? Math.min(...rects.map((rect) => rect.top)) - origin.top : null;
          const right = rects.length
            ? Math.max(...rects.map((rect) => rect.right)) - origin.left
            : null;
          const bottom = rects.length
            ? Math.max(...rects.map((rect) => rect.bottom)) - origin.top
            : null;
          const lineTops = [
            ...new Set(rects.map((rect) => Math.round((rect.top - origin.top) * 2) / 2)),
          ];
          const renderedText = flow?.textContent ?? content.textContent ?? '';
          const runs = Array.isArray(overrides.runs)
            ? (overrides.runs as Array<{ text: string }>)
            : null;
          const expectedText = runs
            ? runs.map((run) => run.text).join('')
            : typeof overrides.content === 'string'
              ? overrides.content
              : sourceText;
          const animatedSegments = [
            ...(flow?.querySelectorAll('[data-ograf-text-segment]') ?? []),
          ].map((segment) => segment.textContent ?? '');
          const row = {
            name,
            frame,
            box: { width, height },
            authored: {
              content: element.content,
              fontSize: element.fontSize,
              minFontSize: element.minFontSize,
              fontWeight: element.fontWeight,
              lineHeight: element.lineHeight,
              overflowWrap: element.overflowWrap,
              autoFit: element.autoFit,
              overflowPolicy: element.overflowPolicy,
            },
            bounds: { left, top, right, bottom },
            appliedFontSize: Number(content.dataset.ografAppliedFontSize ?? element.fontSize),
            degenerate: content.dataset.ografFitDegenerate === 'true',
            computedFamily: getComputedStyle(content).fontFamily,
            computedOverflowWrap: getComputedStyle(flow ?? content).overflowWrap,
            computedWhiteSpace: getComputedStyle(flow ?? content).whiteSpace,
            computedTextOverflow: getComputedStyle(flow ?? content).textOverflow,
            fullTextFits:
              left !== null &&
              top !== null &&
              right !== null &&
              bottom !== null &&
              left >= -0.001 &&
              top >= -0.001 &&
              right <= width + 0.001 &&
              bottom <= height + 0.001,
            horizontalOverflow: right !== null && right > width + 0.001,
            verticalOverflow: bottom !== null && bottom > height + 0.001,
            rangeRectCount: rects.length,
            lineCount: lineTops.length,
            lineTops,
            renderedText,
            expectedText,
            unchangedText: renderedText === expectedText,
            animatedSegments,
            scrollWidth: (flow ?? content).scrollWidth,
            clientWidth: (flow ?? content).clientWidth,
          };
          rows.push(row);
          return row;
        } finally {
          runtime.disposeElementContent(host);
          host.remove();
        }
      }

      const checks: any[] = [];
      const normal112 = await render('normal-overflow-112', {}, 1492, 112);
      checks.push({
        id: 'normal-preserves-overflow',
        pass: normal112.horizontalOverflow && normal112.degenerate && normal112.unchangedText,
        actual: normal112,
      });

      const anywhere112 = await render(
        'anywhere-measure-112',
        { overflowWrap: 'anywhere' },
        1492,
        112,
      );
      checks.push({
        id: 'anywhere-112-measured-without-fit-assumption',
        pass:
          anywhere112.appliedFontSize >= 44 &&
          Number.isFinite(anywhere112.bounds.right) &&
          anywhere112.unchangedText &&
          anywhere112.lineCount >= 2,
        actual: anywhere112,
      });

      const anywhere124 = await render('anywhere-fit-124', { overflowWrap: 'anywhere' }, 1492, 124);
      checks.push({
        id: 'anywhere-fits-at-minimum-or-larger-in-two-lines',
        pass:
          anywhere124.fullTextFits &&
          anywhere124.appliedFontSize >= 44 &&
          !anywhere124.degenerate &&
          anywhere124.lineCount === 2 &&
          anywhere124.unchangedText,
        actual: anywhere124,
      });

      const authoredFloor = await render(
        'authored-floor-anywhere-112',
        { overflowWrap: 'anywhere', fontSize: 44, minFontSize: 44 },
        1492,
        112,
      );
      checks.push({
        id: 'same-box-flat-W64-at-required-floor',
        pass:
          authoredFloor.fullTextFits &&
          authoredFloor.appliedFontSize === 44 &&
          !authoredFloor.degenerate &&
          authoredFloor.lineCount === 2 &&
          authoredFloor.unchangedText,
        actual: authoredFloor,
      });

      const split = Math.floor(sourceText.length / 2);
      const rich = await render(
        'rich-runs-anywhere',
        {
          overflowWrap: 'anywhere',
          runs: [
            { text: sourceText.slice(0, split), fontWeight: 400 },
            { text: sourceText.slice(split), fontWeight: 800 },
          ],
        },
        1492,
        124,
      );
      checks.push({
        id: 'rich-runs-wrap-without-losing-text',
        pass:
          rich.lineCount >= 2 &&
          rich.unchangedText &&
          !rich.degenerate &&
          rich.fullTextFits &&
          rich.appliedFontSize >= 44,
        actual: rich,
      });

      const graphemeText = `İ${sourceText.slice(1)}e\u0301👩‍🚒`;
      const graphemeFrames = [];
      for (const frame of [0, 30, 60]) {
        const row = await render(
          `fade-grapheme-${frame}`,
          {
            content: graphemeText,
            overflowWrap: 'anywhere',
            textAnimation: model.normalizeTextAnimation({
              type: 'fade',
              split: 'grapheme',
              durationFrames: 30,
              cursor: 'none',
            }),
          },
          1492,
          124,
          frame,
        );
        const segmentation = [
          ...new Intl.Segmenter('tr', { granularity: 'grapheme' }).segment(graphemeText),
        ].map((part) => part.segment);
        graphemeFrames.push({
          ...row,
          expectedGraphemes: segmentation,
          finalGrapheme: segmentation.at(-1),
          segmentsMatchGraphemes:
            JSON.stringify(row.animatedSegments) === JSON.stringify(segmentation),
        });
      }
      checks.push({
        id: 'fade-grapheme-preserves-full-source-across-frames',
        pass: graphemeFrames.every(
          (row) =>
            row.unchangedText &&
            row.lineCount >= 2 &&
            !row.degenerate &&
            row.fullTextFits &&
            row.appliedFontSize >= 44 &&
            row.segmentsMatchGraphemes,
        ),
        actual: graphemeFrames,
      });

      const ellipsis = await render(
        'ellipsis-remains-nowrap',
        {
          overflowWrap: 'anywhere',
          overflowPolicy: 'ellipsis',
        },
        1492,
        112,
      );
      checks.push({
        id: 'ellipsis-keeps-nowrap-overflow-configuration',
        pass:
          ellipsis.computedWhiteSpace === 'nowrap' &&
          ellipsis.computedTextOverflow === 'ellipsis' &&
          ellipsis.unchangedText &&
          ellipsis.degenerate,
        actual: ellipsis,
      });

      const natural = await render(
        'fit-to-width-does-not-wrap',
        {
          autoFit: 'fit-to-width',
          overflowWrap: 'anywhere',
        },
        1492,
        124,
      );
      checks.push({
        id: 'fit-to-width-preserves-natural-single-line',
        pass:
          natural.computedWhiteSpace === 'pre' &&
          natural.lineCount === 1 &&
          natural.unchangedText &&
          !natural.degenerate,
        actual: natural,
      });

      const floor = await render('unfit-floor-remains-degenerate', {}, 20, 12);
      checks.push({
        id: 'shrink-floor-regression-preserved',
        pass: floor.degenerate,
        actual: floor,
      });
      const maskModule = await import(
        `/@fs/${sourceRoot}/packages/ograf-runtime/src/shaderPaintMask.ts`
      );
      const masks: any[] = [];
      for (const mode of ['normal', 'anywhere'] as const) {
        const host = document.createElement('div');
        Object.assign(host.style, {
          position: 'fixed',
          left: '20px',
          top: '20px',
          width: '1492px',
          height: '112px',
        });
        document.body.append(host);
        const element = model.createTextElement({
          content: sourceText,
          fontFamily: 'Source Serif 4',
          fontWeight: 600,
          fontSize: 44,
          minFontSize: 44,
          lineHeight: 1.02,
          autoFit: 'shrink-to-fit',
          verticalAlign: 'middle',
          overflowPolicy: 'visible',
          overflowWrap: mode,
          color: '#ffffff',
        });
        let mask: any;
        try {
          runtime.renderElementContent(host, element, 60, { frameRate: 60 });
          await runtime.waitForElementContentReady(host);
          await settle();
          mask = maskModule.createShaderPaintMask(host, element, { width: 1492, height: 112 });
          await mask.ready;
          const painted = await mask.update();
          if (!painted) throw new Error('Missing mask canvas');
          const canvas = document.createElement('canvas');
          canvas.width = 1492;
          canvas.height = 112;
          const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
          ctx.drawImage(painted, 0, 0);
          const pixels = ctx.getImageData(0, 0, 1492, 112).data;
          const occupiedRows: number[] = [];
          const bands: Array<{ start: number; end: number; pixels: number }> = [];
          let count = 0;
          for (let y = 0; y < 112; y++) {
            let row = 0;
            for (let x = 0; x < 1492; x++) if (pixels[(y * 1492 + x) * 4 + 3]! > 0) row++;
            if (row) {
              occupiedRows.push(y);
              count += row;
              const last = bands.at(-1);
              if (last && last.end === y - 1) {
                last.end = y;
                last.pixels += row;
              } else bands.push({ start: y, end: y, pixels: row });
            }
          }
          masks.push({
            mode,
            count,
            occupiedRows,
            bands,
            png: canvas.toDataURL('image/png').split(',')[1],
            rawPreserved: host.textContent === sourceText,
          });
        } finally {
          mask?.dispose();
          runtime.disposeElementContent(host);
          host.remove();
        }
      }
      checks.push({
        id: 'plain-Canvas-mask-emergency-wrapping-two-painted-lines',
        pass:
          masks[0].bands.length === 1 &&
          masks[1].bands.length === 2 &&
          masks.every((m) => m.rawPreserved && m.count > 0) &&
          masks[1].bands.every((b: any) => b.pixels > 0),
        actual: masks.map(({ png, ...m }) => m),
        scope:
          'Plain static native text alpha mask has two painted row bands rather than one. No rich/animated mask or DOM/Canvas raster equality asserted.',
      });
      return { fontReady, checks, rows, masks };
    },
    { sourceRoot: repo.replaceAll('\\', '/'), fontFaces: fonts },
  );

  report.maskCaptures = [];
  for (const mask of result.masks) {
    const filename = 'plain-text-mask-' + mask.mode + '.png';
    const bytes = Buffer.from(mask.png, 'base64');
    await fs.writeFile(path.join(directory, filename), bytes, { flag: 'wx' });
    report.maskCaptures.push({
      filename,
      sha256: createHash('sha256').update(bytes).digest('hex'),
    });
  }
  report.fontReady = result.fontReady;
  report.checks = result.checks;
  report.rows = result.rows;
  report.status =
    result.fontReady &&
    result.checks.every((check: any) => check.pass) &&
    report.browserErrors.length === 0
      ? 'OVERFLOW_WRAP_BROWSER_PASS'
      : 'OVERFLOW_WRAP_BROWSER_FAIL';
  report.failed = result.checks.filter((check: any) => !check.pass).map((check: any) => check.id);
  if (report.browserErrors.length) report.failed.push('browser-page-errors');
  if (!result.fontReady || report.failed.length) process.exitCode = 1;
} catch (error) {
  report.status = 'OVERFLOW_WRAP_BROWSER_PROBE_ERROR';
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  await browser?.close();
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n', {
    flag: 'wx',
  });
  console.log(
    JSON.stringify({
      status: report.status,
      directory,
      failed: report.failed,
      error: report.error,
      checks: report.checks.length,
    }),
  );
}
