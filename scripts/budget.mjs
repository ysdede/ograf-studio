// usage: node budget.mjs <port> <html> <copies> <outJson>   N copies of the realtime graphic on one page: direct vs shared contexts, context loss, console problems
import fs from 'node:fs'; import { wait, openTab } from './gpu-lib.mjs';
const [port, html, copies, outFile] = process.argv.slice(2);
const preload = `(() => { const m = window.__b = { canvases: [], lost: 0, restored: 0, draws: 0 };
 const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (t, ...a) { const c = gc.call(this, t, ...a); if (t === 'webgl2' && c) m.canvases.push(this); return c; };
 const P = WebGL2RenderingContext.prototype; for (const n of ['drawArrays', 'drawElements']) { const o = P[n]; P[n] = function (...a) { m.draws++; return o.apply(this, a); }; }
 document.addEventListener('webglcontextlost', () => m.lost++, true); document.addEventListener('webglcontextrestored', () => m.restored++, true);
 })();`;
const tab = await openTab(port, 'file:///' + html.replace(/\\/g, '/'), preload);
for (let i = 0; i < 40; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
const res = JSON.parse(await tab.ev(`(async () => {
  const stage = document.getElementById('stage'); const g0 = stage.firstElementChild; const m = window.__b; const gs = [g0];
  const rc = { resolution: { width: 1920, height: 1080 }, frameRate: { numerator: 25, denominator: 1 } };
  const errs = [];
  for (let i = 1; i < ${+copies}; i++) { const g = document.createElement(g0.localName); stage.appendChild(g); const r = await g.load({ data: {}, renderType: 'realtime', renderCharacteristics: rc }); if (r && r.statusCode >= 400) errs.push(r); gs.push(g); }
  document.getElementById('play').click(); for (const g of gs.slice(1)) { try { const r = await g.playAction({ delta: 1 }); if (r && r.statusCode >= 400) errs.push(r); } catch (e) { errs.push(String(e)); } }
  await new Promise(r => setTimeout(r, 3000));
  const d0 = m.draws; let n = 0; const t0 = performance.now(); await new Promise(res => { function f(now) { n++; if (now - t0 < 3000) requestAnimationFrame(f); else res(); } requestAnimationFrame(f); }); const drawsPerRaf = (m.draws - d0) / n;
  const uniq = [...new Set(m.canvases)]; const connected = uniq.filter(c => c.isConnected); const shared = uniq.filter(c => !c.isConnected);
  const lostNow = uniq.filter(c => { try { return c.getContext('webgl2').isContextLost(); } catch { return null; } }).length;
  return JSON.stringify({ copies: gs.length, webgl2Contexts: uniq.length, directInDom: connected.length, offscreenShared: shared.length, lostEvents: m.lost, restoredEvents: m.restored, contextsLostNow: lostNow, drawsPerRaf: +drawsPerRaf.toFixed(2), loadPlayErrors: errs }); })()`));
res.consoleProblems = tab.problems().slice(0, 8);
await tab.send('Page.captureScreenshot', { format: 'png' }).then(r => fs.writeFileSync(outFile.replace(/\.json$/, '.png'), Buffer.from(r.result.data, 'base64')));
await tab.close(); fs.writeFileSync(outFile, JSON.stringify(res, null, 1)); console.log(JSON.stringify(res)); process.exit(0);
