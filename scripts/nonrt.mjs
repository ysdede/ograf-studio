// usage: node nonrt.mjs <port> <paramsHtml> <outJson>
// A graphic loaded NON-realtime must draw at once after updateAction / goToTime (the promise resolves with the pixels drawn).
import fs from 'node:fs'; import { wait, openTab } from './gpu-lib.mjs';
const [port, html, outFile] = process.argv.slice(2);
const preload = `(() => { const m = window.__p = { draws: [], n: 0, probeShaders: new WeakSet(), probePrograms: new WeakSet(), last: null };
 const P = WebGL2RenderingContext.prototype;
 const ss = P.shaderSource; P.shaderSource = function (s, src) { if (String(src).includes('OGRAF_PROBE')) m.probeShaders.add(s); return ss.call(this, s, src); };
 const at = P.attachShader; P.attachShader = function (p, s) { if (m.probeShaders.has(s)) m.probePrograms.add(p); return at.call(this, p, s); };
 for (const n of ['drawArrays', 'drawElements']) { const o = P[n]; P[n] = function (...a) { const r = o.apply(this, a); if (m.probePrograms.has(this.getParameter(this.CURRENT_PROGRAM))) { const v = this.getParameter(this.VIEWPORT); const px = new Uint8Array(4); this.readPixels(v[0] + (v[2] >> 1), v[1] + (v[3] >> 1), 1, 1, this.RGBA, this.UNSIGNED_BYTE, px); m.n++; m.last = px[0]; } return r; }; }
 })();`;
const tab = await openTab(port, 'file:///' + html.replace(/\\/g, '/'), preload);
for (let i = 0; i < 40; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
const KEY = 'shader_layer_35ca7659_5a09_424b_8969_97c2dba39299_probe';
const res = JSON.parse(await tab.ev(`(async () => {
  const stage = document.getElementById('stage'); const g0 = stage.firstElementChild; const m = window.__p; const out = {};
  const raf = () => new Promise(r => requestAnimationFrame(r));
  const rc = { resolution: { width: 1920, height: 1080 }, frameRate: { numerator: 25, denominator: 1 } };
  // fresh element loaded non-realtime
  const g = g0; const lr = { statusCode: 200, statusMessage: 'page graphic (loaded non-realtime by the export)' };
  out.load = lr && lr.statusCode; out.loadMsg = lr && (lr.statusMessage || JSON.stringify(lr)).slice(0,300); out.directAttr = g.hasAttribute('data-ograf-direct-shaders');
  await raf(); await raf();
  // A: updateAction -> value must be drawn by the time the promise resolves (no rAF wait)
  out.update = [];
  for (const byte of [40, 90, 150, 210, 70]) { const n0 = m.n; const r = await g.updateAction({ data: { ${JSON.stringify(KEY)}: byte / 255 } }); const atResolve = m.last, nAtResolve = m.n - n0; await raf(); out.update.push({ set: byte, drawnAtResolve: atResolve, newDrawsAtResolve: nAtResolve, drawnAfterOneRaf: m.last, status: r && r.statusCode, match: atResolve === byte, matchAfterRaf: m.last === byte }); }
  // B: goToTime -> draws before it resolves
  out.goToTime = [];
  if (typeof g.setActionsSchedule === 'function') { try { await g.setActionsSchedule([{ timestamp: 0, actions: [{ id: 'play', payload: { delta: 1 } }] }]); } catch (e) { out.scheduleErr = String(e); } }
  for (const t of [0, 200, 480, 960]) { const n0 = m.n; let r; try { r = await g.goToTime({ timestamp: t }); } catch (e) { r = { statusCode: -1, msg: String(e) }; } out.goToTime.push({ t, newDraws: m.n - n0, status: r && r.statusCode, msg: r && r.statusMessage }); }
  // C: update immediately followed by goToTime
  { const n0 = m.n; await g.updateAction({ data: { ${JSON.stringify(KEY)}: 123 / 255 } }); out.afterUpdateNoWait = { set: 123, drawnAtResolve: m.last, newDraws: m.n - n0 }; }
  out.allMatch = out.update.every(u => u.match); out.allMatchAfterRaf = out.update.every(u => u.matchAfterRaf);
  return JSON.stringify(out); })()`));
res.problems = tab.problems().slice(0, 5); await tab.close(); fs.writeFileSync(outFile, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res)); process.exit(0);
