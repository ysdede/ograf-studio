// usage: node gpucheck.mjs <port>  -> renderer string + rAF rate over 3 s on a blank page
const port = process.argv[2];
const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r)); let id = 0; const pend = new Map();
ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Runtime.enable'); await send('Page.navigate', { url: 'data:text/html,<canvas id=c></canvas>' }); await new Promise(r => setTimeout(r, 1000));
const r = await send('Runtime.evaluate', { awaitPromise: true, returnByValue: true, expression: `(async()=>{ const gl=document.getElementById('c').getContext('webgl2'); const e=gl.getExtension('WEBGL_debug_renderer_info'); const info={renderer:gl.getParameter(e.UNMASKED_RENDERER_WEBGL),vendor:gl.getParameter(e.UNMASKED_VENDOR_WEBGL),version:gl.getParameter(gl.VERSION)}; let n=0; const t0=performance.now(); await new Promise(res=>{function f(now){n++; if(now-t0<3000) requestAnimationFrame(f); else res();} requestAnimationFrame(f);}); info.rafFps=+(n/((performance.now()-t0)/1000)).toFixed(1); info.ua=navigator.userAgent; return JSON.stringify(info); })()` });
console.log(r.result?.result?.value ?? JSON.stringify(r));
await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); process.exit(0);
