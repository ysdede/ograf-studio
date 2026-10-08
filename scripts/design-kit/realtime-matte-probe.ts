import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  assertCanonicalInputsUnchanged,
  parseCanonicalRunnerArgs,
  prepareCanonicalRunnerInput,
} from './canonical-runner-inputs';
import { extractZipRuntime } from './imported-render-roundtrip';
import { sourceIdentity } from './kit';
import { createExclusiveDirectory, writeExclusive } from './matte-probe-storage';

const sha = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex');
const mattes = [
  { name: 'black', css: '#000000' },
  { name: 'white', css: '#ffffff' },
  {
    name: 'checker',
    css: 'repeating-conic-gradient(#808080 0% 25%, #cccccc 0% 50%) 0 0 / 32px 32px',
  },
];
type AnyRecord = Record<string, any>;
const args = parseCanonicalRunnerArgs(process.argv.slice(2));
const prepared = await prepareCanonicalRunnerInput(args);
const output = path.join(
  prepared.outputParent,
  'realtime-mattes-' + new Date().toISOString().replace(/[:.]/g, '-') + '-' + randomUUID(),
);
const reportPath = path.join(output, 'report.json');
const report: AnyRecord = {
  status: 'RUNNING',
  scope:
    'Descriptive realtime public-API browser evidence for an exact certified Studio ZIP on black, white, checker and transparent backdrops. Wall-clock observations are not native frame-accurate certification or visual approval.',
  createdAt: new Date().toISOString(),
  inputs: {
    design: { path: prepared.designInputPath, sha256: prepared.nativeReport.design.sha256 },
    nativeReport: { path: prepared.nativeReportPath, sha256: prepared.nativeReportSha256 },
    editableMaster: { path: prepared.masterPath, sha256: prepared.masterSha256 },
    exportedZip: { path: prepared.zipPath, sha256: prepared.zipSha256 },
    retainedRuntime: {
      path: prepared.retainedRuntimePath,
      sha256: prepared.nativeReport.runtimeBundle.sha256,
    },
    uiAdoption: 'not used; this probe loads the exact exported ZIP directly',
  },
  runs: [],
  transparentEndpoints: null,
  errors: [],
  files: [],
  browserClosed: false,
};
let browser: any;
const contexts: any[] = [];
let exitCode = 1;
let outputCreated = false;

