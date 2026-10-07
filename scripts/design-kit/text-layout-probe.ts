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
for (const url of [mcp, editor])
  if (
    !['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname) ||
    ['4318', '5173'].includes(url.port)
  )
    throw new Error('Use dedicated local endpoints, excluding user service ports.');
const directory = path.join(
  kitDirectory,
  'reports/text-layout-probe',
  new Date().toISOString().replace(/[:.]/g, '-'),
);
await fs.mkdir(directory, { recursive: true });
const report: any = {
  startedAt: new Date().toISOString(),
  source: await sourceIdentity(),
  scope:
    'Actual browser rendering/font-fit regressions; not pilot visual approval or runtime lifecycle conformance.',
  status: 'RUNNING',
  checks: [],
  browserErrors: [],
};
const playwright = createRequire(import.meta.url)(path.resolve(option('--playwright-module')));
let browser: any;
try {
  const health = await fetch(new URL('/health', mcp), { signal: AbortSignal.timeout(5000) }).then(
    (response) => response.json(),
  );
  if ((await fs.realpath(health.workspaceRoot)) !== (await fs.realpath(repo)))
    throw new Error('Wrong MCP workspace.');
  const fonts = [];
  for (const [family, filename] of [
    ['Source Serif 4', 'source-serif-4/SourceSerif4opszwght.ttf'],
    ['Archivo', 'archivo/Archivowdthwght.ttf'],
    ['Archivo Narrow', 'archivo-narrow/ArchivoNarrowwght.ttf'],
  ]) {
    const relative = `fixtures/ograf-fonts/${filename}`;
    const bytes = await fs.readFile(path.join(repo, relative!));
    fonts.push({
      family,
      data: `data:font/ttf;base64,${bytes.toString('base64')}`,
      sha256: createHash('sha256').update(bytes).digest('hex'),
      path: relative,
    });
  }
  report.fonts = fonts.map(({ data, ...entry }) => entry);
  browser = await playwright.chromium.launch({
    executablePath: option('--executable'),
    headless: true,
    args: ['--disable-gpu'],
  });
  const page = await browser.newPage({ viewport: { width: 1920, height: 1080 } });
  page.on('pageerror', (error: Error) => report.browserErrors.push(error.message));
  // tsx preserves inner function names in serialized callbacks with this identity helper.
  await page.addInitScript('globalThis.__name = (target) => target;');
  await page.goto(editor.href, { waitUntil: 'networkidle', timeout: 45000 });
  const result = await page.evaluate(
    async ({ sourceRoot, fonts }: any) => {
      const runtime = await import(`/@fs/${sourceRoot}/packages/ograf-runtime/src/index.ts`);
      const model = await import(`/@fs/${sourceRoot}/packages/scene-model/src/index.ts`);
      for (const item of fonts) {
        const face = new FontFace(item.family, `url("${item.data}")`, {
          weight: '100 900',
          style: 'normal',
        });
        await face.load();
        document.fonts.add(face);
      }
      await document.fonts.ready;
      const settle = () =>
        new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      const rows: any[] = [];
      async function render(
        name: string,
        overrides: any,
        width: number,
        height: number,
        frame = 60,
      ) {
        const element = model.createTextElement({
          content: 'Çağrı Şengül — İĞÜÖÇŞ ıi',
          fontFamily: 'Source Serif 4',
          fontSize: 48,
          fontWeight: 700,
          lineHeight: 1,
          minFontSize: 18,
          autoFit: 'shrink-to-fit',
          color: '#ffffff',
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
        runtime.renderElementContent(host, element, frame, { frameRate: 60 });
        await runtime.waitForElementContentReady(host);
        await settle();
        const content = host.firstElementChild as HTMLElement;
        const rectangles: DOMRect[] = [];
        const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          rectangles.push(
            ...[...range.getClientRects()].filter((rect) => rect.width > 0 && rect.height > 0),
          );
          range.detach();
        }
        const origin = host.getBoundingClientRect();
        const left = Math.min(...rectangles.map((rect) => rect.left)) - origin.left;
        const top = Math.min(...rectangles.map((rect) => rect.top)) - origin.top;
        const right = Math.max(...rectangles.map((rect) => rect.right)) - origin.left;
        const bottom = Math.max(...rectangles.map((rect) => rect.bottom)) - origin.top;
        const strokeX = (element.strokeWidth * Number(content.dataset.ografSqueezeScaleX ?? 1)) / 2;
        const strokeY = (element.strokeWidth * Number(content.dataset.ografSqueezeScaleY ?? 1)) / 2;
        const row = {
          name,
          frame,
          width,
          height,
          bounds: { left, top, right, bottom },
          appliedFontSize: Number(content.dataset.ografAppliedFontSize ?? element.fontSize),
          degenerate: content.dataset.ografFitDegenerate === 'true',
          computedFamily: getComputedStyle(content).fontFamily,
          fullTextFits:
            left - strokeX >= -0.5 &&
            top - strokeY >= -0.5 &&
            right + strokeX <= width + 0.5 &&
            bottom + strokeY <= height + 0.5,
          rectCount: rectangles.length,
          rangeUnionWidth: right - left,
        };
        if (name === 'none-fit-to-width' && frame === 60) {
          const independentProbe = runtime.createFullTextLayoutProbe(content, width, height);
          try {
            (row as any).candidateGeometry = [0.1, 0.4, 1, 12, 24, 36, 48].map((fontSize) => {
              independentProbe.content.style.fontSize = `${fontSize}px`;
              return { fontSize, bounds: independentProbe.measure() };
            });
          } finally {
            independentProbe.remove();
          }
        }
        rows.push(row);
        runtime.disposeElementContent(host);
        host.remove();
        return row;
      }
      const checks: any[] = [];
      for (const [name, overrides, width, height] of [
        ['serif-shrink', {}, 580, 58],
        [
          'narrow-shrink',
          {
            content: 'Canlı yayın / İstanbul',
            fontFamily: 'Archivo Narrow',
            fontSize: 28,
            minFontSize: 14,
          },
          700,
          32,
        ],
        [
          'center-baseline-stroke',
          { verticalAlign: 'middle', baselineShift: 8, strokeWidth: 2 },
          580,
          72,
        ],
        ['fit-width', { autoFit: 'fit-to-width', verticalAlign: 'middle' }, 450, 72],
        [
          'fit-width-top-stroke-baseline',
          { autoFit: 'fit-to-width', verticalAlign: 'top', baselineShift: 4, strokeWidth: 2 },
          450,
          72,
        ],
        [
          'fit-width-bottom-stroke-baseline',
          { autoFit: 'fit-to-width', verticalAlign: 'bottom', baselineShift: -4, strokeWidth: 2 },
          450,
          72,
        ],
        ['squeeze', { autoFit: 'squeeze' }, 450, 72],
        ['wrapped', { content: 'Çağrı Şengül\nİstanbul — canlı yayın', fontSize: 36 }, 500, 112],
      ] as const) {
        const row = await render(name, overrides, width, height);
        checks.push({ id: name, pass: row.fullTextFits && !row.degenerate, actual: row });
      }
      const rich = await render(
        'rich-runs',
        {
          content: 'Çağrı Şengül',
          fontSize: 36,
          runs: [
            { text: 'Çağrı ', fontWeight: 400 },
            { text: 'Şengül', fontWeight: 800 },
          ],
        },
        800,
        120,
      );
      // Adjacent rich runs must occupy one shared text line rather than separate flex columns.
      checks.push({
        id: 'rich-runs-share-line',
        pass: rich.bounds.bottom - rich.bounds.top < 70 && rich.rangeUnionWidth > 150,
        actual: rich,
      });
      const floor = await render('unfit-floor', { fontSize: 48, minFontSize: 40 }, 20, 12);
      checks.push({ id: 'unfit-floor-rejected', pass: floor.degenerate, actual: floor });
      for (const type of ['none', 'fade', 'rise', 'pop', 'word-reveal', 'typewriter']) {
        for (const autoFit of ['shrink-to-fit', 'fit-to-width']) {
          const frames = [];
          for (const frame of [0, 15, 60])
            frames.push(
              await render(
                `${type}-${autoFit}`,
                {
                  autoFit,
                  textAnimation: model.normalizeTextAnimation({
                    type,
                    split: 'word',
                    durationFrames: 30,
                    cursor: 'block',
                  }),
                },
                420,
                80,
                frame,
              ),
            );
          const sizes = frames.map((row) => row.appliedFontSize);
          checks.push({
            id: `frame-invariant-${type}-${autoFit}`,
            pass:
              Math.max(...sizes) - Math.min(...sizes) < 0.11 &&
              frames[2]!.fullTextFits &&
              !frames[2]!.degenerate &&
              frames[2]!.rectCount > 0 &&
              Number.isFinite(frames[2]!.rangeUnionWidth) &&
              frames[2]!.rangeUnionWidth > 0 &&
              frames[2]!.bounds.bottom > frames[2]!.bounds.top &&
              // This known string has ample space at the authored legibility floor.
              // A stable near-zero font or absent glyph geometry cannot satisfy it.
              frames[2]!.appliedFontSize >= 18,
            actual: { sizes, completed: frames[2] },
          });
        }
      }
      // Insert inside page.evaluate, before `return { checks, rows };`.
      // This exercises the real editor API (which internally runs the native runtime
      // renderer) rather than reproducing its measurement logic in the probe.
      const editorCapture = await import(
        `/@fs/${sourceRoot}/apps/editor/src/state/agentCapture.ts`
      );
      const measurementFrame = 0;
      const measurementBox = { width: 520, height: 128 };

      function makeMeasureLayer({
        name,
        content,
        runs = [],
        fontFamily = 'Source Serif 4',
        fontWeight = 500,
        binding,
      }: any) {
        const layer = model.createTextLayer();
        layer.name = name;
        layer.element = {
          ...layer.element,
          content,
          runs,
          fontFamily,
          fontSize: 34,
          fontWeight,
          lineHeight: 1.05,
          minFontSize: 14,
          autoFit: 'shrink-to-fit',
          strokeWidth: 0,
        };
        const pose = {
          ...model.defaultTransformFor('text'),
          width: measurementBox.width,
          height: measurementBox.height,
        };
        layer.keyframes = [model.createLayerKeyframe(measurementFrame, pose)];
        if (binding) layer.bindings = [binding];
        return layer;
      }

      function makeMeasureProject(layers: any[], dataFields: any[] = []) {
        const composition = model.createComposition({ layers, dataFields });
        const project = model.createProject({
          mainCompositionId: composition.id,
          compositions: [composition],
        });
        return { project, composition };
      }

      async function measureLayer(
        project: any,
        compositionId: string,
        layerId: string,
        text?: string,
      ) {
        return editorCapture.measureAgentText({
          project,
          compositionId,
          layerId,
          frame: measurementFrame,
          ...(text === undefined ? {} : { text }),
        });
      }

      function sameMeasuredShape(actual: any, expected: any) {
        return (
          actual.text === expected.text &&
          Math.abs(actual.width - expected.width) <= 0.5 &&
          Math.abs(actual.height - expected.height) <= 0.5 &&
          Math.abs(actual.appliedFontSize - expected.appliedFontSize) <= 0.11 &&
          actual.lines === expected.lines &&
          actual.degenerate === expected.degenerate &&
          actual.overflowsParent === expected.overflowsParent
        );
      }

      // An explicit non-empty request is a content replacement. Native binding
      // replacement clears authored runs, so the measurement must match the same
      // layer with plain replacement content rather than the stale rich-run text.
      const staleRunText = 'STALE RUN TEXT '.repeat(12);
      const replacementText = 'Requested replacement';
      const explicitRich = makeMeasureLayer({
        name: 'measure-explicit-rich',
        content: staleRunText,
        runs: [{ text: staleRunText, fontFamily: 'serif', fontWeight: 800 }],
      });
      const explicitPlain = makeMeasureLayer({
        name: 'measure-explicit-plain-control',
        content: replacementText,
      });
      const explicitProject = makeMeasureProject([explicitRich, explicitPlain]);
      const explicitActual = await measureLayer(
        explicitProject.project,
        explicitProject.composition.id,
        explicitRich.id,
        replacementText,
      );
      const explicitExpected = await measureLayer(
        explicitProject.project,
        explicitProject.composition.id,
        explicitPlain.id,
      );
      checks.push({
        id: 'measure-text-explicit-rich-replacement',
        pass:
          explicitActual.text === replacementText &&
          sameMeasuredShape(explicitActual, explicitExpected),
        actual: { measured: explicitActual, plainControl: explicitExpected },
      });

      // Empty string is still an explicit replacement (not “no override”). The
      // native plain-text control intentionally has an empty content value too.
      const emptyRich = makeMeasureLayer({
        name: 'measure-explicit-empty-rich',
        content: staleRunText,
        runs: [{ text: staleRunText, fontFamily: 'serif', fontWeight: 800 }],
      });
      const emptyPlain = makeMeasureLayer({ name: 'measure-explicit-empty-control', content: '' });
      const emptyProject = makeMeasureProject([emptyRich, emptyPlain]);
      const emptyActual = await measureLayer(
        emptyProject.project,
        emptyProject.composition.id,
        emptyRich.id,
        '',
      );
      const emptyExpected = await measureLayer(
        emptyProject.project,
        emptyProject.composition.id,
        emptyPlain.id,
      );
      checks.push({
        id: 'measure-text-explicit-empty-clears-rich-runs',
        pass: emptyActual.text === '' && sameMeasuredShape(emptyActual, emptyExpected),
        actual: { measured: emptyActual, plainControl: emptyExpected },
      });

      // With no binding and no request override, authored rich runs remain the
      // source. A generic serif run is compared with an otherwise equivalent plain
      // element using that same family; clearing runs unconditionally will diverge.
      const unboundRunText = 'Unbound run keeps its authored family';
      const unboundRich = makeMeasureLayer({
        name: 'measure-unbound-rich',
        content: unboundRunText,
        runs: [{ text: unboundRunText, fontFamily: 'serif', fontWeight: 800 }],
      });
      const unboundProject = makeMeasureProject([unboundRich]);
      const unboundActual = await measureLayer(
        unboundProject.project,
        unboundProject.composition.id,
        unboundRich.id,
      );
      // Rich runs retain the base face's line box. An unrelated plain base face is
      // not an equivalent control; compare to independently read native DOM rectangles.
      const unboundExpected = await render(
        'measure-unbound-native-dom',
        unboundRich.element,
        measurementBox.width,
        measurementBox.height,
        measurementFrame,
      );
      checks.push({
        id: 'measure-text-unbound-preserves-authored-runs',
        pass:
          unboundActual.text === unboundRunText &&
          Math.abs(unboundActual.width - unboundExpected.rangeUnionWidth) <= 0.5 &&
          Math.abs(
            unboundActual.height - (unboundExpected.bounds.bottom - unboundExpected.bounds.top),
          ) <= 0.5 &&
          Math.abs(unboundActual.appliedFontSize - unboundExpected.appliedFontSize) <= 0.11,
        actual: { measured: unboundActual, nativeDomControl: unboundExpected },
      });

      // A bound object default exercises sourcePath first and valueMap second. This
      // mirrors resolveEffectiveElement: the mapped string replaces content and
      // therefore clears the unrelated authored rich runs before native rendering.
      const mappedDefaultText = 'Mapped default headline for measurement';
      const payloadField = model.createFieldDefinition('object', {
        key: 'headlinePayload',
        label: 'Headline Payload',
        defaultValue: { variant: 'short-key' },
        properties: [
          model.createFieldDefinition('text', { key: 'variant', defaultValue: 'short-key' }),
        ],
      });
      const boundRich = makeMeasureLayer({
        name: 'measure-bound-default-rich',
        content: staleRunText,
        runs: [{ text: staleRunText, fontFamily: 'serif', fontWeight: 800 }],
        binding: {
          fieldId: payloadField.id,
          targetProperty: 'content',
          sourcePath: ['variant'],
          valueMap: { 'short-key': mappedDefaultText },
        },
      });
      const boundPlain = makeMeasureLayer({
        name: 'measure-bound-default-plain-control',
        content: mappedDefaultText,
      });
      const boundProject = makeMeasureProject([boundRich, boundPlain], [payloadField]);
      const boundActual = await measureLayer(
        boundProject.project,
        boundProject.composition.id,
        boundRich.id,
      );
      const boundExpected = await measureLayer(
        boundProject.project,
        boundProject.composition.id,
        boundPlain.id,
      );
      checks.push({
        id: 'measure-text-bound-default-source-path-value-map',
        pass:
          boundActual.text === mappedDefaultText && sameMeasuredShape(boundActual, boundExpected),
        actual: {
          measured: boundActual,
          plainControl: boundExpected,
          expectedText: mappedDefaultText,
        },
      });

      return { checks, rows };
    },
    { sourceRoot: repo.replaceAll('\\', '/'), fonts },
  );
  // CSS ellipsis is painted output, not DOM text. Compare native rendering with
  // an independent, fitted prefix + U+2026 reference, while retaining the raw input.
  for (const [name, raw, expectedSize, verticalAlign, baselineShift, rich, animated] of [
    ['maximum', 'H'.repeat(120), 40, 'middle', 0, false, false],
    ['short', 'Headline', 64, 'middle', 0, false, false],
    ['maximum-top-shift', 'H'.repeat(120), 40, 'top', 7, false, false],
    ['maximum-bottom-shift', 'H'.repeat(120), 40, 'bottom', -3, false, false],
    ['maximum-rich', 'H'.repeat(120), 40, 'middle', 0, true, false],
    ['maximum-animated-word', 'H'.repeat(120), 40, 'middle', 0, false, true],
    ['short-animated-word', 'Headline', 64, 'middle', 0, false, true],
  ] as const) {
    const actual = await page.evaluate(
      async ({ sourceRoot, raw, verticalAlign, baselineShift, rich, animated }: any) => {
        const runtime = await import('/@fs/' + sourceRoot + '/packages/ograf-runtime/src/index.ts');
        const model = await import('/@fs/' + sourceRoot + '/packages/scene-model/src/index.ts');
        const host = document.createElement('div');
        host.id = 'ellipsis-render-regression';
        Object.assign(host.style, {
          position: 'fixed',
          left: '168px',
          top: '778px',
          width: '1296px',
          height: '102px',
          background: '#f3f0e8',
          zIndex: '2147483647',
        });
        document.body.append(host);
        const element = model.createTextElement({
          content: raw,
          fontFamily: 'Archivo',
          fontSize: 64,
          fontWeight: 700,
          minFontSize: 40,
          lineHeight: 1,
          verticalAlign,
          baselineShift,
          autoFit: 'shrink-to-fit',
          overflowPolicy: 'ellipsis',
          runs: rich ? [{ text: raw.slice(0, 60) }, { text: raw.slice(60) }] : [],
          textAnimation: model.normalizeTextAnimation({
            type: animated ? 'fade' : 'none',
            split: 'word',
            durationFrames: 12,
            cursor: 'none',
          }),
          color: '#10213b',
        });
        runtime.renderElementContent(host, element, 24);
        await runtime.waitForElementContentReady(host);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const content = host.firstElementChild as HTMLElement;
        // A Range spanning the wrapper includes its line box; inspect glyph text nodes.
        const walker = document.createTreeWalker(content, NodeFilter.SHOW_TEXT);
        const rectangles: DOMRect[] = [];
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const range = document.createRange();
          range.selectNodeContents(node);
          rectangles.push(...range.getClientRects());
        }
        const baselineY = Math.min(...rectangles.map((rect) => rect.y));
        const style = getComputedStyle(content);
        const canvas = document.createElement('canvas');
        const ctx = canvas.getContext('2d')!;
        ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
        let prefix = raw.length;
        if (ctx.measureText(raw).width > 1296) {
          while (prefix > 0 && ctx.measureText(raw.slice(0, prefix) + '…').width > 1296) prefix--;
        }
        const referenceText = prefix === raw.length ? raw : raw.slice(0, prefix) + '…';
        (globalThis as any).__ellipsisDispose = () => {
          runtime.disposeElementContent(host);
          host.remove();
        };
        host.dataset.ografFrameRate = '60';
        (globalThis as any).__ellipsisSeek = async (frame: number) => {
          runtime.renderAnimatedElementAtTime(host, element, (frame * 1000) / 60);
          await new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          );
          return {
            rawPreserved: content.textContent === raw,
            appliedFontSize: Number.parseFloat(getComputedStyle(content).fontSize),
          };
        };
        return {
          rawPreserved: content.textContent === raw,
          rawLength: content.textContent!.length,
          appliedFontSize: Number.parseFloat(style.fontSize),
          degenerate: content.dataset.ografFitDegenerate,
          baselineY,
          accessibleRawPreserved: !animated || content.getAttribute('aria-label') === raw,
          referenceText,
          prefixLength: prefix,
          referenceWidth: ctx.measureText(referenceText).width,
        };
      },
      { sourceRoot: repo.replaceAll('\\', '/'), raw, verticalAlign, baselineShift, rich, animated },
    );
    const clip = { x: 168, y: 778, width: 1296, height: 102 };
    const actualPng = await page.screenshot({ clip });
    let beforeCompletionPng: Buffer | undefined;
    if (animated) {
      const seekFrames = [];
      const captures = new Map<number, Buffer>();
      let repeatedPixelsEqual = true;
      for (const frame of [0, 6, 11, 12, 13, 24, 6, 12, 24]) {
        const metrics = await page.evaluate(
          (frame: number) => (globalThis as any).__ellipsisSeek(frame),
          frame,
        );
        const bytes = await page.screenshot({ clip });
        if (captures.has(frame) && !captures.get(frame)!.equals(bytes)) repeatedPixelsEqual = false;
        if (frame >= 12 && !actualPng.equals(bytes)) repeatedPixelsEqual = false;
        captures.set(frame, bytes);
        seekFrames.push({
          frame,
          ...metrics,
          sha256: createHash('sha256').update(bytes).digest('hex'),
        });
      }
      beforeCompletionPng = captures.get(11);
      // No marker or glyph may leak before the fade starts.
      const startInk = await page.evaluate(async (encoded: string) => {
        const image = new Image();
        image.src = 'data:image/png;base64,' + encoded;
        await image.decode();
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        const ctx = canvas.getContext('2d')!;
        ctx.drawImage(image, 0, 0);
        const pixels = ctx.getImageData(0, 0, image.width, image.height).data;
        let inkPixels = 0;
        for (let i = 0; i < pixels.length; i += 4)
          if (pixels[i] !== 243 || pixels[i + 1] !== 240 || pixels[i + 2] !== 232) inkPixels++;
        return inkPixels;
      }, captures.get(0)!.toString('base64'));
      for (const [frame, bytes] of captures)
        await fs.writeFile(
          path.join(directory, 'ellipsis-' + name + '-seek-' + frame + '.png'),
          bytes,
          { flag: 'wx' },
        );
      result.checks.push({
        id: 'ellipsis-fade-backward-seek-' + name,
        pass:
          repeatedPixelsEqual &&
          startInk === 0 &&
          seekFrames.every((row) => row.rawPreserved && row.appliedFontSize === expectedSize),
        actual: {
          repeatedPixelsEqual,
          startInkPixels: startInk,
          expectedStartInkPixels: 0,
          tolerance: 0,
          seekFrames,
        },
      });
    }
    const reference = await page.evaluate(
      async ({ text, fontSize, verticalAlign, baselineShift }: any) => {
        (globalThis as any).__ellipsisDispose();
        const host = document.createElement('div');
        host.id = 'ellipsis-reference';
        Object.assign(host.style, {
          position: 'fixed',
          left: '168px',
          top: '778px',
          width: '1296px',
          height: '102px',
          background: '#f3f0e8',
          zIndex: '2147483647',
          display: 'flex',
          flexDirection: 'column',
          justifyContent:
            verticalAlign === 'top'
              ? 'flex-start'
              : verticalAlign === 'bottom'
                ? 'flex-end'
                : 'center',
          fontFamily: 'Archivo',
          fontWeight: '700',
          fontSize: fontSize + 'px',
          lineHeight: '64px',
          color: '#10213b',
        });
        const span = document.createElement('span');
        span.style.display = 'block';
        span.style.transform = 'translateY(' + baselineShift + 'px)';
        span.textContent = text;
        host.append(span);
        document.body.append(host);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
        const range = document.createRange();
        range.selectNodeContents(span);
        return { baselineY: range.getBoundingClientRect().y };
      },
      { text: actual.referenceText, fontSize: expectedSize, verticalAlign, baselineShift },
    );
    const referencePng = await page.screenshot({ clip });
    let beforeCompletionReference: Buffer | undefined;
    if (animated) {
      await page.evaluate(async (raw: string) => {
        const host = document.getElementById('ellipsis-reference')!;
        host.style.overflow = 'hidden';
        const span = host.firstElementChild as HTMLElement;
        span.style.whiteSpace = 'nowrap';
        span.textContent = raw;
        // Independent single-word fade reference one frame before duration12.
        span.style.opacity = String(1 - (1 - 11 / 12) ** 3);
        await new Promise<void>((resolve) =>
          requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        );
      }, raw);
      beforeCompletionReference = await page.screenshot({ clip });
      await fs.writeFile(
        path.join(directory, 'ellipsis-' + name + '-before-completion-reference.png'),
        beforeCompletionReference!,
        { flag: 'wx' },
      );
    }
    await page.evaluate(() => document.getElementById('ellipsis-reference')!.remove());
    // Decode both screenshots through the browser's native PNG/canvas APIs.
    const pixels = await page.evaluate(
      async ({ actual, reference, before, beforeReference }: any) => {
        async function decode(encoded: string) {
          const image = new Image();
          image.src = 'data:image/png;base64,' + encoded;
          await image.decode();
          const canvas = document.createElement('canvas');
          canvas.width = image.width;
          canvas.height = image.height;
          const context = canvas.getContext('2d')!;
          context.drawImage(image, 0, 0);
          return {
            width: image.width,
            height: image.height,
            data: context.getImageData(0, 0, image.width, image.height).data,
          };
        }
        const a = await decode(actual),
          b = await decode(reference);
        let changedChannels = 0;
        for (let i = 0; i < a.data.length; i++) if (a.data[i] !== b.data[i]) changedChannels++;
        let beforeCompletionChangedChannels = 0;
        if (before && beforeReference) {
          const c = await decode(before),
            d = await decode(beforeReference);
          for (let i = 0; i < c.data.length; i++)
            if (c.data[i] !== d.data[i]) beforeCompletionChangedChannels++;
        }
        return {
          beforeCompletionChangedChannels,
          changedChannels,
          totalChannels: a.data.length,
          sameDimensions:
            a.width === 1296 && a.height === 102 && b.width === 1296 && b.height === 102,
        };
      },
      {
        actual: actualPng.toString('base64'),
        reference: referencePng.toString('base64'),
        before: beforeCompletionPng?.toString('base64'),
        beforeReference: beforeCompletionReference?.toString('base64'),
      },
    );
    const referenceValid =
      actual.referenceWidth <= 1296 &&
      (raw.length === 120
        ? actual.prefixLength < raw.length && actual.referenceText.endsWith('…')
        : actual.prefixLength === raw.length && actual.referenceText === raw);
    const captures = [];
    for (const [suffix, bytes] of [
      ['actual', actualPng],
      ['reference', referencePng],
    ] as const) {
      const filename = 'ellipsis-' + name + '-' + suffix + '.png';
      await fs.writeFile(path.join(directory, filename), bytes, { flag: 'wx' });
      captures.push({ filename, sha256: createHash('sha256').update(bytes).digest('hex') });
    }
    result.checks.push({
      id: 'ellipsis-painted-reference-' + name,
      pass:
        referenceValid &&
        pixels.sameDimensions &&
        pixels.changedChannels === 0 &&
        pixels.beforeCompletionChangedChannels === 0 &&
        actual.rawPreserved &&
        actual.accessibleRawPreserved &&
        actual.appliedFontSize === expectedSize &&
        actual.baselineY === reference.baselineY &&
        actual.degenerate === (raw.length === 120 ? 'true' : 'false'),
      actual: {
        ...actual,
        expectedSize,
        referenceBaselineY: reference.baselineY,
        referenceValid,
        ...pixels,
        tolerance: 0,
        captures,
      },
    });
  }
  report.checks = result.checks;
  report.rows = result.rows;
  report.status = result.checks.every((check: any) => check.pass)
    ? 'TEXT_LAYOUT_REGRESSIONS_PASS'
    : 'TEXT_LAYOUT_REGRESSIONS_FAIL';
  report.failed = result.checks.filter((check: any) => !check.pass).map((check: any) => check.id);
  if (report.failed.length) process.exitCode = 1;
} catch (error) {
  report.status = 'TEXT_LAYOUT_PROBE_ERROR';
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
