import { afterEach, describe, expect, it, vi } from 'vitest';
import { createChartElement, createRendererPluginSnapshot } from '@ograf-editor/scene-model';
import {
  disposeChart,
  mountChart,
  renderChartAnimationAtFrame,
  updateMountedChart,
  renderChartAnimationHistoryAtFrame,
  waitForChartsReady,
} from './chartRendering';

function chartHost() {
  const canvases: HTMLCanvasElement[] = [];
  const document = {
    createElement(tag: string) {
      const node: Record<string, unknown> = {
        style: {},
        dataset: {},
        width: 640,
        height: 360,
        appendChild: vi.fn(),
      };
      if (tag === 'canvas') {
        const context = new Proxy(
          { canvas: node, measureText: (value: string) => ({ width: value.length * 6 }) },
          {
            get(target, property) {
              if (property in target) return target[property as keyof typeof target];
              return () => undefined;
            },
          },
        );
        node.getContext = () => context;
        canvases.push(node as unknown as HTMLCanvasElement);
      }
      return node;
    },
  };
  return {
    host: {
      ownerDocument: document,
      dataset: {},
      appendChild: vi.fn(),
    } as unknown as HTMLElement,
    canvas: () => canvases[0]!,
  };
}

interface ProviderCalls {
  imports: number;
  creates: number;
  updates: number;
  disposes: number;
  frames: Array<[number, number]>;
  resets: number;
  frameRate?: number;
  resolve?: () => void;
}

function providerFixture(id: string, delayed = false) {
  const calls: ProviderCalls = {
    imports: 0,
    creates: 0,
    updates: 0,
    disposes: 0,
    frames: [],
    resets: 0,
  };
  vi.stubGlobal('__ografTestProviderCalls', calls);
  const source = `
    const calls = globalThis.__ografTestProviderCalls;
    calls.imports++;
    export default {
      apiVersion: 1,
      create(canvas, element, hostAPI) {
        calls.creates++;
        calls.frameRate = hostAPI.frameRate;
        let current = element;
        const renderer = {
          renderAtFrame(frame) { calls.frames.push([frame, current.data.datasets[0].data[0]]); },
          update(next) { current = next; calls.updates++; },
          resetAnimation() { calls.resets++; },
          dispose() { calls.disposes++; },
        };
        ${delayed ? 'return new Promise(resolve => { calls.resolve = () => resolve(renderer); });' : 'return renderer;'}
      },
    };
  `;
  const snapshot = createRendererPluginSnapshot({
    manifest: {
      schemaVersion: 1,
      apiVersion: 1,
      kind: 'chart',
      id,
      version: '1.0.0',
      name: 'Test provider',
      presets: ['bar'],
      license: 'MIT',
    },
    source,
    licenseText: 'MIT test fixture',
  });
  const element = createChartElement({
    provider: { id, version: snapshot.manifest.version, sha256: snapshot.sha256 },
  });
  return { calls, snapshot, element };
}

afterEach(() => {
  globalThis.__OGRAF_STUDIO_RENDERER_PLUGIN_POLICY__ = undefined;
  vi.useRealTimers();
});

