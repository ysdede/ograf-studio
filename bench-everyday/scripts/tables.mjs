// usage: node tables.mjs   -> data/summary.json and data/tables.md from data/{capped,uncapped,leak}/*.json
import fs from 'node:fs';
const D = '<work>/out/bench-everyday/data';
const B = ['base', 'shader', 'forkdev']; const BN = { base: '7deec70 (baseline)', shader: 'PR #11 (b384ff1)', forkdev: 'fork dev (a530602)' };
const DN = { d1: 'D1 lower third + ticker', d2: 'D2 300 moving shapes', d3: 'D3 text geometry' };
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length; const f = (x, d = 1) => (x == null || Number.isNaN(x)) ? '-' : (+x.toFixed(d)).toString();
const load = (mode, d, v, b) => [1, 2, 3].map(r => { const p = `${D}/${mode}/${d}-${v}-${b}-r${r}.json`; return fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, 'utf8')) : null; }).filter(Boolean);
const M = {
  fps: r => r.fps, fmean: r => r.frameMs.mean, fp95: r => r.frameMs.p95, fp99: r => r.frameMs.p99, over16: r => 100 * r.framesOver16_7ms / r.rafFrames, over33: r => r.framesOver33ms,
  busy: r => r.mainThreadBusyPct, gpuCpu: r => r.gpuProcessCpuPct, gpu3d: r => r.gpuEngine.util3dPct, gpuMem: r => r.gpuEngine.gpuProcMemMiB, smiDelta: r => r.gpuUtilDelta, smiMem: r => r.gpuMemDeltaMiB,
  draws: r => r.drawsPerRaf, ctx: r => r.webgl2Contexts, canv: r => r.canvasesInDom, copies: r => r.copiesPerRaf, heap: r => r.jsHeapMB.afterGc, render: r => r.rendererCpuPctAllTabs,
};
const summary = {}; const md = [];
for (const mode of ['capped', 'uncapped']) {
  summary[mode] = {}; md.push(`\n#### ${mode === 'capped' ? 'Mode A: default flags (display-locked rAF, 32 Hz Remote Desktop adapter)' : 'Mode B: uncapped rAF (--disable-gpu-vsync --disable-frame-rate-limit)'}\n`);
  for (const v of ['A', 'B']) {
    md.push(`\n**Variant ${v} (${v === 'A' ? 'no shaders' : 'shader layer + shader fill'})**, mean of 3 rounds (min-max in brackets for fps, main-thread busy, GPU 3D):\n`);
    md.push('| Design | Build | rAF fps | Frame mean / p95 / p99 ms | >16.7 ms % | >33 ms (n/run) | Main-thread busy % | GPU-proc CPU % | GPU 3D % (this process) | GPU mem MiB (this process) | nvidia-smi util delta | Draws/rAF | WebGL ctx | Copies/rAF | JS heap MB |');
    md.push('|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|');
    for (const d of ['d1', 'd2', 'd3']) for (const b of B) {
      const runs = load(mode, d, v, b); if (!runs.length) continue; const g = (k) => runs.map(M[k]); const rng = (k, dd = 1) => `${f(mean(g(k)), dd)} (${f(Math.min(...g(k)), dd)}-${f(Math.max(...g(k)), dd)})`;
      summary[mode][`${d}-${v}-${b}`] = Object.fromEntries(Object.keys(M).map(k => [k, { mean: +mean(g(k)).toFixed(3), runs: g(k).map(x => +x.toFixed(3)) }]));
      summary[mode][`${d}-${v}-${b}`].n = runs.length; summary[mode][`${d}-${v}-${b}`].gpuOK = runs.every(r => /NVIDIA/.test(r.renderer || ''));
      md.push(`| ${DN[d]} | ${BN[b]} | ${rng('fps')} | ${f(mean(g('fmean')), 2)} / ${f(mean(g('fp95')), 1)} / ${f(mean(g('fp99')), 1)} | ${f(mean(g('over16')), 1)} | ${g('over33').join('/')} | ${rng('busy')} | ${f(mean(g('gpuCpu')), 1)} | ${rng('gpu3d')} | ${f(mean(g('gpuMem')), 0)} | ${f(mean(g('smiDelta')), 1)} | ${f(mean(g('draws')), 2)} | ${f(mean(g('ctx')), 0)} | ${f(mean(g('copies')), 2)} | ${f(mean(g('heap')), 1)} |`);
    }
  }
}
// regression verdict on variant A (and B for the shader gain): lower-is-better metrics except fps
const verdict = (mode, d, v, b, k, higherBetter) => { const a = load(mode, d, v, 'base'), x = load(mode, d, v, b); if (a.length < 3 || x.length < 3) return null; const av = a.map(M[k]), xv = x.map(M[k]); const spread = Math.max(...av) - Math.min(...av); const diff = mean(xv) - mean(av);
  const worse = higherBetter ? xv.map((t, i) => t < av[i]) : xv.map((t, i) => t > av[i]); const better = higherBetter ? xv.map((t, i) => t > av[i]) : xv.map((t, i) => t < av[i]);
  const out = Math.abs(diff) > spread; const label = worse.every(Boolean) && out ? 'WORSE' : better.every(Boolean) && out ? 'better' : 'same'; return { base: +mean(av).toFixed(2), build: +mean(xv).toFixed(2), diff: +diff.toFixed(2), pct: +(100 * diff / (mean(av) || 1)).toFixed(1), baseSpread: +spread.toFixed(2), label }; };
