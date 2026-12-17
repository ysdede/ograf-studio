// usage: node measure.mjs <label> <htmlPath> <seconds> <outJson> [edgePort=9410]
// Takes In the exported realtime preview, waits 2.5 s, then measures WebGL draws / Canvas2D copies per rAF, frame timing, main-thread time.
import fs from 'node:fs';
const [label, html, secs, outFile, port = '9410'] = process.argv.slice(2);
async function open(url, preload) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: preload });
  await send('Page.navigate', { url });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
  const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map(m => [m.name, m.value]));
  return { send, ev, metrics, close: async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); } };
}
const preload = `(() => { const m = window.__m = { draws: 0, copies: 0, copyPixels: 0, ctx: 0 };
 const P = WebGL2RenderingContext.prototype;
 for (const n of ['drawArrays', 'drawElements']) { const o = P[n]; P[n] = function (...a) { m.draws++; return o.apply(this, a); }; }
 const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { if (t === 'webgl2') m.ctx++; return gc.call(this, t, ...a); };
 const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (s, ...a) { if (s instanceof HTMLCanvasElement) { m.copies++; m.copyPixels += s.width * s.height; } return di.call(this, s, ...a); };
 })();`;
const tab = await open('file:///' + html.replace(/\\/g, '/'), preload);
const wait = (ms) => new Promise(r => setTimeout(r, ms));
for (let i = 0; i < 40; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
await tab.ev(`document.getElementById('play').click()`);
await wait(2500);
const m0 = await tab.metrics();
const r = JSON.parse(await tab.ev(`new Promise(res => { const d = window.__m; const s = { dr: d.draws, cp: d.copies, px: d.copyPixels }; let last = d.draws; const per = [], dt = []; let prev = performance.now(); const t0 = prev;
  const lt = []; try { new PerformanceObserver(l => l.getEntries().forEach(e => lt.push(e.duration))).observe({ entryTypes: ['longtask'] }); } catch {}
  function f(now) { const c = d.draws; per.push(c - last); last = c; dt.push(now - prev); prev = now; if (now - t0 < ${secs * 1000}) requestAnimationFrame(f); else setTimeout(() => res(JSON.stringify({ seconds: (now - t0) / 1000, per, dt, draws: d.draws - s.dr, copies: d.copies - s.cp, copyPixels: d.copyPixels - s.px, ctx: d.ctx, longtasks: lt })), 50); }
  requestAnimationFrame(f); })`));
const m1 = await tab.metrics();
const text = await tab.ev(`document.body.innerText.match(/FRAME \\d+/)?.[0] ?? null`);
await tab.close();
const per = r.per.slice(1), dt = r.dt.slice(1).sort((a, b) => a - b); const q = (p) => dt[Math.min(dt.length - 1, Math.floor(p * dt.length))];
const hist = per.reduce((h, x) => (h[x] = (h[x] || 0) + 1, h), {});
const out = { label, html, seconds: +r.seconds.toFixed(2), rafFrames: per.length, fps: +(per.length / r.seconds).toFixed(1), drawsPerRaf: +(r.draws / (per.length + 1)).toFixed(3), hist, frameMs: { mean: +(dt.reduce((a, b) => a + b, 0) / dt.length).toFixed(2), p50: +q(.5).toFixed(2), p95: +q(.95).toFixed(2), p99: +q(.99).toFixed(2), max: +dt[dt.length - 1].toFixed(2) }, framesOver20ms: dt.filter(x => x > 20).length, framesOver33ms: dt.filter(x => x > 33.4).length, webgl2Contexts: r.ctx, canvas2dCopies: r.copies, copiesPerRaf: +(r.copies / (per.length + 1)).toFixed(3), copyMPixelsPerSec: +(r.copyPixels / 1e6 / r.seconds).toFixed(1), longTasks: { n: r.longtasks.length, totalMs: +r.longtasks.reduce((a, b) => a + b, 0).toFixed(0) }, mainThreadBusyPct: +(((m1.TaskDuration - m0.TaskDuration) / ((m1.Timestamp - m0.Timestamp) || 1)) * 100).toFixed(1), scriptPct: +(((m1.ScriptDuration - m0.ScriptDuration) / ((m1.Timestamp - m0.Timestamp) || 1)) * 100).toFixed(1), counterText: text };
fs.writeFileSync(outFile, JSON.stringify(out, null, 1)); console.log(JSON.stringify(out)); process.exit(0);
