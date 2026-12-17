import { attach } from './cdp.mjs';
const port = 9410; const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
const tab = await attach(port, t.id ? 'about:blank' : '');
await tab.send('Page.navigate', { url: 'file:///' + process.argv[2].replace(/\\/g, '/') }); await new Promise(r => setTimeout(r, 4000));
console.log(await tab.ev(`(() => { const st = document.getElementById('stage'); const el = st.firstElementChild; return JSON.stringify({ tag: el?.tagName, kids: st.children.length, proto: Object.getOwnPropertyNames(Object.getPrototypeOf(el)).filter(n => !n.startsWith('#')).slice(0, 60), manifestKeys: Object.keys(el.manifest || {}), lanes: document.getElementById('lanes').innerText.slice(0, 600), status: document.getElementById('status').innerText }); })()`));
await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); process.exit(0);
