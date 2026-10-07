import { describe, expect, it, vi } from 'vitest';
import Chart from 'chart.js/auto';
import type { ChartConfiguration, ChartItem, Plugin } from 'chart.js';
import {
  chartAnimationProgress,
  normalizeChartAnimation,
  createChartElement,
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
  const canvas = {
    width: 640,
    height: 360,
    style: {},
    dataset: {},
  } as unknown as HTMLCanvasElement;
  const context = new Proxy(
    { canvas, measureText: (value: string) => ({ width: value.length * 6 }) },
    {
      get(target, property) {
        if (property in target) return target[property as keyof typeof target];
        return () => undefined;
      },
    },
  );
  canvas.getContext = (() => context) as unknown as typeof canvas.getContext;
  return canvas;
}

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
    expect(Chart.getChart(canvas)!.data.datasets[0]!.data[0]).toBe(100);
    renderer.dispose();
    expect(Chart.getChart(canvas)).toBeUndefined();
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
