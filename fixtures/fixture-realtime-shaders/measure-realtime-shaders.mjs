// Measures WebGL draw calls per animation frame on the exported realtime HTML preview, using CDP on the headless Edge.
// usage: node measure-realtime-shaders.mjs [html-path] [seconds]
import { openTab } from './cdp.mjs';
const html = process.argv[2] || '<work>/out/fixtures/fixture-realtime-shaders/fixture-realtime-shaders.html';
const secs = +(process.argv[3] || 6);
const preload = `(() => { window.__d = { arrays: 0, elements: 0, perFrame: [], raf: 0, ctx: 0 };
 const P = WebGL2RenderingContext.prototype;
 for (const [n,k] of [['drawArrays','arrays'],['drawElements','elements']]) { const o = P[n]; P[n] = function(...a){ window.__d[k]++; return o.apply(this,a); }; }
 const gc = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function(t,...a){ if (t==='webgl2') window.__d.ctx++; return gc.call(this,t,...a); };
 })();`;
const tab = await openTab('file:///' + html.replace(/\\/g, '/'), preload);
await new Promise(r => setTimeout(r, 2500));
await tab.ev(`[...document.querySelectorAll('button')].find(b=>/Take In/.test(b.textContent)).click()`);
await new Promise(r => setTimeout(r, 2500)); // let the In transition finish
const out = await tab.ev(`new Promise(res => { const d = window.__d; const s0 = d.arrays + d.elements; let frames = 0; const t0 = performance.now(); let last = s0; const per = [];
  function f(){ frames++; const c = d.arrays + d.elements; per.push(c - last); last = c; if (performance.now() - t0 < ${secs * 1000}) requestAnimationFrame(f); else res(JSON.stringify({ seconds: (performance.now()-t0)/1000, rafFrames: frames, drawCalls: c - s0, drawsPerRaf: (c - s0)/frames, hist: per.reduce((m,x)=>(m[x]=(m[x]||0)+1,m),{}), webgl2Contexts: d.ctx })); }
  requestAnimationFrame(f); })`);
console.log(out);
const txt = await tab.ev(`document.body.innerText.slice(0,200)`);
console.log('text sample', txt);
await tab.close();
process.exit(0);