async function listFiles(root: string, current = root): Promise<any[]> {
  const result: any[] = [];
  for (const entry of await fs.readdir(current, { withFileTypes: true })) {
    const file = path.join(current, entry.name);
    if (entry.isDirectory()) result.push(...(await listFiles(root, file)));
    else {
      const bytes = await fs.readFile(file);
      result.push({
        path: path.relative(root, file).replaceAll(path.sep, '/'),
        bytes: bytes.length,
        sha256: sha(bytes),
      });
    }
  }
  return result.sort((a, b) => a.path.localeCompare(b.path));
}
async function shot(page: any, file: string, transparent = false) {
  const bytes: Uint8Array = await page.screenshot({
    type: 'png',
    ...(transparent ? { omitBackground: true } : {}),
  });
  await writeExclusive(file, bytes);
  return { path: path.basename(file), bytes: bytes.length, sha256: sha(bytes) };
}
function describeTransitions(comp: AnyRecord) {
  const keyframes: AnyRecord[] = comp.keyframes ?? [];
  const starts = keyframes.filter((item) => item.role === 'start');
  const steps = keyframes.filter((item) => item.role === 'step');
  const ends = keyframes.filter((item) => item.role === 'end');
  if (starts.length !== 1 || !steps.length || ends.length !== 1)
    throw new Error(
      'Editable master must declare one Start, at least one Step, and one End keyframe.',
    );
  const start = starts[0]!,
    end = ends[0]!,
    firstStep = steps[0]!,
    lastStep = steps.at(-1)!;
  const transitions = (comp.transitions ?? []).map((item: AnyRecord) => ({
    from: keyframes.find((frame) => frame.id === item.fromKeyframeId)?.name ?? item.fromKeyframeId,
    to: keyframes.find((frame) => frame.id === item.toKeyframeId)?.name ?? item.toKeyframeId,
    durationFrames: item.durationFrames,
    easing: item.easing,
  }));
  const startToFirst = (comp.transitions ?? []).find(
    (item: AnyRecord) => item.fromKeyframeId === start.id && item.toKeyframeId === firstStep.id,
  );
  const lastToEnd = (comp.transitions ?? []).find(
    (item: AnyRecord) => item.fromKeyframeId === lastStep?.id && item.toKeyframeId === end.id,
  );
  const route = [start, ...steps, end];
  const routeTransitions = route
    .slice(0, -1)
    .map((from, index) =>
      (comp.transitions ?? []).find(
        (item: AnyRecord) =>
          item.fromKeyframeId === from.id && item.toKeyframeId === route[index + 1]!.id,
      ),
    );
  if (
    !startToFirst ||
    !lastToEnd ||
    routeTransitions.some(
      (item) => !item || !Number.isSafeInteger(item.durationFrames) || item.durationFrames < 0,
    )
  )
    throw new Error(
      'Editable master lacks a valid Start→first Step→...→last Step→End transition path.',
    );
  return {
    transitions,
    steps: steps.map((item) => item.name),
    firstStep: firstStep.name,
    inFrames: startToFirst.durationFrames,
    outFrames: lastToEnd.durationFrames,
  };
}
async function delay(page: any, ms: number) {
  if (ms > 0) await page.waitForTimeout(ms);
}

