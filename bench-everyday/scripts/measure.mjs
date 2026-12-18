// usage: node measure.mjs <port> <label> <htmlPath> <seconds> <outJson> [leak]
// Real-GPU measurement of one exported realtime page: nvidia-smi background (10.5 s) before, Take In, 2.5 s settle, <seconds> window.
// With "leak": instead of the window, Take Out / Take In cycles, reporting WebGL contexts created, canvases in the DOM and the JS heap after GC.
import fs from 'node:fs'; import { spawn, spawnSync } from 'node:child_process'; import { OUT, wait, openTab, browserWs, procCpu, smi, smiStats } from './bench-lib.mjs';
const [port, label, html, secs, outFile, mode] = process.argv.slice(2);
const preload = `(() => { const m = window.__m = { draws: 0, copies: 0, copyPixels: 0, ctx: 0, lost: 0 };
 const P = WebGL2RenderingContext.prototype;
 for (const n of ['drawArrays', 'drawElements']) { const o = P[n]; P[n] = function (...a) { m.draws++; return o.apply(this, a); }; }
 const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (t === 'webgl2' || t === 'webgl') m.ctx++; return gc.call(this, t, ...a); };
 const ogc = typeof OffscreenCanvas !== 'undefined' ? OffscreenCanvas.prototype.getContext : null; if (ogc) OffscreenCanvas.prototype.getContext = function (t, ...a) { if (t === 'webgl2' || t === 'webgl') m.ctx++; return ogc.call(this, t, ...a); };
 const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (s, ...a) { if (s instanceof HTMLCanvasElement || (typeof OffscreenCanvas !== 'undefined' && s instanceof OffscreenCanvas)) { m.copies++; m.copyPixels += s.width * s.height; } return di.call(this, s, ...a); };
 addEventListener('webglcontextlost', () => m.lost++, true);
 })();`;
