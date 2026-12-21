// Live paint switches on a path text layer in the real editor (headed Edge, real GPU).
// usage: node liveswitch.mjs <mcpPort> <edgePort> <ogsPath> <outDir>
import fs from 'node:fs';
import { session } from 'file:///D:/ograf-workspace/upstream-studio-test-20261217/scripts/bench-everyday/lib.mjs';
const [mcp, edge, ogs, outDir] = process.argv.slice(2); fs.mkdirSync(outDir, { recursive: true });
const wait = (ms) => new Promise(r => setTimeout(r, ms));
const s = await session(+mcp);
const o = await s.call('ograf_open_project', { sessionId: 'editor', path: ogs }); if (o.err) throw new Error(o.t.slice(0, 300));
await wait(15000);
const list = await (await fetch(`http://127.0.0.1:${edge}/json/list`)).json();
let ws, send, ev;
for (const page of list.filter(t => t.type === 'page' && /localhost/.test(t.url))) {
  ws = new WebSocket(page.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(); ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
  send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  ev = async (expression) => (await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true })).result?.result?.value;
  if (await ev(`document.body.innerText.includes('c01-linear')`)) break;
  ws.close();
}
const gl = await ev(`(()=>{const c=document.createElement('canvas');const g=c.getContext('webgl2');const e=g&&g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'none'})()`);
console.log('renderer', gl);
const STATE = `(() => {
  const roots = [document]; const walk = (r) => { for (const el of r.querySelectorAll('*')) if (el.shadowRoot) { roots.push(el.shadowRoot); walk(el.shadowRoot); } }; walk(document);
  const light = (g) => [...g.childNodes].filter(n => !(n.nodeType === 1 && n.dataset && n.dataset.ografTextPathPaint)).map(n => n.textContent).join('');
  for (const r of roots) for (const c of r.querySelectorAll('[data-ograf-modifier-text="true"]')) {
    const glyphs = [...c.querySelectorAll('[data-ograf-text-path-glyph]')];
    if (!glyphs.length || !glyphs.map(light).join('').startsWith('LIVE')) continue;
    const css = glyphs.filter(g => g.style.backgroundClip === 'text' || g.querySelector('[style*="background-clip"]')).length;
    return { glyphs: glyphs.length, svgs: c.querySelectorAll('[data-ograf-text-path-paint]').length, css, both: glyphs.filter(g => g.querySelector('[data-ograf-text-path-paint]') && g.style.backgroundClip === 'text').length, transparentNoPaint: glyphs.filter(g => light(g).trim() && g.style.color === 'transparent' && !g.querySelector('[data-ograf-text-path-paint]') && g.style.backgroundClip !== 'text' && !g.querySelector('[style*="background-clip"]')).length, stroke: getComputedStyle(c).webkitTextStrokeWidth };
  }
  return null;
})()`;
const RECT = `(() => {
  const roots = [document]; const walk = (r) => { for (const el of r.querySelectorAll('*')) if (el.shadowRoot) { roots.push(el.shadowRoot); walk(el.shadowRoot); } }; walk(document);
  for (const r of roots) for (const c of r.querySelectorAll('[data-ograf-modifier-text="true"]')) {
    const g = [...c.querySelectorAll('[data-ograf-text-path-glyph]')]; if (!g.length || !g.map(x => [...x.childNodes].filter(n => n.nodeType === 3).map(n => n.textContent).join('')).join('').includes('NEWSROOM')) continue;
    const rs = g.map(x => x.getBoundingClientRect()); const x = Math.min(...rs.map(q => q.left)) - 10, y = Math.min(...rs.map(q => q.top)) - 10;
    return { x, y, width: Math.max(...rs.map(q => q.right)) - x + 10, height: Math.max(...rs.map(q => q.bottom)) - y + 10 };
  }
  return null;
})()`;
const LIN = { type: 'linear', angle: 0, stops: [{ offset: 0, color: '#FF3B30', opacity: 1 }, { offset: 0.5, color: '#FFFFFF', opacity: 1 }, { offset: 1, color: '#2F7BFF', opacity: 1 }] };
const RAD = { type: 'radial', angle: 0, stops: [{ offset: 0, color: '#FFFFFF', opacity: 1 }, { offset: 1, color: '#FF3B30', opacity: 1 }] };
const TA = (type) => ({ type, split: 'grapheme', durationFrames: 24, cursor: 'none', cursorBlinkFrames: 12, replayOnUpdate: false, customActionId: null, countFrom: null, countRoll: 'none' });
const steps = [
  ['start', null],
  ['stroke 4', { strokeColor: '#000000', strokeWidth: 4 }],
  ['stroke 0', { strokeWidth: 0 }],
  ['solid fill', { fill: '#FF3B30' }],
  ['linear again', { fill: LIN }],
  ['radial', { fill: RAD }],
  ['linear again 2', { fill: LIN }],
  ['rise', { textAnimation: TA('rise') }],
  ['animation none', { textAnimation: TA('none') }],
];
const out = [];
for (const [label, patch] of steps) {
  if (patch) await s.ops([{ type: 'update_element', layerName: 'c01-linear', patch }], label);
  await wait(2500);
  const st = await ev(STATE);
  const shot = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${outDir}/${label.replace(/\s+/g, '-')}.png`, Buffer.from(shot.result.data, 'base64'));
  const rect = await ev(RECT);
  if (rect) { const z = await send('Page.captureScreenshot', { format: 'png', clip: { ...rect, scale: 3 } }); fs.writeFileSync(`${outDir}/${label.replace(/\s+/g, '-')}-zoom.png`, Buffer.from(z.result.data, 'base64')); }
  const cp = await s.call('ograf_capture', { sessionId: 'editor', mode: 'frame', frame: 20, enableBase64Response: true, maxDimension: 1920, matte: 'checker' });
  const img = cp.images?.[0]; if (img) fs.writeFileSync(`${outDir}/${label.replace(/\s+/g, '-')}-capture.png`, Buffer.from(img.data, 'base64')); else console.log('capture', cp.err, cp.t.slice(0, 200));
  out.push({ label, ...st }); console.log(label, JSON.stringify(st));
}
const cap = await s.call('ograf_get_capabilities', { sections: ['editor'] }); console.log('editor', cap.j?.editor?.connected, cap.j?.editor?.responsive);
fs.writeFileSync(`${outDir}/liveswitch.json`, JSON.stringify({ renderer: gl, steps: out }, null, 1));
ws.close(); process.exit(0);
