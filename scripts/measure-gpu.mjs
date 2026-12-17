// usage: node measure-gpu.mjs <port> <label> <htmlPath> <seconds> <outJson>
// Real-GPU variant of measure.mjs: nvidia-smi background (10 s) + window samples, CDP SystemInfo process CPU, frames over 16.7/20/33.4 ms.
import fs from 'node:fs'; import { OUT, wait, openTab, browserWs, procCpu, smi, smiStats } from './gpu-lib.mjs';
const [port, label, html, secs, outFile] = process.argv.slice(2);
const preload = `(() => { const m = window.__m = { draws: 0, copies: 0, copyPixels: 0, ctx: 0 };
 const P = WebGL2RenderingContext.prototype;
 for (const n of ['drawArrays', 'drawElements']) { const o = P[n]; P[n] = function (...a) { m.draws++; return o.apply(this, a); }; }
 const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (t === 'webgl2') m.ctx++; return gc.call(this, t, ...a); };
 const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (s, ...a) { if (s instanceof HTMLCanvasElement) { m.copies++; m.copyPixels += s.width * s.height; } return di.call(this, s, ...a); };
 })();`;
const bws = await browserWs(port);
// background load before this run
const bgFile = `${OUT}/smi-bg-${label}.csv`; const bg = smi(bgFile); await wait(10500); bg.stop(); await wait(300);
const tab = await openTab(port, 'file:///' + html.replace(/\\/g, '/'), preload);
for (let i = 0; i < 40; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
await tab.ev(`document.getElementById('play').click()`);
await wait(2500);
const winFile = `${OUT}/smi-win-${label}.csv`; const sw = smi(winFile); await wait(300);
const c0 = await procCpu(bws); const m0 = await tab.metrics();
const r = JSON.parse(await tab.ev(`new Promise(res => { const d = window.__m; const s = { dr: d.draws, cp: d.copies, px: d.copyPixels }; let last = d.draws; const per = [], dt = []; let prev = performance.now(); const t0 = prev;
  const lt = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => lt.push(e.duration))).observe({ entryTypes: ['longtask'] }); } catch {}
  function f(now) { const c = d.draws; per.push(c - last); last = c; dt.push(now - prev); prev = now; if (now - t0 < ${secs * 1000}) requestAnimationFrame(f); else setTimeout(() => res(JSON.stringify({ seconds: (now - t0) / 1000, per, dt, draws: d.draws - s.dr, copies: d.copies - s.cp, copyPixels: d.copyPixels - s.px, ctx: d.ctx, longtasks: lt })), 50); }
  requestAnimationFrame(f); })`));
const m1 = await tab.metrics(); const c1 = await procCpu(bws); sw.stop(); await wait(300);
const text = await tab.ev(`document.body.innerText.match(/FRAME \\d+/)?.[0] ?? null`);
const problems = tab.problems(); await tab.close(); bws.close();
const per = r.per.slice(1), dt = r.dt.slice(1).sort((a, b) => a - b); const q = (p) => dt[Math.min(dt.length - 1, Math.floor(p * dt.length))];
const hist = per.reduce((h, x) => (h[x] = (h[x] || 0) + 1, h), {});
const wall = (m1.Timestamp - m0.Timestamp) || 1; const bgS = smiStats(bgFile), wS = smiStats(winFile);
const out = { label, html: html.split('/').pop(), seconds: +r.seconds.toFixed(2), rafFrames: per.length, fps: +(per.length / r.seconds).toFixed(1), drawsPerRaf: +(r.draws / (per.length + 1)).toFixed(3), hist, frameMs: { mean: +(dt.reduce((a, b) => a + b, 0) / dt.length).toFixed(2), p50: +q(.5).toFixed(2), p95: +q(.95).toFixed(2), p99: +q(.99).toFixed(2), max: +dt[dt.length - 1].toFixed(2) }, framesOver16_7ms: dt.filter(x => x > 16.7).length, framesOver20ms: dt.filter(x => x > 20).length, framesOver33ms: dt.filter(x => x > 33.4).length, webgl2Contexts: r.ctx, canvas2dCopies: r.copies, copiesPerRaf: +(r.copies / (per.length + 1)).toFixed(3), copyMPixelsPerSec: +(r.copyPixels / 1e6 / r.seconds).toFixed(1), longTasks: { n: r.longtasks.length, totalMs: +r.longtasks.reduce((a, b) => a + b, 0).toFixed(0) }, mainThreadBusyPct: +(((m1.TaskDuration - m0.TaskDuration) / wall) * 100).toFixed(1), scriptPct: +(((m1.ScriptDuration - m0.ScriptDuration) / wall) * 100).toFixed(1),
  gpuProcessCpuPct: +(((c1.GPU - c0.GPU) / (r.seconds)) * 100).toFixed(1), browserProcessCpuPct: +(((c1.browser - c0.browser) / r.seconds) * 100).toFixed(1), rendererCpuPctAllTabs: +(((c1.renderer - c0.renderer) / r.seconds) * 100).toFixed(1),
  gpuUtilBackground: bgS, gpuUtilWindow: wS, gpuUtilDelta: +(wS.utilMean - bgS.utilMean).toFixed(1), consoleProblems: problems.slice(0, 5), counterText: text };
fs.writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify({ label, fps: out.fps, draws: out.drawsPerRaf, ctx: out.webgl2Contexts, copies: out.copiesPerRaf, busy: out.mainThreadBusyPct, gpuProc: out.gpuProcessCpuPct, utilBg: bgS.utilMean, utilWin: wS.utilMean, p95: out.frameMs.p95 })); process.exit(0);
