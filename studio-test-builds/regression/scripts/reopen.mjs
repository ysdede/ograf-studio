// Reload the editor tab (same as reopening Studio): the autosaved project is restored. Report errors and whether the UI mounted.
import fs from 'node:fs';
const [edge, out] = process.argv.slice(2);
const list = await (await fetch(`http://127.0.0.1:${edge}/json/list`)).json(); const p = list.find(t => t.type === 'page' && /localhost/.test(t.url));
const ws = new WebSocket(p.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
let id = 0; const send = (method, params = {}) => new Promise(res => { const i = ++id; const h = m => { const d = JSON.parse(m.data); if (d.id === i) { ws.removeEventListener('message', h); res(d); } }; ws.addEventListener('message', h); ws.send(JSON.stringify({ id: i, method, params })); });
const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result.result.value;
console.log('autosave bytes', await ev(`(localStorage.getItem('ograf-editor:autosave-project')||'').length`));
const exc = []; ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.method === 'Runtime.exceptionThrown') exc.push((d.params.exceptionDetails.exception?.description || '').split('\n')[0]); });
await send('Runtime.enable'); await send('Page.reload'); await new Promise(r => setTimeout(r, 20000));
const body = await ev(`document.body.innerText.length`); const layers = await ev(`(document.body.innerText.match(/c\\d\\d-[a-z]+/g)||[]).length`);
const s = await send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out, Buffer.from(s.result.data, 'base64'));
console.log(JSON.stringify({ bodyChars: body, layerNames: layers, exceptions: exc.length, first: exc[0] || null }));
process.exit(0);
