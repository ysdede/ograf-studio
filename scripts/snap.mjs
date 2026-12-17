import fs from 'node:fs'; const [html, out] = process.argv.slice(2); const port = 9410;
const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r)); let id = 0; const pend = new Map();
ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } });
const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
await send('Page.enable'); await send('Runtime.enable'); await send('Page.navigate', { url: 'file:///' + html.replace(/\\/g, '/') });
const wait = (ms) => new Promise(r => setTimeout(r, ms)); const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
for (let i = 0; i < 40; i++) { if (await ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
await ev(`document.getElementById('play').click()`); await wait(3500);
fs.writeFileSync(out, Buffer.from((await send('Page.captureScreenshot', { format: 'png' })).result.data, 'base64'));
ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); process.exit(0);
