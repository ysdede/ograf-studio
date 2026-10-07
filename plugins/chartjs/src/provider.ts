import Chart from 'chart.js/auto';
import type { ChartConfiguration, ChartType, Plugin } from 'chart.js';
import type { ChartElement } from '@ograf-editor/scene-model';
import type { ChartRendererHostAPI, ChartRendererProvider } from '@ograf-editor/ograf-runtime';

const GEOMETRY_KEYS = [
  'x',
  'y',
  'base',
  'width',
  'height',
  'startAngle',
  'endAngle',
  'circumference',
  'outerRadius',
  'innerRadius',
] as const;
type Geometry = Partial<Record<(typeof GEOMETRY_KEYS)[number], number>>;
interface ChartGeometry {
  target: Record<string, unknown>;
  from: Geometry;
  to: Geometry;
  index: number;
}
interface ChartState {
  chart?: Chart | undefined;
  element: ChartElement;
  frame: number;
  geometry: ChartGeometry[];
  hostAPI: ChartRendererHostAPI;
}

function readGeometry(target: Record<string, unknown>): Geometry {
  return Object.fromEntries(
    GEOMETRY_KEYS.flatMap((key) =>
      typeof target[key] === 'number' && Number.isFinite(target[key]) ? [[key, target[key]]] : [],
    ),
  );
}

function applyGeometry(state: ChartState): void {
  const animation = state.hostAPI.normalizeChartAnimation(state.element.animation);
  for (const { target, from, to, index } of state.geometry) {
    const progress =
      animation.type === 'grow'
        ? state.hostAPI.chartAnimationProgress(animation, state.frame, index)
        : 1;
    for (const key of GEOMETRY_KEYS) {
      const end = to[key];
      if (end === undefined) continue;
      const start = from[key] ?? end;
      const value = progress === 1 ? end : start + (end - start) * progress;
      target[key] = ['width', 'height', 'circumference', 'outerRadius', 'innerRadius'].includes(key)
        ? Math.max(0, value)
        : value;
    }
  }
  const chart = state.chart;
  if (!chart) return;
  // The points setter invalidates Chart.js paths and Bézier control points after backward seeks.
  for (let index = 0; index < chart.data.datasets.length; index++) {
    const meta = chart.getDatasetMeta(index);
    if (meta.dataset && 'points' in meta.dataset) meta.dataset.points = meta.data;
  }
}

function animationPlugin(state: ChartState): Plugin {
  let savedContext = false;
  const restoreContext = (chart: Chart) => {
    if (savedContext) {
      chart.ctx.restore();
      savedContext = false;
    }
  };
  return {
    id: 'ograf-chart-animation',
    afterUpdate(chart) {
      state.chart = chart;
      const targets = chart.data.datasets.flatMap((_, datasetIndex) =>
        chart.getDatasetMeta(datasetIndex).data.map((target, index) => ({
          target: target as unknown as Record<string, unknown>,
          to: readGeometry(target as unknown as Record<string, unknown>),
          index,
        })),
      );
      chart.reset();
      state.geometry = targets.map((entry) => ({ ...entry, from: readGeometry(entry.target) }));
      applyGeometry(state);
    },
    beforeDraw(chart) {
      restoreContext(chart);
      applyGeometry(state);
    },
    beforeDatasetsDraw(chart) {
      const animation = state.hostAPI.normalizeChartAnimation(state.element.animation);
      const progress = Math.max(
        0,
        Math.min(1, state.hostAPI.chartAnimationProgress(animation, state.frame)),
      );
      if (animation.type !== 'reveal' && animation.type !== 'fade') return;
      chart.ctx.save();
      savedContext = true;
      if (animation.type === 'reveal') {
        const { left, top, width, height } = chart.chartArea;
        chart.ctx.beginPath();
        chart.ctx.rect(left, top, width * progress, height);
        chart.ctx.clip();
      } else chart.ctx.globalAlpha *= progress;
    },
    afterDatasetsDraw: restoreContext,
    afterDraw: restoreContext,
  };
}

function configuration(state: ChartState): ChartConfiguration {
  const element = state.element;
  const radial = element.preset === 'radar' || element.preset === 'polar-area';
  const cartesian = !radial && element.preset !== 'pie' && element.preset !== 'doughnut';
  const type: ChartType =
    element.preset === 'horizontal-bar' || element.preset === 'stacked-bar'
      ? 'bar'
      : element.preset === 'area'
        ? 'line'
        : element.preset === 'polar-area'
          ? 'polarArea'
          : element.preset;
  const clockAnimation = { duration: 0, animateRotate: true, animateScale: true };
  return {
    type,
    data: {
      labels: [...element.data.labels],
      datasets: element.data.datasets.map((dataset) => ({
        ...structuredClone(dataset),
        ...(element.preset === 'area' ? { fill: true } : {}),
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      devicePixelRatio: 1,
      animation: clockAnimation,
      events: [],
      indexAxis: element.preset === 'horizontal-bar' ? 'y' : 'x',
      plugins: {
        legend: {
          display: element.showLegend,
          labels: { color: element.textColor, font: { size: element.fontSize } },
        },
        tooltip: { enabled: false },
      },
      ...(radial
        ? {
            scales: {
              r: {
                grid: { display: element.showGrid, color: '#ffffff44' },
                angleLines: { display: element.showGrid, color: '#ffffff44' },
                pointLabels: { color: element.textColor, font: { size: element.fontSize } },
                ticks: {
                  color: element.textColor,
                  backdropColor: 'transparent',
                  font: { size: element.fontSize },
                },
              },
            },
          }
        : cartesian
          ? {
              scales: {
                x: {
                  stacked: element.preset === 'stacked-bar',
                  grid: { display: element.showGrid },
                  ticks: { color: element.textColor, font: { size: element.fontSize } },
                },
                y: {
                  stacked: element.preset === 'stacked-bar',
                  beginAtZero: true,
                  grid: { display: element.showGrid },
                  ticks: { color: element.textColor, font: { size: element.fontSize } },
                },
              },
            }
          : {}),
      elements: { line: { fill: element.preset === 'area' } },
    },
    plugins: [animationPlugin(state)],
  } as ChartConfiguration;
}

/** Chart.js lives entirely in this independently packaged renderer adapter. */
export const chartJsProvider: ChartRendererProvider = {
  apiVersion: 1,
  create(canvas, element, hostAPI) {
    const state: ChartState = { element, frame: 0, geometry: [], hostAPI };
    const mount = () => {
      state.chart = new Chart(canvas, configuration(state));
    };
    mount();
    return {
      renderAtFrame(frame) {
        state.frame = frame;
        applyGeometry(state);
        state.chart?.draw();
      },
      update(nextElement) {
        state.element = nextElement;
        state.chart?.destroy();
        state.geometry = [];
        mount();
      },
      dispose() {
        state.chart?.destroy();
        state.chart = undefined;
        state.geometry = [];
      },
    };
  },
};