const bws = await browserWs(port);
const bgFile = `${OUT}/smi-bg-${label}.csv`; if (mode !== 'leak') { const bg = smi(bgFile); await wait(10500); bg.stop(); await wait(300); }
const tab = await openTab(port, 'file:///' + html.replace(/\\/g, '/'), preload);
await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
const t0load = Date.now();
for (let i = 0; i < 120; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
const loadMs = Date.now() - t0load;
const rendererProbe = () => tab.ev(`(() => { const c = document.createElement('canvas'); const gl = c.getContext('webgl2'); const e = gl && gl.getExtension('WEBGL_debug_renderer_info'); const r = e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : null; window.__m.ctx--; const l = gl && gl.getExtension('WEBGL_lose_context'); if (l) l.loseContext(); return r; })()`);
const geometry = () => tab.ev(`(() => { const r = (document.getElementById('stage') || document.body).getBoundingClientRect(); const deep = (root) => { if (root.querySelector('[data-ograf-direct-shaders]')) return true; for (const e of root.querySelectorAll('*')) if (e.shadowRoot && deep(e.shadowRoot)) return true; return false; }; return { innerWidth, innerHeight, stage: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)], directShadersLive: deep(document) }; })()`);
const gpuMem = () => { const pid = gpuPidNow; const r = spawnSync('powershell', ['-NoProfile', '-Command', `(Get-Counter '\\GPU Process Memory(pid_${pid}*)\\Dedicated Usage' -ErrorAction SilentlyContinue).CounterSamples | Measure-Object CookedValue -Sum | ForEach-Object { [math]::Round($_.Sum / 1MB, 1) }`], { encoding: 'utf8', windowsHide: true }); return +(r.stdout || '0').trim() || null; };
let gpuPidNow = null;
const state = () => tab.ev(`(() => ({ ctx: window.__m.ctx, lost: window.__m.lost, canvases: (function c(r){ let n = 0; for (const e of r.querySelectorAll('*')) { if (e.tagName === 'CANVAS') n++; if (e.shadowRoot) n += c(e.shadowRoot); } return n; })(document), nodes: document.getElementsByTagName('*').length }))()`);
const heap = async () => { await tab.send('HeapProfiler.collectGarbage'); await wait(300); const m = await tab.metrics(); return +(m.JSHeapUsedSize / 1048576).toFixed(1); };
let result;
if (mode === 'leak') {
  gpuPidNow = (await bws.send('SystemInfo.getProcessInfo')).result.processInfo.find(p => p.type === 'GPU')?.id; const geo = await geometry();
  const rows = [];
  await tab.ev(`document.getElementById('play').click()`); await wait(2500); rows.push({ phase: 'in-1', ...(await state()), heapMB: await heap(), gpuMemMiB: gpuMem() });
  for (let k = 2; k <= 3; k++) {
    await tab.ev(`document.getElementById('out').click()`); await wait(2500); rows.push({ phase: `out-${k - 1}`, ...(await state()), heapMB: await heap(), gpuMemMiB: gpuMem() });
    await tab.ev(`document.getElementById('play').click()`); await wait(2500); rows.push({ phase: `in-${k}`, ...(await state()), heapMB: await heap(), gpuMemMiB: gpuMem() });
  }
  const renderer = await rendererProbe(); const problems = tab.problems(); await tab.close(); bws.close();
  result = { label, html: html.split('/').pop(), mode: 'leak', renderer, geometry: geo, rows, consoleProblems: problems.slice(0, 5) };
} else {
  await tab.ev(`document.getElementById('play').click()`);
  await wait(2500);
  const geo = await geometry();
  const winFile = `${OUT}/smi-win-${label}.csv`; const sw = smi(winFile);
  const gpuPid = (await bws.send('SystemInfo.getProcessInfo')).result.processInfo.find(p => p.type === 'GPU')?.id; const engFile = `${OUT}/eng-${label}.csv`; fs.writeFileSync(engFile, '');
  const eng = spawn('powershell', ['-NoProfile', '-File', '<work>/scripts/bench-everyday/gpu-engine.ps1', String(gpuPid), String(Math.ceil(secs) + 1), engFile], { stdio: 'ignore', windowsHide: true }); await wait(300);
  const c0 = await procCpu(bws); const m0 = await tab.metrics(); const h0 = m0.JSHeapUsedSize;
  const r = JSON.parse(await tab.ev(`new Promise(res => { const d = window.__m; const s = { dr: d.draws, cp: d.copies, px: d.copyPixels }; let last = d.draws; const per = [], dt = []; let prev = performance.now(); const t0 = prev;
  const lt = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => lt.push(e.duration))).observe({ entryTypes: ['longtask'] }); } catch {}
  function f(now) { const c = d.draws; per.push(c - last); last = c; dt.push(now - prev); prev = now; if (now - t0 < ${secs * 1000}) requestAnimationFrame(f); else setTimeout(() => res(JSON.stringify({ seconds: (now - t0) / 1000, per, dt, draws: d.draws - s.dr, copies: d.copies - s.cp, copyPixels: d.copyPixels - s.px, ctx: d.ctx, longtasks: lt })), 50); }
  requestAnimationFrame(f); })`));
  const m1 = await tab.metrics(); const c1 = await procCpu(bws); sw.stop(); await new Promise(res => { eng.on('exit', res); setTimeout(res, 4000); }); try { eng.kill(); } catch {}
  const st = await state();
  const heapAfterGc = await heap();
  const renderer = await rendererProbe();
  const problems = tab.problems(); await tab.close(); bws.close();
  const per = r.per.slice(1), dt = r.dt.slice(1).sort((a, b) => a - b); const q = (p) => dt[Math.min(dt.length - 1, Math.floor(p * dt.length))];
  const hist = per.reduce((h, x) => (h[x] = (h[x] || 0) + 1, h), {});
  const wall = (m1.Timestamp - m0.Timestamp) || 1; const bgS = smiStats(bgFile), wS = smiStats(winFile);
  result = { label, html: html.split('/').pop(), mode: 'window', renderer, geometry: geo, loadMs, seconds: +r.seconds.toFixed(2), rafFrames: per.length, fps: +(per.length / r.seconds).toFixed(1), drawsPerRaf: +(r.draws / (per.length + 1)).toFixed(3), drawHistTop: Object.entries(hist).sort((a, b) => b[1] - a[1]).slice(0, 4), frameMs: { mean: +(dt.reduce((a, b) => a + b, 0) / dt.length).toFixed(2), p50: +q(.5).toFixed(2), p95: +q(.95).toFixed(2), p99: +q(.99).toFixed(2), max: +dt[dt.length - 1].toFixed(2) }, framesOver16_7ms: dt.filter(x => x > 16.7).length, framesOver33ms: dt.filter(x => x > 33.4).length, webgl2Contexts: r.ctx, canvasesInDom: st.canvases, lostContexts: st.lost, canvas2dCopies: r.copies, copiesPerRaf: +(r.copies / (per.length + 1)).toFixed(3), copyMPixelsPerSec: +(r.copyPixels / 1e6 / r.seconds).toFixed(1), longTasks: { n: r.longtasks.length, totalMs: +r.longtasks.reduce((a, b) => a + b, 0).toFixed(0) }, mainThreadBusyPct: +(((m1.TaskDuration - m0.TaskDuration) / wall) * 100).toFixed(1), scriptPct: +(((m1.ScriptDuration - m0.ScriptDuration) / wall) * 100).toFixed(1),
    gpuProcessCpuPct: +(((c1.GPU - c0.GPU) / r.seconds) * 100).toFixed(1), browserProcessCpuPct: +(((c1.browser - c0.browser) / r.seconds) * 100).toFixed(1), rendererCpuPctAllTabs: +(((c1.renderer - c0.renderer) / r.seconds) * 100).toFixed(1),
    jsHeapMB: { start: +(h0 / 1048576).toFixed(1), end: +(m1.JSHeapUsedSize / 1048576).toFixed(1), afterGc: heapAfterGc },
    gpuEngine: (() => { const rows = fs.readFileSync(engFile, 'utf8').trim().split(/\r?\n/).map(l => l.split(',').map(Number)).filter(r => r.length === 3 && !r.some(isNaN)); const m = (i) => +(rows.reduce((a, r) => a + r[i], 0) / (rows.length || 1)).toFixed(2); return { samples: rows.length, gpuPid, util3dPct: m(0), utilAllEnginesPct: m(1), gpuProcMemMiB: m(2), max3dPct: Math.max(0, ...rows.map(r => r[0])) }; })(), gpuUtilBackground: bgS, gpuUtilWindow: wS, gpuUtilDelta: +(wS.utilMean - bgS.utilMean).toFixed(1), gpuMemDeltaMiB: +(wS.memMiB - bgS.memMiB).toFixed(0), consoleProblems: problems.slice(0, 5) };
}
fs.writeFileSync(outFile, JSON.stringify(result, null, 1));
console.log(JSON.stringify(mode === 'leak' ? { label, renderer: /NVIDIA/.test(result.renderer || '') ? 'NVIDIA' : result.renderer, rows: result.rows.map(r => [r.phase, r.ctx, r.canvases, r.heapMB]) } : { label, gpu: /NVIDIA/.test(result.renderer || '') ? 'NVIDIA' : result.renderer, fps: result.fps, draws: result.drawsPerRaf, ctx: result.webgl2Contexts, copies: result.copiesPerRaf, busy: result.mainThreadBusyPct, gpuProc: result.gpuProcessCpuPct, utilBg: result.gpuUtilBackground.utilMean, utilWin: result.gpuUtilWindow.utilMean, eng3d: result.gpuEngine.util3dPct, engMem: result.gpuEngine.gpuProcMemMiB, p95: result.frameMs.p95 }));
process.exit(0);
