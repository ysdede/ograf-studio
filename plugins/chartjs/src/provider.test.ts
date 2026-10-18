import { describe, expect, it, vi } from 'vitest';
import Chart from 'chart.js/auto';
import type { ChartConfiguration, ChartItem, Plugin } from 'chart.js';
import {
  chartAnimationProgress,
  normalizeChartAnimation,
  createChartElement,
  parseChartData,
  type ChartPreset,
} from '@ograf-editor/scene-model';
import { chartJsProvider } from './provider';

vi.mock('chart.js/auto', async (importOriginal) => {
  const original = await importOriginal<typeof import('chart.js/auto')>();
  const { BasicPlatform } = await import('chart.js');
  // BasicPlatform ordinarily disables reset flags; preserve the browser provider configuration.
  class FrameSamplingPlatform extends BasicPlatform {
    override updateConfig(): void {}
  }
  class FrameSamplingChart extends original.default {
    constructor(item: ChartItem, configuration: ChartConfiguration) {
      super(item, { ...configuration, platform: FrameSamplingPlatform });
    }
  }
  return { ...original, default: FrameSamplingChart };
});

function canvasFixture() {
  const calls: Array<{
    method: PropertyKey;
    args: unknown[];
    fillStyle: unknown;
    strokeStyle: unknown;
  }> = [];
  const canvas = {
    width: 640,
    height: 360,
    style: {},
    dataset: {},
  } as unknown as HTMLCanvasElement;
  const context = new Proxy(
    {
      canvas,
      measureText: (value: string) => ({ width: value.length * 6 }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
    },
    {
      get(target, property) {
        if (property in target) return target[property as keyof typeof target];
        return (...args: unknown[]) => {
          calls.push({
            method: property,
            args,
            fillStyle: Reflect.get(target, 'fillStyle'),
            strokeStyle: Reflect.get(target, 'strokeStyle'),
          });
        };
      },
    },
  );
  canvas.getContext = (() => context) as unknown as typeof canvas.getContext;
  Object.assign(canvas, { calls });
  return canvas;
}
const canvasCalls = (canvas: HTMLCanvasElement) =>
  (
    canvas as unknown as {
      calls: Array<{
        method: PropertyKey;
        args: unknown[];
        fillStyle: unknown;
        strokeStyle: unknown;
      }>;
    }
  ).calls;

const hostAPI = {
  apiVersion: 1 as const,
  frameRate: 25,
  chartAnimationProgress,
  normalizeChartAnimation,
  chartAnimationEndFrame: () => 20,
};
const presets: ChartPreset[] = [
  'bar',
  'horizontal-bar',
  'stacked-bar',
  'line',
  'area',
  'pie',
  'doughnut',
  'radar',
  'polar-area',
];
const animation = {
  type: 'grow' as const,
  durationFrames: 20,
  delayFrames: 0,
  staggerFrames: 0,
  easing: 'linear' as const,
  replayOnUpdate: true,
};

function geometry(chart: Chart) {
  return chart.data.datasets.map((_, index) =>
    chart.getDatasetMeta(index).data.map((point) => {
      const target = point as unknown as Record<string, number>;
      return Object.fromEntries(
        ['x', 'y', 'base', 'width', 'height', 'startAngle', 'endAngle', 'outerRadius'].flatMap(
          (key) => (typeof target[key] === 'number' ? [[key, target[key]]] : []),
        ),
      );
    }),
  );
}

describe('standalone Chart.js provider with real controllers', () => {
  it.each(presets)(
    '%s separates mark-only paint coverage from axes and preserves foreground options',
    (preset) => {
      const canvas = canvasFixture();
      const mask = canvasFixture();
      const foreground = canvasFixture();
      const element = createChartElement({
        preset,
        animation,
        fill: '#ffffff',
        presentation: { valueLabels: { show: true, suffix: '%' } },
      });
      const renderer = chartJsProvider.create(canvas, element, hostAPI);
      if ('then' in renderer) throw new Error('Expected synchronous provider.');
      const chart = Chart.getChart(canvas)!;
      renderer.renderAtFrame(20);
      const originals = chart.data.datasets.flatMap((_, index) =>
        chart.getDatasetMeta(index).data.map((point) => point.options),
      );
      expect(renderer.renderMarkLayers).toBeTypeOf('function');
      renderer.renderMarkLayers!(mask, foreground);
      expect(canvasCalls(mask).some((call) => call.method === 'fillText')).toBe(false);
      expect(
        canvasCalls(mask).some((call) => call.method === 'fill' && call.fillStyle === '#ffffff'),
      ).toBe(true);
      expect(
        chart.data.datasets.flatMap((_, index) =>
          chart.getDatasetMeta(index).data.map((point) => point.options),
        ),
      ).toEqual(originals);
      expect(chart.canvas).toBe(canvas);
      if (['bar', 'horizontal-bar', 'stacked-bar'].includes(preset)) {
        expect(
          canvasCalls(foreground).some(
            (call) => call.method === 'fillText' && String(call.args[0]).endsWith('%'),
          ),
        ).toBe(true);
        expect(
          canvasCalls(canvas).some(
            (call) => call.method === 'fillText' && String(call.args[0]).endsWith('%'),
          ),
        ).toBe(false);
      }
      renderer.dispose();
    },
  );
  it.each(presets)('%s grows and restores geometry after backward seeks', (preset) => {
    const canvas = canvasFixture();
    const element = createChartElement({ preset, animation });
    const renderer = chartJsProvider.create(canvas, element, hostAPI);
    if ('then' in renderer) throw new Error('The Chart.js provider initializes synchronously.');
    const chart = Chart.getChart(canvas)!;
    const ranges = Object.fromEntries(
      Object.entries(chart.scales).map(([id, scale]) => [id, [scale.min, scale.max]]),
    );
    const initial = geometry(chart);
    renderer.renderAtFrame(10);
    const halfway = geometry(chart);
    renderer.renderAtFrame(20);
    expect(geometry(chart)).not.toEqual(halfway);
    expect(halfway).not.toEqual(initial);
    renderer.renderAtFrame(10);
    expect(geometry(chart)).toEqual(halfway);
    renderer.renderAtFrame(0);
    expect(geometry(chart)).toEqual(initial);
    expect(
      Object.fromEntries(
        Object.entries(chart.scales).map(([id, scale]) => [id, [scale.min, scale.max]]),
      ),
    ).toEqual(ranges);
    renderer.dispose();
    expect(Chart.getChart(canvas)).toBeUndefined();
  });

  it('retains sampled progress after resize and updates the same canvas', () => {
    const canvas = canvasFixture();
    const element = createChartElement({ preset: 'horizontal-bar', animation });
    const renderer = chartJsProvider.create(canvas, element, hostAPI);
    if ('then' in renderer) throw new Error('Expected synchronous provider.');
    const chart = Chart.getChart(canvas)!;
    renderer.renderAtFrame(10);
    chart.resize(800, 400);
    const halfway = geometry(chart);
    renderer.renderAtFrame(20);
    expect(geometry(chart)).not.toEqual(halfway);
    renderer.renderAtFrame(10);
    expect(geometry(chart)).toEqual(halfway);
    const updated = structuredClone(element);
    updated.data.datasets[0]!.data[0] = 100;
    renderer.update(updated);
    expect(Chart.getChart(canvas)).toBe(chart);
    expect(Chart.getChart(canvas)!.data.datasets[0]!.data[0]).toBe(100);
    renderer.dispose();
    expect(Chart.getChart(canvas)).toBeUndefined();
  });

  it('uses a fixed percentage axis, bounded row thickness and one numeric label source', () => {
    const canvas = canvasFixture();
    const element = createChartElement({
      preset: 'horizontal-bar',
      animation,
      data: parseChartData({
        mode: 'percentages',
        rows: [
          { id: 'first', label: 'Transit', value: 48 },
          { id: 'second', label: 'Car', value: 32 },
          { id: 'third', label: 'Other', value: 20 },
        ],
      }),
      presentation: {
        fontFamily: 'Inter',
        fontWeight: 700,
        maxBarThickness: 32,
        valueAxis: { step: 20 },
        valueLabels: { show: true, decimals: 1 },
        gradient: { from: '#2676EF', to: '#8FC6F4' },
      },
    });
    const renderer = chartJsProvider.create(canvas, element, hostAPI);
    if ('then' in renderer) throw new Error('Expected synchronous provider.');
    const chart = Chart.getChart(canvas)!;
    renderer.renderAtFrame(20);
    expect([chart.scales.x!.min, chart.scales.x!.max]).toEqual([0, 100]);
    expect(chart.scales.x!.ticks.map((tick) => tick.label)).toContain('100%');
    expect(chart.data.labels).toEqual(['Transit', 'Car', 'Other']);
    expect(
      chart
        .getDatasetMeta(0)
        .data.every((point) => (point as unknown as { height: number }).height <= 32),
    ).toBe(true);
    renderer.dispose();
  });

  it('keeps one-category bars deliberate and updates 1 to 6 rows without replacing the canvas', () => {
    const canvas = canvasFixture();
    const element = createChartElement({
      preset: 'horizontal-bar',
      animation,
      data: parseChartData({
        mode: 'counts',
        rows: [{ id: 'only', label: 'Only category', value: 8 }],
      }),
      presentation: { maxBarThickness: 40 },
    });
    const renderer = chartJsProvider.create(canvas, element, hostAPI);
    if ('then' in renderer) throw new Error('Expected synchronous provider.');
    const chart = Chart.getChart(canvas)!;
    renderer.renderAtFrame(20);
    expect(
      (chart.getDatasetMeta(0).data[0] as unknown as { height: number }).height,
    ).toBeLessThanOrEqual(40);
    renderer.update({
      ...element,
      data: parseChartData({
        mode: 'counts',
        rows: Array.from({ length: 6 }, (_, index) => ({
          id: String(index),
          label: `Category ${index}`,
          value: index + 1,
        })),
      }),
    });
    expect(Chart.getChart(canvas)).toBe(chart);
    expect(chart.getDatasetMeta(0).data).toHaveLength(6);
    expect([chart.scales.x!.min, chart.scales.x!.max]).toEqual([0, 100]);
    renderer.dispose();
  });

  it('morphs changed bars from the displayed pose, preserves unchanged bars and seeks deterministically', () => {
    const canvas = canvasFixture();
    const data = (values: number[]) =>
      parseChartData({
        mode: 'percentages',
        rows: values.map((value, index) => ({
          id: String(index),
          label: `Category ${index}`,
          value,
        })),
      });
    const element = createChartElement({
      preset: 'horizontal-bar',
      data: data([48, 32, 20]),
      animation: { ...animation, updateMode: 'morph' },
    });
    const renderer = chartJsProvider.create(canvas, element, hostAPI);
    if ('then' in renderer) throw new Error('Expected synchronous provider.');
    const chart = Chart.getChart(canvas)!;
    renderer.renderAtFrame(20);
    const old = geometry(chart);
    renderer.update({ ...element, data: data([40, 40, 20]) });
    renderer.renderAtFrame(0);
    expect(geometry(chart)).toEqual(old);
    renderer.renderAtFrame(10);
    const middle = geometry(chart);
    expect(middle[0]![2]).toEqual(old[0]![2]);
    renderer.renderAtFrame(20);
    expect(geometry(chart)).not.toEqual(middle);
    renderer.renderAtFrame(10);
    expect(geometry(chart)).toEqual(middle);
    // Rapid interruption starts from this displayed half-way result, never nominal zero.
    renderer.update({ ...element, data: data([30, 50, 20]) });
    renderer.renderAtFrame(0);
    expect(geometry(chart)).toEqual(middle);
    renderer.renderAtFrame(20);
    renderer.resetAnimation?.();
    renderer.renderAtFrame(0);
    expect(geometry(chart)[0]![0]!.width ?? 0).toBe(0);
    renderer.dispose();
  });

  it('retains the mounted chart and values after an invalid distribution update', () => {
    const canvas = canvasFixture();
    const element = createChartElement({ preset: 'horizontal-bar', animation });
    const renderer = chartJsProvider.create(canvas, element, hostAPI);
    if ('then' in renderer) throw new Error('Expected synchronous provider.');
    const chart = Chart.getChart(canvas)!;
    const invalid = {
      ...element,
      data: {
        ...element.data,
        mode: 'percentages' as const,
        rows: [{ id: 'one', label: 'One', value: 90 }],
      },
    };
    expect(() => renderer.update(invalid)).toThrow('missing 10%');
    expect(Chart.getChart(canvas)).toBe(chart);
    expect(chart.data.datasets[0]!.data).toEqual(element.data.datasets[0]!.data);
    renderer.dispose();
  });

  it('samples curved area fills and strokes from the same control points', () => {
    const canvas = canvasFixture();
    const element = createChartElement({ preset: 'area', animation });
    Object.assign(element.data.datasets[0]!, { tension: 0.35 });
    let before: unknown;
    let after: unknown;
    const controlPoints = (chart: Chart) =>
      chart.getDatasetMeta(0).data.map((point) => {
        const target = point as unknown as Record<string, number>;
        return ['cp1x', 'cp1y', 'cp2x', 'cp2y'].map((key) => target[key]);
      });
    const monitor: Plugin = {
      id: 'ograf-test-curve-sample',
      beforeDatasetDraw(chart) {
        before = controlPoints(chart);
      },
      afterDatasetDraw(chart) {
        after = controlPoints(chart);
      },
    };
    Chart.register(monitor);
    const renderer = chartJsProvider.create(canvas, element, hostAPI);
    if ('then' in renderer) throw new Error('Expected synchronous provider.');
    try {
      renderer.renderAtFrame(10);
      expect(before).toEqual(after);
      renderer.renderAtFrame(20);
      renderer.renderAtFrame(10);
      expect(before).toEqual(after);
    } finally {
      renderer.dispose();
      Chart.unregister(monitor);
    }
  });
});
