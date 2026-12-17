import fs from 'node:fs'; const O = '<work>/out/pr-tests/shader-gpu';
const names = { base: '7deec70', cdac: 'cdac04b', b384: 'b384ff1' };
const mean = a => a.reduce((x, y) => x + y, 0) / a.length; const f = (x, d = 1) => +x.toFixed(d);
const out = {};
for (const mode of ['capped', 'uncapped']) {
  const rows = [];
  for (const v of ['orig', 'params']) for (const b of ['base', 'cdac', 'b384']) {
    const runs = [1, 2, 3].map(r => JSON.parse(fs.readFileSync(`${O}/${mode}/${v}-${b}-r${r}.json`, 'utf8')));
    const g = (fn) => runs.map(fn);
    rows.push({ mode, fixture: v, build: names[b], draws: f(mean(g(r => r.drawsPerRaf)), 2), ctx: runs[0].webgl2Contexts, copies: f(mean(g(r => r.copiesPerRaf)), 2), fps: f(mean(g(r => r.fps)), 1), fpsRuns: g(r => r.fps).join('/'), frameMean: f(mean(g(r => r.frameMs.mean)), 2), p95: f(mean(g(r => r.frameMs.p95)), 2), over16: f(mean(g(r => r.framesOver16_7ms / r.rafFrames * 100)), 1), over33: f(mean(g(r => r.framesOver33ms)), 1), over33Runs: g(r => r.framesOver33ms).join('/'), maxFrame: Math.max(...g(r => r.frameMs.max)), busy: f(mean(g(r => r.mainThreadBusyPct)), 1), gpuProc: f(mean(g(r => r.gpuProcessCpuPct)), 1), gpuProcRuns: g(r => r.gpuProcessCpuPct).join('/'), utilBg: f(mean(g(r => r.gpuUtilBackground.utilMean)), 1), utilWin: f(mean(g(r => r.gpuUtilWindow.utilMean)), 1), utilDelta: f(mean(g(r => r.gpuUtilDelta)), 1), utilDeltaRuns: g(r => r.gpuUtilDelta).join('/'), mem: f(mean(g(r => r.gpuUtilWindow.memMiB)), 0), probs: runs.reduce((n, r) => n + r.consoleProblems.length, 0), frameCounter: g(r => r.counterText).join(' / ') });
  }
  out[mode] = rows;
}
fs.writeFileSync(`${O}/summary.json`, JSON.stringify(out, null, 1));
for (const mode of Object.keys(out)) { console.log('\n##', mode); console.log('fixture | build | draws/rAF | ctx | copies/rAF | fps (runs) | frame mean/p95 ms | >16.7ms % | >33ms n (runs) | busy % | GPU proc CPU % | GPU util bg->win (delta) | probs | counter'); for (const r of out[mode]) console.log([r.fixture, r.build, r.draws, r.ctx, r.copies, `${r.fps} (${r.fpsRuns})`, `${r.frameMean}/${r.p95}`, r.over16, `${r.over33} (${r.over33Runs})`, r.busy, `${r.gpuProc} (${r.gpuProcRuns})`, `${r.utilBg}->${r.utilWin} (${r.utilDelta}: ${r.utilDeltaRuns})`, r.probs, r.frameCounter].join(' | ')); }
