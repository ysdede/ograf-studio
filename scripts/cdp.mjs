// CDP helpers for a headless Edge on a given port. usage: import { attach, mcpClient } 
import { createRequire } from 'node:module';
export const SDK = 'file:///<work>/studio/node_modules/@modelcontextprotocol/sdk/dist/esm/client/';
export async function mcpClient(port) {
  const { Client } = await import(SDK + 'index.js'); const { StreamableHTTPClientTransport } = await import(SDK + 'streamableHttp.js');
  const c = new Client({ name: 'pr-test', version: '1' }); await c.connect(new StreamableHTTPClientTransport(new URL(`http://127.0.0.1:${port}/mcp`)));
  const call = async (name, args = {}) => { const r = await c.callTool({ name, arguments: args }); const t = (r.content || []).map(x => x.type === 'text' ? x.text : `[${x.type}]`).join('\n'); let j = r.structuredContent; if (!j) { try { j = JSON.parse(t); } catch { } } return { err: !!r.isError, j, t, images: (r.content || []).filter(x => x.type === 'image') }; };
  return { c, call };
}
export async function attach(port, match = '') {
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const t = tabs.find(x => x.type === 'page' && x.url.includes(match)); if (!t) throw new Error('no tab ' + match + ' ' + JSON.stringify(tabs.map(x => x.url)));
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(); const events = [];
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else events.push(d); });
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Runtime.enable'); await send('Page.enable');
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 600)); return r.result?.result?.value; };
  const shot = async (file) => { const r = await send('Page.captureScreenshot', { format: 'png' }); (await import('node:fs')).writeFileSync(file, Buffer.from(r.result.data, 'base64')); };
  return { send, ev, shot, events, close: () => ws.close(), targetId: t.id };
}