summary.verdict = {}; md.push('\n#### Regression check against the baseline (rule: WORSE/better only if the sign agrees in all 3 rounds and the mean gap exceeds the baseline spread; otherwise same)\n');
md.push('| Mode | Variant | Design | Build | Metric | Baseline | Build | Diff | % | Baseline spread | Verdict |'); md.push('|---|---|---|---|---|---|---|---|---|---|---|');
for (const mode of ['capped', 'uncapped']) for (const v of ['A', 'B']) for (const d of ['d1', 'd2', 'd3']) for (const b of ['shader', 'forkdev']) {
  const ks = mode === 'capped' ? [['busy', false], ['gpuCpu', false], ['gpu3d', false], ['fmean', false]] : [['fps', true], ['busy', false], ['gpuCpu', false], ['gpu3d', false]];
  for (const [k, hb] of ks) { const r = verdict(mode, d, v, b, k, hb); if (!r) continue; summary.verdict[`${mode}-${v}-${d}-${b}-${k}`] = r; md.push(`| ${mode} | ${v} | ${d} | ${b} | ${k} | ${r.base} | ${r.build} | ${r.diff} | ${r.pct} | ${r.baseSpread} | ${r.label} |`); }
}
// leak
md.push('\n#### Take Out / Take In cycle (default flags; In, then 2 x Out+In; 2.5 s each; GC before each reading)\n'); md.push('| Design | Variant | Build | WebGL ctx created (In1 > In3) | Canvases in DOM (In1 > In3) | DOM nodes (In1 > In3) | JS heap MB after GC (In1 > In3) | GPU-proc mem MiB (In1 > In3) | Lost ctx | Console problems |'); md.push('|---|---|---|---|---|---|---|---|---|---|'); summary.leak = {};
for (const d of ['d1', 'd2', 'd3']) for (const v of ['A', 'B']) for (const b of B) { const p = `${D}/leak/${d}-${v}-${b}.json`; if (!fs.existsSync(p)) continue; const j = JSON.parse(fs.readFileSync(p, 'utf8')); const i1 = j.rows.find(r => r.phase === 'in-1'), i3 = j.rows.find(r => r.phase === 'in-3'); summary.leak[`${d}-${v}-${b}`] = { in1: i1, in3: i3, gpuOK: /NVIDIA/.test(j.renderer || '') };
  md.push(`| ${DN[d]} | ${v} | ${BN[b]} | ${i1.ctx} > ${i3.ctx} | ${i1.canvases} > ${i3.canvases} | ${i1.nodes} > ${i3.nodes} | ${i1.heapMB} > ${i3.heapMB} | ${i1.gpuMemMiB} > ${i3.gpuMemMiB} | ${i3.lost} | ${j.consoleProblems.length} |`); }
fs.writeFileSync(`${D}/summary.json`, JSON.stringify(summary, null, 1)); fs.writeFileSync(`${D}/tables.md`, md.join('\n') + '\n'); console.log(md.join('\n'));