describe('external renderer provider lifecycle', () => {
  it('requires a provider before creating any chart host or canvas', () => {
    const { host } = chartHost();
    const createElement = vi.spyOn(host.ownerDocument, 'createElement');
    expect(() => mountChart(host, createChartElement())).toThrow(/Choose a chart renderer plugin/);
    expect(createElement).not.toHaveBeenCalled();
    expect(host.appendChild).not.toHaveBeenCalled();
  });
  it('does not silently apply new chart options to a legacy pinned renderer', () => {
    const { snapshot, element } = providerFixture('test.legacy-features');
    const { host } = chartHost();
    expect(() =>
      mountChart(
        host,
        { ...element, presentation: { maxBarThickness: 40 } },
        { rendererPlugins: [snapshot] },
      ),
    ).toThrow('does not support presentation-v1');
    expect(host.appendChild).not.toHaveBeenCalled();
  });

  it('rejects invalid canonical updates without touching the currently on-air provider', async () => {
    const fixture = providerFixture('test.atomic-canonical-update');
    const snapshot = createRendererPluginSnapshot({
      ...fixture.snapshot,
      manifest: {
        ...fixture.snapshot.manifest,
        chartFeatures: ['canonical-data-v1', 'presentation-v1'],
      },
    });
    const element = {
      ...fixture.element,
      provider: {
        id: snapshot.manifest.id,
        version: snapshot.manifest.version,
        sha256: snapshot.sha256,
      },
    };
    const { host } = chartHost();
    mountChart(host, element, { rendererPlugins: [snapshot] });
    await waitForChartsReady(host);
    const invalid = {
      ...element,
      data: {
        ...element.data,
        mode: 'percentages' as const,
        rows: [{ id: 'one', label: 'One', value: 90 }],
      },
    };
    expect(() => updateMountedChart(host, invalid, { rendererPlugins: [snapshot] })).toThrow(
      'missing 10%',
    );
    expect(fixture.calls).toMatchObject({ updates: 0, disposes: 0 });
    renderChartAnimationAtFrame(host, element, 9);
    expect(fixture.calls.frames.at(-1)).toEqual([9, element.data.datasets[0]!.data[0]]);
    disposeChart(host);
  });

  it('replays the same event history after forward/backward seeks, including rapid interruption and skipped Takes', async () => {
    const { calls, snapshot, element } = providerFixture('test.morph-history');
    const { host } = chartHost();
    mountChart(host, element, { rendererPlugins: [snapshot] });
    await waitForChartsReady(host);
    const change = (value: number) => ({
      ...element,
      data: {
        ...element.data,
        datasets: [{ ...element.data.datasets[0]!, data: [value, 35, 15, 8] }],
      },
    });
    const history = [
      { frame: 0, element, reset: true, skip: true },
      { frame: 30, element: change(70) },
      { frame: 35, element: change(90) },
    ];
    calls.frames = [];
    expect(renderChartAnimationHistoryAtFrame(host, history, 40)).toBe(true);
    const forward = [...calls.frames];
    expect(forward).toEqual([
      [31, 42],
      [5, 70],
      [5, 90],
    ]);
    renderChartAnimationHistoryAtFrame(host, history, 15);
    calls.frames = [];
    renderChartAnimationHistoryAtFrame(host, history, 40);
    expect(calls.frames).toEqual(forward);
    expect(calls.resets).toBe(3);
    disposeChart(host);
  });
  it('loads pinned code once, keeps the latest seek/data during loading, and disposes each instance', async () => {
    const { calls, snapshot, element } = providerFixture('test.latest-data');
    const { host } = chartHost();
    mountChart(host, element, { rendererPlugins: [snapshot], frameRate: 10 });
    renderChartAnimationAtFrame(host, element, 7);
    const updated = structuredClone(element);
    updated.data.datasets[0]!.data[0] = 99;
    expect(updateMountedChart(host, updated, { rendererPlugins: [snapshot], frameRate: 10 })).toBe(
      true,
    );
    await waitForChartsReady(host);
    expect(calls).toMatchObject({ imports: 1, creates: 1, frameRate: 10 });
    expect(calls.frames.at(-1)).toEqual([7, 99]);

    const second = chartHost();
    mountChart(second.host, element, { rendererPlugins: [snapshot], frameRate: 10 });
    await waitForChartsReady(second.host);
    expect(calls).toMatchObject({ imports: 1, creates: 2 });
    disposeChart(host);
    disposeChart(second.host);
    expect(calls.disposes).toBe(2);
  });

  it('rejects altered bytes, unsupported chart types, and nested module imports before execution', async () => {
    const { calls, snapshot, element } = providerFixture('test.integrity');
    const altered = { ...snapshot, source: snapshot.source + '\n// changed' };
    expect(() => mountChart(chartHost().host, element, { rendererPlugins: [altered] })).toThrow(
      /integrity/,
    );
    expect(() =>
      mountChart(chartHost().host, { ...element, preset: 'pie' }, { rendererPlugins: [snapshot] }),
    ).toThrow(/does not support/);
    const nested = createRendererPluginSnapshot({
      ...snapshot,
      manifest: { ...snapshot.manifest, id: 'test.nested-import' },
      source: 'import "./extra.js"; export default {apiVersion:1,create(){}};',
    });
    const nestedElement = {
      ...element,
      provider: { id: nested.manifest.id, version: nested.manifest.version, sha256: nested.sha256 },
    };
    const { host } = chartHost();
    mountChart(host, nestedElement, { rendererPlugins: [nested] });
    await expect(waitForChartsReady(host)).rejects.toThrow(/self-contained|imports|import/i);
    expect(calls.imports).toBe(0);
    disposeChart(host);
  });

  it('checks trust before cached reuse and revokes a mounted provider when disabled', async () => {
    const { calls, snapshot, element } = providerFixture('test.revoked');
    let trusted = true;
    globalThis.__OGRAF_STUDIO_RENDERER_PLUGIN_POLICY__ = () => trusted;
    const { host } = chartHost();
    mountChart(host, element, { rendererPlugins: [snapshot] });
    await waitForChartsReady(host);
    trusted = false;
    expect(() => renderChartAnimationAtFrame(host, element, 3)).toThrow(/not trusted/);
    await expect(waitForChartsReady(host)).rejects.toThrow(/not trusted/);
    expect(() => mountChart(chartHost().host, element, { rendererPlugins: [snapshot] })).toThrow(
      /not trusted/,
    );
    expect(calls).toMatchObject({ imports: 1, creates: 1, disposes: 1 });
    disposeChart(host);
  });

  it('does not use a mounted snapshot when the current project catalog is missing or altered', async () => {
    const { snapshot, element } = providerFixture('test.current-catalog');
    const { host } = chartHost();
    mountChart(host, element, { rendererPlugins: [snapshot] });
    await waitForChartsReady(host);
    expect(() => updateMountedChart(host, element, { rendererPlugins: [] })).toThrow(
      /missing from this template/,
    );
    expect(() =>
      updateMountedChart(host, element, {
        rendererPlugins: [{ ...snapshot, source: snapshot.source + '// tampered' }],
      }),
    ).toThrow(/integrity/);
    disposeChart(host);
  });

  it('keys the module cache by exact plugin metadata as well as executable bytes', async () => {
    const { calls, snapshot, element } = providerFixture('test.version-cache');
    const nextVersion = createRendererPluginSnapshot({
      ...snapshot,
      manifest: { ...snapshot.manifest, version: '1.0.1' },
    });
    const first = chartHost();
    const second = chartHost();
    mountChart(first.host, element, { rendererPlugins: [snapshot] });
    await waitForChartsReady(first.host);
    mountChart(
      second.host,
      {
        ...element,
        provider: {
          id: nextVersion.manifest.id,
          version: nextVersion.manifest.version,
          sha256: nextVersion.sha256,
        },
      },
      { rendererPlugins: [nextVersion] },
    );
    await waitForChartsReady(second.host);
    expect(calls).toMatchObject({ imports: 2, creates: 2 });
    disposeChart(first.host);
    disposeChart(second.host);
  });

  it('rejects an asynchronous frame renderer and cleans up the failed instance', async () => {
    const { calls, snapshot, element } = providerFixture('test.async-render');
    const asynchronous = createRendererPluginSnapshot({
      ...snapshot,
      source: snapshot.source.replace('renderAtFrame(frame) {', 'async renderAtFrame(frame) {'),
    });
    const { host } = chartHost();
    mountChart(
      host,
      {
        ...element,
        provider: {
          id: asynchronous.manifest.id,
          version: asynchronous.manifest.version,
          sha256: asynchronous.sha256,
        },
      },
      { rendererPlugins: [asynchronous] },
    );
    await expect(waitForChartsReady(host)).rejects.toThrow(/must be synchronous/);
    expect(calls.disposes).toBe(1);
    disposeChart(host);
  });

  it('does not render a provider instance that completes after disposal', async () => {
    const { calls, snapshot, element } = providerFixture('test.disposed-pending', true);
    const { host } = chartHost();
    mountChart(host, element, { rendererPlugins: [snapshot] });
    await vi.waitFor(() => expect(calls.creates).toBe(1));
    const ready = waitForChartsReady(host);
    disposeChart(host);
    await ready;
    calls.resolve!();
    await vi.waitFor(() => expect(calls.disposes).toBe(1));
    expect(calls.frames).toEqual([]);
  });

  it('bounds initialization and disposes an instance that resolves after timeout', async () => {
    const { calls, snapshot, element } = providerFixture('test.timed-out', true);
    const { host } = chartHost();
    mountChart(host, element, { rendererPlugins: [snapshot] });
    await vi.waitFor(() => expect(calls.creates).toBe(1));
    await expect(waitForChartsReady(host)).rejects.toThrow(/2500 ms/);
    calls.resolve!();
    await vi.waitFor(() => expect(calls.disposes).toBe(1));
    expect(calls.frames).toEqual([]);
    disposeChart(host);
  });
});
