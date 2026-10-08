import * as z from 'zod/v4';
import { mergeRuntimeUpdateRoots } from './runtime-update-payload-state';

const expectation = z
  .object({
    layer: z.string().min(1),
    text: z.string().optional(),
    visible: z.boolean().optional(),
    backgroundColor: z
      .string()
      .regex(/^rgb\(\d+, \d+, \d+\)$/)
      .optional(),
  })
  .strict()
  .refine(
    (x) => x.text !== undefined || x.visible !== undefined || x.backgroundColor !== undefined,
    'Declare at least one expected value.',
  );
export const runtimeCasesSchema = z
  .object({
    version: z.literal(1),
    updates: z
      .array(
        z
          .object({
            name: z.string().min(1),
            patches: z
              .array(
                z
                  .record(z.string(), z.unknown())
                  .refine((x) => Object.keys(x).length > 0, 'Empty update patch.'),
              )
              .min(1)
              .max(2),
            gapMs: z.number().int().min(0).max(500).default(0),
            settleMs: z.number().int().min(0).max(1000).default(32),
            timeoutMs: z.number().int().min(100).max(5000).default(3000),
            affectedLayers: z.array(z.string().min(1)).min(1),
            expect: z.array(expectation).min(1),
          })
          .strict()
          .superRefine((x, ctx) => {
            if (new Set(x.affectedLayers).size !== x.affectedLayers.length)
              ctx.addIssue({
                code: 'custom',
                path: ['affectedLayers'],
                message: 'Duplicate affected layer.',
              });
            if (new Set(x.expect.map((e) => e.layer)).size !== x.expect.length)
              ctx.addIssue({
                code: 'custom',
                path: ['expect'],
                message: 'Duplicate expected layer.',
              });
            if (x.patches.length === 1 && x.gapMs !== 0)
              ctx.addIssue({
                code: 'custom',
                path: ['gapMs'],
                message: 'gapMs requires two overlapping patches.',
              });
          }),
      )
      .min(1)
      .max(16),
  })
  .strict()
  .superRefine((x, ctx) => {
    if (new Set(x.updates.map((u) => u.name)).size !== x.updates.length)
      ctx.addIssue({ code: 'custom', path: ['updates'], message: 'Duplicate runtime case name.' });
  });
export type RuntimeCases = z.infer<typeof runtimeCasesSchema>;
type Snapshot = {
  visibilityState?: string;
  layers: Array<{ name: string; host: any; children: any[] }>;
};
export function auditRuntimeCase(
  row: RuntimeCases['updates'][number],
  before: Snapshot,
  after: Snapshot,
  observations: Snapshot[],
  dropped = 0,
) {
  const names = before.layers.map((l) => l.name);
  if (new Set(names).size !== names.length) throw new Error('Runtime layer names must be unique.');
  for (const name of [...row.affectedLayers, ...row.expect.map((e) => e.layer)])
    if (!names.includes(name)) throw new Error(`Unknown runtime layer: ${name}`);
  for (const s of [after, ...observations])
    if (JSON.stringify(s.layers.map((l) => l.name)) !== JSON.stringify(names))
      throw new Error('Runtime layer mapping changed.');
  const unchanged = (s: Snapshot) =>
    JSON.stringify(s.layers.filter((l) => !row.affectedLayers.includes(l.name)));
  const baseline = unchanged(before);
  const failures: string[] = [];
  if (
    [before, after, ...observations].some(
      (s) => s.visibilityState !== undefined && s.visibilityState !== 'visible',
    )
  )
    failures.push('Runtime page hidden in an observed snapshot.');
  if (!observations.length) failures.push('No rendered observations.');
  if (dropped) failures.push(`Dropped ${dropped} observations.`);
  if (!observations.every((s) => unchanged(s) === baseline))
    failures.push('Unselected layer state changed during update.');
  if (unchanged(after) !== baseline)
    failures.push('Unselected layer state changed after settlement.');
  const values = row.expect.map((e) => {
    const layer = after.layers.find((l) => l.name === e.layer)!;
    const actual: Record<string, unknown> = {};
    if (e.text !== undefined) {
      actual.text = layer.children.map((c) => c.text ?? '').join('');
      if (actual.text !== e.text) failures.push(`${e.layer}: text mismatch.`);
    }
    if (e.visible !== undefined) {
      const h = layer.host;
      actual.visible =
        h.styles.display !== 'none' &&
        h.styles.visibility !== 'hidden' &&
        Number(h.styles.opacity) > 0 &&
        h.bounds.width > 0 &&
        h.bounds.height > 0;
      if (actual.visible !== e.visible) failures.push(`${e.layer}: host visibility mismatch.`);
    }
    if (e.backgroundColor !== undefined) {
      actual.backgroundColors = [layer.host, ...layer.children].map(
        (c) => c.styles.backgroundColor,
      );
      if (!(actual.backgroundColors as string[]).includes(e.backgroundColor))
        failures.push(`${e.layer}: background color mismatch.`);
    }
    return { layer: e.layer, expected: e, actual };
  });
  return {
    name: row.name,
    status: failures.length ? 'fail' : 'pass',
    observedSamples: observations.length,
    droppedObservations: dropped,
    unchangedLayerCount: names.length - row.affectedLayers.length,
    localityScope:
      'Exact observed host/descendant geometry, text and computed styles; no every-frame, painted-ink or timing claim.',
    failures,
    values,
  };
}

