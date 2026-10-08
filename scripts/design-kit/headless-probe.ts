import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import {
  buildPackage,
  call,
  connection,
  inspectPackage,
  kitDirectory,
  repo,
  sourceIdentity,
} from './kit';
import { parseDesignPackage } from './schema';

const sha = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
const args = process.argv.slice(2);
function option(name: string) {
  const at = args.indexOf(name);
  if (at < 0 || !args[at + 1]) throw new Error(`Required option ${name}`);
  return args[at + 1]!;
}
const mcpUrl = new URL(option('--mcp'));
const editorUrl = new URL(option('--editor'));
for (const url of [mcpUrl, editorUrl])
  if (!['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname))
    throw new Error('Local dedicated endpoints only.');
if (mcpUrl.port === '4318' || editorUrl.port === '5173')
  throw new Error('Use dedicated ports; the user service pair is excluded.');
const playwright = createRequire(import.meta.url)(path.resolve(option('--playwright-module')));
const executablePath = option('--executable');
const source = await sourceIdentity();
const directory = path.join(
  kitDirectory,
  'reports/headless-probe',
  new Date().toISOString().replace(/[:.]/g, '-'),
);
await fs.mkdir(directory, { recursive: true });
const report: any = {
  startedAt: new Date().toISOString(),
  source,
  mcpUrl: mcpUrl.href,
  editorUrl: editorUrl.href,
  scope:
    'Isolated development browser/font/native capture and certification probe, not pilot visual approval or complete runtime conformance.',
  browserErrors: [],
  artifacts: [],
  status: 'RUNNING',
};
let browser: any;
let conn: Awaited<ReturnType<typeof connection>> | undefined;
let sessionId: string | undefined;
try {
  const health = await fetch(new URL('/health', mcpUrl), {
    signal: AbortSignal.timeout(5000),
  }).then((response) => response.json());
  report.healthBefore = health;
  if ((await fs.realpath(health.workspaceRoot)) !== (await fs.realpath(repo)))
    throw new Error('MCP workspace identity differs from the source checkout.');
  conn = await connection(mcpUrl.href);
  report.server = conn.client.getServerVersion();
  browser = await playwright.chromium.launch({ headless: true, executablePath });
  report.browserVersion = browser.version();
  const context = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  await context.addInitScript(() => {
    (window as any).__fontLoadEvidence = [];
    (window as any).__captureDomEvidence = [];
    (window as any).__captureSvgEvidence = [];
    const encode = HTMLCanvasElement.prototype.toDataURL;
    HTMLCanvasElement.prototype.toDataURL = function (...args) {
      const layer = document.querySelector('[data-agent-capture-layer]');
      const root = layer?.parentElement?.parentElement;
      if (root && root.parentElement === document.body) {
        const metrics = [...root.querySelectorAll<HTMLElement>('[data-agent-capture-layer]')]
          .filter((node) => node.firstElementChild?.textContent)
          .map((node) => {
            const content = node.firstElementChild as HTMLElement;
            const style = getComputedStyle(content);
            const range = document.createRange();
            range.selectNodeContents(content);
            const rect = range.getBoundingClientRect();
            range.detach();
            return {
              text: content.textContent,
              fontFamily: style.fontFamily,
              fontWeight: style.fontWeight,
              fontSize: style.fontSize,
              lineHeight: style.lineHeight,
              scrollHeight: content.scrollHeight,
              clientHeight: node.clientHeight,
              rangeHeight: rect.height,
              rangeWidth: rect.width,
            };
          });
        (window as any).__captureDomEvidence.push({ html: root.outerHTML, metrics });
      }
      return encode.apply(this, args);
    };
    const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src')!;
    Object.defineProperty(HTMLImageElement.prototype, 'src', {
      ...src,
      set(value: string) {
        if (value.startsWith('data:image/svg+xml')) {
          try {
            (window as any).__captureSvgEvidence.push(
              decodeURIComponent(value.slice(value.indexOf(',') + 1)),
            );
          } catch {
            /* diagnostic only */
          }
        }
        src.set!.call(this, value);
      },
    });
    const load = FontFace.prototype.load;
    FontFace.prototype.load = function () {
      const item: any = {
        family: this.family,
        weight: this.weight,
        style: this.style,
        before: this.status,
      };
      (window as any).__fontLoadEvidence.push(item);
      return load.call(this).then(
        (face) => {
          item.after = face.status;
          return face;
        },
        (error) => {
          item.after = 'error';
          item.message = String(error);
          throw error;
        },
      );
    };
  });
  const page = await context.newPage();
  page.on('pageerror', (error: Error) => report.browserErrors.push(error.message));
  await page.goto(editorUrl.href, { waitUntil: 'networkidle', timeout: 45000 });
  report.pageTitle = await page.title();
  const deadline = Date.now() + 20000;
  while (true) {
    const capabilities = await call(conn.client, 'get_capabilities', { sections: ['editor'] });
    report.editor = capabilities.editor;
    if (
      capabilities.editor?.connected &&
      capabilities.editor?.responsive &&
      capabilities.editor?.certificationReady
    )
      break;
    if (Date.now() > deadline)
      throw new Error(
        `Dedicated editor never became certification-ready: ${JSON.stringify(capabilities.editor)}`,
      );
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const raw = JSON.parse(
    await fs.readFile(path.join(kitDirectory, 'examples/lower-third.design.json'), 'utf8'),
  );
  raw.brief.name = 'Packaged-font contract probe';
  raw.domains.assetsMedia = {
    status: 'used',
    plan: 'Load real licensed variable font assets.',
    acceptance: [
      'Native capture/measurement, observed FontFace loads and exact-artifact certification.',
    ],
  };
  for (const [key, relative, family] of [
    ['serif', 'source-serif-4/SourceSerif4opszwght.ttf', 'Source Serif 4'],
    ['narrow', 'archivo-narrow/ArchivoNarrowwght.ttf', 'Archivo Narrow'],
  ]) {
    const assetPath = `fixtures/ograf-fonts/${relative}`;
    const license = await fs.readFile(path.join(repo, path.dirname(assetPath), 'OFL.txt'), 'utf8');
    raw.assets.push({
      key,
      path: assetPath,
      sha256: sha(await fs.readFile(path.join(repo, assetPath))),
      fontFamily: family,
      fontWeight: '100 900',
      fontStyle: 'normal',
      licenseName: 'SIL Open Font License 1.1',
      licenseText: license,
    });
  }
  for (const operation of raw.batches.flatMap((batch: any) => batch.operations))
    if (operation.kind === 'text')
      operation.element.fontFamily =
        operation.name === 'headline' ? 'Source Serif 4' : 'Archivo Narrow';
  const pack = parseDesignPackage(raw);
  await fs.writeFile(
    path.join(directory, 'font-probe.design.json'),
    JSON.stringify(pack, null, 2) + '\n',
    { flag: 'wx' },
  );
  const built = await buildPackage(conn.client, pack);
  sessionId = built.sessionId;
  report.sessionId = sessionId;
  report.native = await inspectPackage(conn.client, pack, built);
  if (report.native.status !== 'NUMERIC_AND_SCHEMA_PASS')
    throw new Error('Native contract checks failed.');
  report.measurements = [];
  for (const layer of built.project.compositions[0].layers.filter(
    (item: any) => item.element.type === 'text',
  )) {
    const measured = await call(conn.client, 'measure_text', {
      sessionId,
      layerId: layer.id,
      frame: 28,
      text: layer.name === 'headline' ? 'Çağrı Şengül — İĞÜÖÇŞ ıi' : 'Canlı yayın / İstanbul',
    });
    report.measurements.push({
      layerName: layer.name,
      requestedFamily: layer.element.fontFamily,
      measured,
    });
  }
  for (const frame of [0, 14, 28, 37, 46]) {
    const capture = await call(conn.client, 'capture', {
      sessionId,
      frame,
      matte: 'checker',
      maxDimension: 1920,
    });
    const url = new URL(capture.url);
    if (url.origin !== mcpUrl.origin) throw new Error('Capture URL escaped the dedicated server.');
    const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error(`Capture fetch ${response.status}`);
    const captured: ArrayBuffer = await response.arrayBuffer();
    const bytes = Buffer.from(new Uint8Array(captured));
    const filename = `frame-${frame}.png`;
    await fs.writeFile(path.join(directory, filename), bytes, { flag: 'wx' });
    report.artifacts.push({ path: filename, sha256: sha(bytes), frame, capture });
    if (frame === 28) {
      const dom = await page.evaluate(() => (window as any).__captureDomEvidence.at(-1));
      report.captureDomMetrics = dom?.metrics;
      const svg = await page.evaluate(() => (window as any).__captureSvgEvidence.at(-1));
      if (svg) {
        await fs.writeFile(path.join(directory, 'capture-frame-28.svg'), svg, { flag: 'wx' });
        report.artifacts.push({
          path: 'capture-frame-28.svg',
          sha256: sha(svg),
          scope: 'Serialized native capture diagnostic',
        });
      }
      if (dom) {
        const fonts = built.project.compositions[0].assets.filter(
          (asset: any) => asset.kind === 'font',
        );
        await page.evaluate(
          async ({ html, fonts }: any) => {
            const faces = [];
            for (const asset of fonts) {
              const face = new FontFace(asset.fontFamily, `url("${asset.dataUri}")`, {
                weight: asset.fontWeight,
                style: asset.fontStyle,
              });
              await face.load();
              document.fonts.add(face);
              faces.push(face);
            }
            const holder = document.createElement('div');
            holder.innerHTML = html;
            const root = holder.firstElementChild as HTMLElement;
            root.dataset.probePreview = 'true';
            root.style.zIndex = '2147483647';
            document.body.append(root);
            (window as any).__domProbe = { root, faces };
            await document.fonts.ready;
          },
          { html: dom.html, fonts },
        );
        const preview = 'dom-reference-frame-28.png';
        await page
          .locator('[data-probe-preview]')
          .screenshot({ path: path.join(directory, preview) });
        await page.evaluate(() => {
          const state = (window as any).__domProbe;
          state.root.remove();
          state.faces.forEach((face: FontFace) => document.fonts.delete(face));
          delete (window as any).__domProbe;
        });
        report.artifacts.push({
          path: preview,
          sha256: sha(await fs.readFile(path.join(directory, preview))),
          scope:
            'Independent DOM screenshot using exact captured styles and font bytes; compare with native raster',
        });
      }
    }
  }
  report.fontLoads = await page.evaluate(() => (window as any).__fontLoadEvidence);
  for (const family of ['Source Serif 4', 'Archivo Narrow'])
    if (
      !report.fontLoads.some(
        (item: any) => item.family.replace(/^"|"$/g, '') === family && item.after === 'loaded',
      )
    )
      throw new Error(`No observed loaded FontFace for ${family}`);
  report.certification = await call(conn.client, 'certify_project', { sessionId, profile: 'dual' });
  if (report.certification.certification?.valid !== true)
    throw new Error('Certification did not return valid.');
  const relativeDirectory = path.relative(repo, directory);
  report.save = await call(conn.client, 'save_project', {
    sessionId,
    path: path.join(relativeDirectory, 'font-probe.ogs'),
    confirm: true,
    thumbnailFrame: 28,
  });
  report.export = await call(conn.client, 'export_package', {
    sessionId,
    path: path.join(relativeDirectory, 'font-probe.ograf.zip'),
    confirm: true,
    profile: 'dual',
    thumbnailFrame: 28,
  });
  for (const filename of ['font-probe.ogs', 'font-probe.ograf.zip'])
    report.artifacts.push({
      path: filename,
      sha256: sha(await fs.readFile(path.join(directory, filename))),
    });
  const fitErrors = report.measurements.filter(
    (item: any) => item.measured.degenerate || item.measured.clippedBy === 'own-box',
  );
  report.gates = {
    numeric: 'pass',
    data: 'pass',
    browser: fitErrors.length ? 'fail' : 'pending-glyph-review',
    runtime: 'pending',
    visual: 'pending',
    certification: 'pass',
  };
  report.fontScope =
    'Observed loaded faces and computed styles; inferred font metadata alone does not prove captured glyph fidelity. Review native raster versus independent DOM reference.';
  report.status = fitErrors.length ? 'PROBE_FAIL' : 'PROBE_PARTIAL';
  if (fitErrors.length) {
    report.error = 'Browser measurement reports own-box clipping or degenerate fitting.';
    process.exitCode = 1;
  }
} catch (error) {
  report.status = 'PROBE_FAIL';
  report.error = error instanceof Error ? error.message : String(error);
  process.exitCode = 1;
} finally {
  if (conn && sessionId) {
    try {
      await call(conn.client, 'delete_session', { sessionId, confirm: true });
    } catch (error) {
      report.cleanupError = String(error);
    }
  }
  await conn?.close();
  await browser?.close();
  report.finishedAt = new Date().toISOString();
  await fs.writeFile(path.join(directory, 'report.json'), JSON.stringify(report, null, 2) + '\n', {
    flag: 'wx',
  });
  console.log(
    JSON.stringify({
      status: report.status,
      error: report.error,
      directory,
      measurements: report.measurements?.length,
      artifacts: report.artifacts.length,
    }),
  );
}