try {
  report.sourceIdentity = await sourceIdentity();
  report.helper = {
    path: path.resolve(fileURLToPath(import.meta.url)),
    sha256: sha(await fs.readFile(fileURLToPath(import.meta.url))),
  };
  const browserBytes = await fs.readFile(prepared.executable);
  report.browserExecutable = { path: prepared.executable, sha256: sha(browserBytes) };
  if (!['realtime', 'dual'].includes(String(prepared.design.delivery?.profile)))
    throw new Error(
      'Matte playback requires the design package to declare realtime or dual delivery.',
    );
  const master = JSON.parse(await fs.readFile(prepared.masterPath, 'utf8'));
  const comp = (master.compositions ?? []).find(
    (item: AnyRecord) => item.id === master.mainCompositionId,
  );
  if (!comp) throw new Error('Editable master has no main composition.');
  const width = comp.width,
    height = comp.height,
    fps = comp.frameRate;
  if (![width, height, fps].every((item: any) => Number.isFinite(item) && item > 0))
    throw new Error('Editable master lacks positive width, height or frame rate.');
  if (master.supportsRealTime !== true)
    throw new Error('Editable master does not declare realtime support.');
  const names = Object.fromEntries(
    (comp.layers ?? []).map((layer: AnyRecord) => [layer.id, layer.name]),
  );
  const base = prepared.dataCases.find((item: AnyRecord) => item.name === 'default');
  if (!base) throw new Error('Canonical input preparation did not provide the default payload.');
  const timing = describeTransitions(comp);
  const zipBytes = await fs.readFile(prepared.zipPath);
  const runtimeBytes = await fs.readFile(prepared.retainedRuntimePath);
  const pkg = await extractZipRuntime(zipBytes, runtimeBytes);
  report.master = {
    id: master.id,
    mainCompositionId: comp.id,
    name: comp.name,
    width,
    height,
    frameRate: fps,
    nativeLayerNames: names,
    defaultDataCase: base.name,
    transitions: timing.transitions,
    authoredSteps: timing.steps,
    observedLifecycleScope:
      'default playAction plus first authored Step and direct stopAction; later Steps, if any, are listed but not traversed by this helper',
    estimatedINMs: (timing.inFrames / fps) * 1000,
    estimatedOUTMs: (timing.outFrames / fps) * 1000,
  };
  report.package = {
    manifest: pkg.manifest,
    mainPath: pkg.mainPath,
    mainSha256: sha(new TextEncoder().encode(pkg.mainText)),
    exactRetainedRuntimePrefix: true,
    runtimeSha256: sha(runtimeBytes),
    resources: pkg.resources.map((item: AnyRecord) => {
      const bytes = Buffer.from(item.base64, 'base64');
      return { path: item.path, mime: item.mime, bytes: bytes.length, sha256: sha(bytes) };
    }),
  };
  report.dataCases = prepared.dataCases.map((item: AnyRecord) => item.name);
  if (args.dryCheck) {
    await assertCanonicalInputsUnchanged(prepared);
    console.log(
      JSON.stringify({
        status: 'INPUTS_VERIFIED_NO_BROWSER_LAUNCHED',
        design: prepared.designInputPath,
        nativeReport: prepared.nativeReportPath,
        zipSha256: sha(zipBytes),
        runtimeSha256: sha(runtimeBytes),
        exactRetainedRuntimePrefix: true,
        profile: prepared.design.delivery.profile,
        master: { width, height, frameRate: fps },
        dataCases: report.dataCases,
      }),
    );
    process.exit(0);
  }
  await createExclusiveDirectory(prepared.outputParent, path.basename(output));
  outputCreated = true;
  const imported = await import(pathToFileURL(prepared.playwrightModule).href);
  const playwright = imported.chromium ? imported : imported.default;
  if (typeof playwright?.chromium?.launch !== 'function')
    throw new Error('Playwright module has no chromium.launch().');
  browser = await playwright.chromium.launch({
    headless: true,
    executablePath: prepared.executable,
  });
  report.browser = { version: browser.version(), executable: prepared.executable };
  const customTag = 'ograf-matte-' + randomUUID().replaceAll('-', '');

  async function mount(background: string, transparent = false, videoDirectory?: string) {
    const context = await browser.newContext({
      viewport: { width, height },
      deviceScaleFactor: 1,
      ...(!transparent && videoDirectory
        ? { recordVideo: { dir: videoDirectory, size: { width, height } } }
        : {}),
    });
    contexts.push(context);
    const page = await context.newPage();
    const errors: string[] = [];
    page.on('pageerror', (error: Error) => errors.push(error.message));
    page.on('console', (message: any) => {
      if (message.type() === 'error') errors.push(message.text());
    });
    await page.addInitScript({ content: 'globalThis.__name = target => target;' });
    await page.goto('about:blank');
    const loaded = await page.evaluate(
      async (input: AnyRecord) => {
        document.body.style.margin = '0';
        document.body.style.overflow = 'hidden';
        document.body.style.background = input.transparent ? 'transparent' : input.background;
        const map: AnyRecord = {};
        for (const resource of input.resources) {
          const data = Uint8Array.from(atob(resource.base64), (c: string) => c.charCodeAt(0));
          map[resource.path] = URL.createObjectURL(new Blob([data], { type: resource.mime }));
        }
        const main = URL.createObjectURL(new Blob([input.mainText], { type: 'text/javascript' }));
        (globalThis as AnyRecord).__ografPackageResourceUrls = { [main]: map };
        const module = await import(/* @vite-ignore */ main);
        const Graphic = module.default;
        if (typeof Graphic !== 'function' || !Graphic.descriptor)
          throw new Error('ZIP main lacks a descriptor-bound Graphic.');
        customElements.define(input.tag, Graphic);
        const element = document.createElement(input.tag) as HTMLElement & AnyRecord;
        document.body.append(element);
        const result = await element.load({
          data: input.data,
          renderType: 'realtime',
          renderCharacteristics: {
            resolution: { width: input.width, height: input.height },
            frameRate: input.fps,
            accessToPublicInternet: false,
          },
        });
        await document.fonts.ready;
        const descriptor = Graphic.descriptor;
        if (
          descriptor.width !== input.width ||
          descriptor.height !== input.height ||
          descriptor.frameRate !== input.fps
        )
          throw new Error(
            'Packaged descriptor canvas/frame rate differs from the editable master.',
          );
        const hosts = [...(element.shadowRoot?.children ?? [])].filter(
          (node: Element): node is HTMLElement =>
            node instanceof HTMLElement && node.style.position === 'absolute',
        );
        if (hosts.length !== descriptor.layers.length)
          throw new Error('DOM host count differs from package descriptor.');
        const state: AnyRecord = {
          element,
          descriptor,
          hosts,
          names: input.names,
          commands: [],
          samples: [],
          dropped: 0,
          sampling: true,
        };
        (globalThis as AnyRecord).__matteState = state;
        const sample = (atMs: number) => {
          if (!state.sampling) return;
          if (state.samples.length < 1024)
            state.samples.push({
              atMs,
              layers: hosts.map((host: HTMLElement, i: number) => {
                const style = getComputedStyle(host);
                return {
                  name: input.names[descriptor.layers[i].id] ?? descriptor.layers[i].name,
                  opacity: Number(style.opacity),
                  transform: style.transform,
                  width: style.width,
                  height: style.height,
                  filter: style.filter,
                };
              }),
            });
          else state.dropped++;
          requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
        return {
          result,
          fonts: [...document.fonts].map((font: any) => ({
            family: font.family,
            weight: font.weight,
            status: font.status,
          })),
          publicMethods: ['load', 'playAction', 'updateAction', 'stopAction'].map((name) => ({
            name,
            available: typeof (element as AnyRecord)[name] === 'function',
          })),
        };
      },
      {
        background,
        transparent,
        resources: pkg.resources,
        mainText: pkg.mainText,
        data: base.payload,
        tag: customTag + '-' + randomUUID(),
        names,
        width,
        height,
        fps,
      },
    );
    return { context, page, errors, loaded };
  }
  async function begin(page: any, method: string, params: AnyRecord = {}) {
    return await page.evaluate(
      (input: AnyRecord) => {
        const state = (globalThis as AnyRecord).__matteState;
        const id = state.commands.length,
          record: AnyRecord = {
            method: input.method,
            params: input.params,
            startMs: performance.now(),
            pending: true,
          };
        state.commands.push(record);
        Promise.resolve((state.element as AnyRecord)[input.method](input.params))
          .then((response: AnyRecord) =>
            Object.assign(record, { response, endMs: performance.now(), pending: false }),
          )
          .catch((error: Error) =>
            Object.assign(record, {
              error: error.message,
              endMs: performance.now(),
              pending: false,
            }),
          );
        return id;
      },
      { method, params },
    );
  }
  async function beginPair(page: any, updates: AnyRecord[]) {
    return await page.evaluate((items: AnyRecord[]) => {
      const state = (globalThis as AnyRecord).__matteState;
      return items.map((item) => {
        const id = state.commands.length;
        const record: AnyRecord = {
          method: 'updateAction',
          params: { data: item.data },
          startedAtMs: performance.now(),
          pending: true,
        };
        state.commands.push(record);
        Promise.resolve((state.element as AnyRecord).updateAction({ data: item.data }))
          .then((response: AnyRecord) =>
            Object.assign(record, { response, endedAtMs: performance.now(), pending: false }),
          )
          .catch((error: Error) =>
            Object.assign(record, {
              error: error.message,
              endedAtMs: performance.now(),
              pending: false,
            }),
          );
        return id;
      });
    }, updates);
  }
  async function finish(page: any, id: number, errors: string[]) {
    await page
      .waitForFunction(
        (index: number) => !(globalThis as AnyRecord).__matteState.commands[index].pending,
        id,
        { timeout: 12000 },
      )
      .catch((error: Error) => errors.push('Public method wait: ' + error.message));
    const value = await page.evaluate(
      (index: number) => (globalThis as AnyRecord).__matteState.commands[index],
      id,
    );
    if (value.error) errors.push(value.error);
    return value;
  }
  async function state(page: any, label: string, command?: number) {
    return page.evaluate(
      (input: AnyRecord) => {
        const s = (globalThis as AnyRecord).__matteState;
        return {
          label: input.label,
          atMs: performance.now(),
          commandIndex: input.command ?? null,
          pending:
            input.command === undefined ? false : Boolean(s.commands[input.command]?.pending),
          layers: s.hosts.map((host: HTMLElement, i: number) => {
            const style = getComputedStyle(host);
            return {
              name: s.names[s.descriptor.layers[i].id] ?? s.descriptor.layers[i].name,
              opacity: Number(style.opacity),
              transform: style.transform,
              width: style.width,
              height: style.height,
              filter: style.filter,
            };
          }),
        };
      },
      { label, command },
    );
  }
  async function phase(page: any, folder: string, label: string, command?: number) {
    const screenshot = await shot(page, path.join(folder, label + '.png'));
    const snap = await state(page, label, command);
    snap.screenshot = screenshot;
    return snap;
  }

  for (const matte of mattes) {
    const folder = path.join(output, matte.name);
    await fs.mkdir(folder, { recursive: false });
    const run: AnyRecord = {
      matte: matte.name,
      css: matte.css,
      errors: [],
      phases: [],
      commands: [],
      samples: [],
      droppedSamples: 0,
    };
    report.runs.push(run);
    let mounted: any;
    try {
      mounted = await mount(matte.css, false, folder);
      run.load = mounted.loaded;
      if (mounted.loaded.result?.statusCode !== 200)
        run.errors.push('Public load did not return statusCode 200.');
      if (mounted.loaded.publicMethods.some((method: AnyRecord) => !method.available))
        run.errors.push('Required public method unavailable.');
      run.phases.push(await phase(mounted.page, folder, 'before-IN'));
      const play = await begin(mounted.page, 'playAction');
      if (timing.inFrames > 0) {
        await delay(mounted.page, (timing.inFrames / fps) * 500);
        run.phases.push(await phase(mounted.page, folder, 'mid-IN', play));
      } else run.phases.push({ label: 'mid-IN', status: 'unavailable-zero-duration-transition' });
      run.commands.push(await finish(mounted.page, play, run.errors));
      await delay(mounted.page, (timing.inFrames / fps) * 500 + 1000 / fps);
      run.phases.push(await phase(mounted.page, folder, 'HOLD', play));
      for (const [caseIndex, dataCase] of prepared.dataCases
        .filter((item: AnyRecord) => item.name !== 'default')
        .entries()) {
        const update = await begin(mounted.page, 'updateAction', { data: dataCase.payload });
        run.commands.push(await finish(mounted.page, update, run.errors));
        await delay(mounted.page, 1000 / fps);
        const safe = String(dataCase.name).replace(/[^a-zA-Z0-9_-]/g, '_');
        run.phases.push(
          await phase(
            mounted.page,
            folder,
            'UPDATE-' + String(caseIndex + 1).padStart(2, '0') + '-' + safe,
            update,
          ),
        );
      }
      const authoredCases = prepared.dataCases;
      const repeatedPayload = (
        authoredCases.find((item: AnyRecord) => item.name !== 'default') ?? base
      ).payload;
      for (let repetition = 1; repetition <= 2; repetition++) {
        const repeated = await begin(mounted.page, 'updateAction', { data: repeatedPayload });
        run.commands.push(await finish(mounted.page, repeated, run.errors));
        await delay(mounted.page, 1000 / fps);
        run.phases.push(await phase(mounted.page, folder, 'UPDATE-repeat-' + repetition, repeated));
      }
      if (authoredCases.length >= 2) {
        const overlapping = await beginPair(
          mounted.page,
          authoredCases.slice(0, 2).map((item: AnyRecord) => ({ data: item.payload })),
        );
        await delay(mounted.page, 1000 / fps);
        run.phases.push(await phase(mounted.page, folder, 'UPDATE-overlap-pair', overlapping[0]));
        for (const id of overlapping) run.commands.push(await finish(mounted.page, id, run.errors));
        await delay(mounted.page, 1000 / fps);
        run.phases.push(
          await phase(mounted.page, folder, 'UPDATE-overlap-settled', overlapping.at(-1)),
        );
        run.overlap = {
          status: 'two public updateAction calls overlapped in browser wall-clock execution',
          caseNames: authoredCases.slice(0, 2).map((item: AnyRecord) => item.name),
        };
      } else
        run.overlap = { status: 'skipped', reason: 'fewer than two valid authored data cases' };
      const stop = await begin(mounted.page, 'stopAction');
      if (timing.outFrames > 0) {
        await delay(mounted.page, (timing.outFrames / fps) * 500);
        run.phases.push(await phase(mounted.page, folder, 'mid-OUT', stop));
      } else run.phases.push({ label: 'mid-OUT', status: 'unavailable-zero-duration-transition' });
      run.commands.push(await finish(mounted.page, stop, run.errors));
      await delay(mounted.page, (timing.outFrames / fps) * 500 + 1000 / fps);
      run.phases.push(await phase(mounted.page, folder, 'End', stop));
      const sampled = await mounted.page.evaluate(() => {
        const s = (globalThis as AnyRecord).__matteState;
        s.sampling = false;
        return { samples: s.samples, dropped: s.dropped };
      });
      run.samples = sampled.samples;
      run.droppedSamples = sampled.dropped;
    } catch (error) {
      run.errors.push(error instanceof Error ? (error.stack ?? error.message) : String(error));
    } finally {
      if (mounted) {
        run.pageErrors = [...mounted.errors];
        run.errors.push(...mounted.errors);
        try {
          await mounted.context.close();
          const video = await mounted.page.video();
          if (video) await video.saveAs(path.join(folder, 'motion.webm'));
          run.video = video ? 'motion.webm' : null;
        } catch (error) {
          run.errors.push('Video/context retention: ' + String(error));
        }
      }
      run.status = run.errors.length ? 'capture-error' : 'captured-no-visual-judgment';
    }
  }

  const alphaFolder = path.join(output, 'transparent');
  await fs.mkdir(alphaFolder, { recursive: false });
  let alpha: any;
  try {
    alpha = await mount('', true, alphaFolder);
    if (alpha.loaded.result?.statusCode !== 200)
      throw new Error('Transparent public load did not return statusCode 200.');
    if (alpha.loaded.publicMethods.some((method: AnyRecord) => !method.available))
      throw new Error('Transparent run lacks a required public method.');
    const before = await shot(alpha.page, path.join(alphaFolder, 'before-IN.png'), true);
    const play = await begin(alpha.page, 'playAction');
    const playResult = await finish(alpha.page, play, alpha.errors);
    await delay(alpha.page, (timing.inFrames / fps) * 1000 + 1000 / fps);
    const hold = await shot(alpha.page, path.join(alphaFolder, 'HOLD.png'), true);
    const stop = await begin(alpha.page, 'stopAction');
    const stopResult = await finish(alpha.page, stop, alpha.errors);
    await delay(alpha.page, (timing.outFrames / fps) * 1000 + 1000 / fps);
    const end = await shot(alpha.page, path.join(alphaFolder, 'End.png'), true);
    const sampling = await alpha.page.evaluate(() => {
      const state = (globalThis as AnyRecord).__matteState;
      state.sampling = false;
      return { samples: state.samples.length, dropped: state.dropped, limit: 1024 };
    });
    report.transparentEndpoints = {
      loaded: alpha.loaded,
      commands: [playResult, stopResult],
      images: { beforeIN: before, HOLD: hold, End: end },
      sampling,
      scope:
        'Transparency is retained for independent review; alpha pixels are not asserted by this helper.',
    };
  } catch (error) {
    report.errors.push(
      'Transparent endpoint capture: ' +
        (error instanceof Error ? (error.stack ?? error.message) : String(error)),
    );
  } finally {
    if (alpha) {
      report.transparentPageErrors = [...alpha.errors];
      report.errors.push(
        ...alpha.errors.map((value: string) => 'Transparent page error: ' + value),
      );
      try {
        await alpha.context.close();
      } catch (error) {
        report.errors.push('Transparent context close: ' + String(error));
      }
    }
  }
  report.pageErrors = report.runs.flatMap((run: AnyRecord) => run.pageErrors ?? []);
  const alphaApiOkay =
    report.transparentEndpoints?.loaded?.result?.statusCode === 200 &&
    report.transparentEndpoints.loaded.publicMethods.every((item: AnyRecord) => item.available) &&
    report.transparentEndpoints.commands.every(
      (item: AnyRecord) => item.response?.statusCode === 200 && !item.error,
    ) &&
    !report.transparentPageErrors?.length;
  const commandsOkay =
    report.runs.every(
      (run: AnyRecord) =>
        run.load?.result?.statusCode === 200 &&
        run.commands.every((item: AnyRecord) => item.response?.statusCode === 200 && !item.error),
    ) && alphaApiOkay;
  report.gates = {
    publicApi:
      commandsOkay && report.runs.every((run: AnyRecord) => !run.errors.length)
        ? 'observed-pass'
        : 'failed-or-incomplete',
    matteImages: 'captured-for-independent-review',
    transparentAlpha: alphaApiOkay
      ? 'public-api-observed-capture-ready-for-independent-alpha-review'
      : 'failed-or-incomplete',
    droppedRafSamples: report.runs.reduce(
      (total: number, run: AnyRecord) => total + run.droppedSamples,
      0,
    ),
    nativeFrameAccuracy: 'not-claimed',
    visualApproval: 'pending-human-review',
    certification: 'not-performed',
  };
  if (
    report.gates.publicApi !== 'observed-pass' ||
    report.gates.transparentAlpha !==
      'public-api-observed-capture-ready-for-independent-alpha-review'
  )
    throw new Error('Realtime matte capture had failed or incomplete public API checks.');
  await assertCanonicalInputsUnchanged(prepared);
  report.status = 'CAPTURED_PENDING_VISUAL_REVIEW';
  exitCode = 0;
} catch (error) {
  report.status = 'FAILED_PARTIAL_EVIDENCE_RETAINED';
  report.errors.push(error instanceof Error ? (error.stack ?? error.message) : String(error));
} finally {
  for (const context of contexts.reverse()) {
    try {
      await context.close();
    } catch (error) {
      report.errors.push('Context cleanup: ' + String(error));
    }
  }
  if (browser) {
    try {
      await browser.close();
      report.browserClosed = true;
    } catch (error) {
      report.errors.push('Browser cleanup: ' + String(error));
    }
  }
  if (outputCreated) {
    try {
      report.files = await listFiles(output);
    } catch (error) {
      report.errors.push('Artifact hashing: ' + String(error));
    }
    report.outputDirectory = output;
    report.reportPath = reportPath;
    if (report.errors.length || !report.browserClosed) {
      report.status = 'FAILED_PARTIAL_EVIDENCE_RETAINED';
      exitCode = 1;
    }
    try {
      await writeExclusive(reportPath, JSON.stringify(report, null, 2) + '\n');
    } catch (error) {
      report.errors.push('Report retention: ' + String(error));
      report.status = 'FAILED_REPORT_RETENTION';
      exitCode = 1;
    }
    console.log(
      JSON.stringify({
        status: report.status,
        outputDirectory: output,
        reportPath,
        runs: report.runs.length,
        files: report.files?.length ?? 0,
        browserClosed: report.browserClosed,
      }),
    );
  }
}
if (exitCode !== 0) process.exitCode = 1;