export function preflightRuntimeCases(
  casesInput: RuntimeCases,
  initialData: Record<string, unknown>,
  names: string[],
  validateMergedData: (data: Record<string, unknown>) => boolean,
) {
  const cases = runtimeCasesSchema.parse(casesInput);
  if (!names.length || new Set(names).size !== names.length)
    throw new Error('Runtime layer mapping must be nonempty and unique.');
  for (const row of cases.updates)
    for (const name of [...row.affectedLayers, ...row.expect.map((e) => e.layer)])
      if (!names.includes(name)) throw new Error(`Unknown runtime layer: ${name}`);
  let planned = structuredClone(initialData);
  // Validate the entire sequence before issuing any public runtime mutation.
  for (const row of cases.updates)
    for (const patch of row.patches) {
      for (const key of Object.keys(patch))
        if (!Object.hasOwn(initialData, key))
          throw new Error(`Runtime case ${row.name}: unknown data root ${key}.`);
      planned = mergeRuntimeUpdateRoots(planned, patch);
      if (!validateMergedData(planned))
        throw new Error(`Runtime case ${row.name}: merged root update fails exported schema.`);
    }
  return planned;
}

/** Caller loads/plays the exact packaged graphic to HOLD and retains the returned raw trace. */
export async function runDeclaredRuntimeCases(
  page: any,
  casesInput: RuntimeCases,
  initialData: Record<string, unknown>,
  validateMergedData: (data: Record<string, unknown>) => boolean,
) {
  const cases = runtimeCasesSchema.parse(casesInput),
    results: any[] = [];
  // Owned multi-page probes must keep RAF-driven playback foregrounded.
  await page.bringToFront();
  const names = await page.evaluate(() =>
    [
      ...document
        .querySelector('[data-ograf-roundtrip="true"]')!
        .shadowRoot!.querySelectorAll('[data-ograf-probe-layer-id]'),
    ].map((h) => (h as HTMLElement).dataset.ografProbeLayerName),
  );
  preflightRuntimeCases(cases, initialData, names, validateMergedData);
  let current = structuredClone(initialData);
  for (const row of cases.updates) {
    for (const patch of row.patches) current = mergeRuntimeUpdateRoots(current, patch);
    const trace = await page.evaluate(async (row: any) => {
      if (document.visibilityState !== 'visible')
        throw new Error('Runtime case page is not visible.');
      const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as any;
      if (!graphic?.shadowRoot) throw new Error('Runtime case graphic missing.');
      const hosts = [
        ...graphic.shadowRoot.querySelectorAll('[data-ograf-probe-layer-id]'),
      ] as HTMLElement[];
      const props = [
        'opacity',
        'display',
        'visibility',
        'transform',
        'width',
        'height',
        'left',
        'top',
        'color',
        'backgroundColor',
        'backgroundImage',
        'filter',
        'clipPath',
        'fontFamily',
        'fontSize',
        'fontWeight',
      ];
      const nodeState = (node: Element) => {
        const style = getComputedStyle(node),
          bounds = node.getBoundingClientRect();
        return {
          tag: node.tagName,
          text: node.children.length ? null : node.textContent,
          bounds: { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height },
          styles: Object.fromEntries(props.map((p) => [p, (style as any)[p]])),
        };
      };
      const snapshot = () => ({
        visibilityState: document.visibilityState,
        layers: hosts.map((h) => ({
          name: h.dataset.ografProbeLayerName,
          host: nodeState(h),
          children: [...h.querySelectorAll('*')].map(nodeState),
        })),
      });
      if (!hosts.length) throw new Error('Runtime case layer mapping missing.');
      const visibilityAtStart = document.visibilityState;
      const before = snapshot(),
        observations: any[] = [],
        startedAtMs = performance.now();
      let dropped = 0,
        running = true,
        raf = 0,
        timer: any;
      const sample = () => {
        if (!running) return;
        if (observations.length < 256)
          observations.push({ atMs: performance.now(), ...snapshot() });
        else dropped++;
        raf = requestAnimationFrame(sample);
      };
      raf = requestAnimationFrame(sample);
      try {
        const pending = (async () => {
          const calls = [];
          for (let i = 0; i < row.patches.length; i++) {
            if (i) await new Promise((r) => setTimeout(r, row.gapMs));
            const issuedAtMs = performance.now();
            calls.push(
              graphic
                .updateAction({ data: row.patches[i], skipAnimation: false })
                .then((response: any) => ({
                  issuedAtMs,
                  completedAtMs: performance.now(),
                  response,
                })),
            );
          }
          return Promise.all(calls);
        })();
        const responses = await Promise.race([
          pending,
          new Promise<never>((_, reject) => {
            timer = setTimeout(
              () => reject(new Error('Runtime case action timeout.')),
              row.timeoutMs,
            );
          }),
        ]);
        await new Promise((r) => setTimeout(r, row.settleMs));
        return {
          visibilityAtStart,
          before,
          after: snapshot(),
          observations,
          dropped,
          responses,
          startedAtMs,
          completedAtMs: performance.now(),
        };
      } catch (error) {
        return {
          visibilityAtStart,
          before,
          after: snapshot(),
          observations,
          dropped,
          responses: [],
          startedAtMs,
          completedAtMs: performance.now(),
          error: error instanceof Error ? error.message : String(error),
        };
      } finally {
        clearTimeout(timer);
        running = false;
        cancelAnimationFrame(raf);
      }
    }, row);
    const audit = auditRuntimeCase(
      row,
      trace.before,
      trace.after,
      trace.observations,
      trace.dropped,
    );
    if (
      trace.responses.length !== row.patches.length ||
      !trace.responses.every((x: any) => x.response?.statusCode === 200)
    ) {
      audit.status = 'fail';
      audit.failures.push('Public updateAction returned a non-200 status.');
    }
    results.push({ row, expectedAfterUpdate: structuredClone(current), ...trace, audit });
    // A rejected/timed-out public action can still be in flight. Never issue another row.
    if (trace.error) break;
  }
  return {
    version: 1,
    unsafeToContinue: results.some((r) => r.error),
    status: results.every((r) => r.audit.status === 'pass') ? 'pass' : 'fail',
    scope:
      'Declared realtime root-update cases at HOLD, exported-schema merged payloads, observed layer locality and host visibility only. No pixel/reference/frame-accurate/production approval.',
    results,
  };
}

/** A timed-out queued action must not block owned-page closure behind stop/dispose. */
export async function closeRuntimeProbePage(page: any, skipQueuedActions = false) {
  try {
    if (!skipQueuedActions)
      await page.evaluate(async () => {
        const observer = (globalThis as any).__ografRealtimeStyleObserver;
        if (observer?.running) observer.stop();
        const graphic = document.querySelector('[data-ograf-roundtrip="true"]') as any;
        if (graphic) {
          try {
            await graphic.stopAction({ skipAnimation: true });
          } catch {}
          try {
            await graphic.dispose({});
          } catch {}
          graphic.remove();
        }
        const urls = (globalThis as any).__ografPackageResourceUrls ?? {};
        for (const resources of Object.values(urls) as any[])
          for (const url of Object.values(resources) as string[]) URL.revokeObjectURL(url);
        for (const moduleUrl of Object.keys(urls)) URL.revokeObjectURL(moduleUrl);
        delete (globalThis as any).__ografPackageResourceUrls;
        delete (globalThis as any).__ografNonRealtimeContext;
      });
  } finally {
    await page.close();
  }
}
