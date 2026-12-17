// usage: node probe.mjs <label> <htmlPath> <outJson>   (port 9410)
// Param-update correctness: A) running graphic, Function updates a static probe shader's slider every tick; B) graphic NOT played (no animation tick), one data update per frame.
import fs from 'node:fs';
const [label, html, outFile] = process.argv.slice(2); const port = +process.env.PORT || 9410;
async function open(url, preload) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map();
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Page.addScriptToEvaluateOnNewDocument', { source: preload }); await send('Page.navigate', { url });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
  return { ev, close: async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); } };
}
const preload = `(() => { const m = window.__p = { draws: [], probeShaders: new WeakSet(), probePrograms: new WeakSet(), allDraws: 0 };
 const P = WebGL2RenderingContext.prototype;
 const ss = P.shaderSource; P.shaderSource = function (s, src) { if (String(src).includes('OGRAF_PROBE')) m.probeShaders.add(s); return ss.call(this, s, src); };
 const at = P.attachShader; P.attachShader = function (p, s) { if (m.probeShaders.has(s)) m.probePrograms.add(p); return at.call(this, p, s); };
 for (const n of ['drawArrays', 'drawElements']) { const o = P[n]; P[n] = function (...a) { m.allDraws++; const r = o.apply(this, a); if (m.probePrograms.has(this.getParameter(this.CURRENT_PROGRAM))) { const v = this.getParameter(this.VIEWPORT); const px = new Uint8Array(4); this.readPixels(v[0] + (v[2] >> 1), v[1] + (v[3] >> 1), 1, 1, this.RGBA, this.UNSIGNED_BYTE, px); m.draws.push([performance.now(), px[0]]); m.last = px[0]; } return r; }; }
 })();`;
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const tab = await open('file:///' + html.replace(/\\/g, '/'), preload);
for (let i = 0; i < 40; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
const probeKey = await tab.ev(`(() => { const el = document.getElementById('stage').firstElementChild; const s = JSON.stringify(Object.keys(el)); return s; })()`);
const result = { label, html };
// ---- B: no animation tick (graphic loaded, not taken in). one data update per frame via updateAction
const KEY = 'shader_layer_35ca7659_5a09_424b_8969_97c2dba39299_probe';
result.B = JSON.parse(await tab.ev(`(async () => { const el = document.getElementById('stage').firstElementChild; const m = window.__p; const sets = []; const n0 = m.draws.length;
  const raf = () => new Promise(r => requestAnimationFrame(r));
  let firstErr = null;
  for (let k = 0; k < 120; k++) { await raf(); const byte = 20 + (k % 200); const t = performance.now(); try { const r = await el.updateAction({ data: { ${JSON.stringify(KEY)}: byte / 255 } }); if (r && r.statusCode >= 400 && !firstErr) firstErr = r; } catch (e) { if (!firstErr) firstErr = String(e); } sets.push([t, byte]); }
  await raf(); await raf(); await raf();
  const draws = m.draws.slice(n0);
  // for each set, time to first draw (at/after the set) showing that byte
  const lat = sets.map(([t, byte]) => { const d = draws.find(([dt, R]) => dt >= t && R === byte); return d ? d[0] - t : null; });
  const shown = lat.filter(x => x !== null).sort((a, b) => a - b);
  return JSON.stringify({ sets: sets.length, probeDraws: draws.length, shown: shown.length, neverShown: lat.length - shown.length, latencyMs: shown.length ? { median: shown[shown.length >> 1], p95: shown[Math.floor(shown.length * .95)], max: shown[shown.length - 1] } : null, lastDrawnR: m.last, lastSetByte: sets[sets.length - 1][1], firstErr, distinctR: new Set(draws.map(d => d[1])).size });
})()`));
result.probeAfterBHint = probeKey.slice(0, 80);
// ---- A: Take In, Function drives the probe every tick; compare displayed byte with the frame counter text
await tab.ev(`document.getElementById('play').click()`); await wait(3000);
result.A = JSON.parse(await tab.ev(`(async () => { const el = document.getElementById('stage').firstElementChild; const m = window.__p; const n0 = m.draws.length; const lags = []; let frozenMax = 0; let lastDraw = performance.now(); const t0 = performance.now();
  const readF = () => { const t = el.shadowRoot ? el.shadowRoot.textContent : ''; const x = /FRAME (\\d+)/.exec(t); return x ? +x[1] : null; };
  await new Promise(res => { function f(now) { const F = readF(); const d = m.draws; if (d.length && F !== null) { const R = d[d.length - 1][1]; lags.push(((F - R) % 256 + 256) % 256); const age = now - d[d.length - 1][0]; if (age > frozenMax) frozenMax = age; } if (now - t0 < 8000) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); });
  const draws = m.draws.slice(n0); const ls = lags.slice().sort((a, b) => a - b);
  return JSON.stringify({ rafSamples: lags.length, probeDraws: draws.length, distinctR: new Set(draws.map(d => d[1])).size, lagTicks: { median: ls[ls.length >> 1], p95: ls[Math.floor(ls.length * .95)], max: ls[ls.length - 1] }, finalCounter: readF(), lastR: m.last });
})()`));
await tab.close(); fs.writeFileSync(outFile, JSON.stringify(result, null, 1)); console.log(JSON.stringify(result)); process.exit(0);
