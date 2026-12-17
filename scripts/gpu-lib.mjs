// Shared helpers for the real-GPU measurement (CDP tab, nvidia-smi sampling, GPU process time).
import { spawn } from 'node:child_process'; import fs from 'node:fs';
export const OUT = '<work>/out/pr-tests/shader-gpu';
export const wait = (ms) => new Promise(r => setTimeout(r, ms));
export async function openTab(port, url, preload) {
  const t = await (await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: 'PUT' })).json();
  const ws = new WebSocket(t.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r));
  let id = 0; const pend = new Map(); const msgs = [];
  ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } else msgs.push(d); });
  const send = (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  await send('Page.enable'); await send('Runtime.enable'); await send('Performance.enable'); await send('Log.enable');
  if (preload) await send('Page.addScriptToEvaluateOnNewDocument', { source: preload });
  await send('Page.navigate', { url });
  const ev = async (expression) => { const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }); if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 500)); return r.result?.result?.value; };
  const metrics = async () => Object.fromEntries((await send('Performance.getMetrics')).result.metrics.map(m => [m.name, m.value]));
  const problems = () => msgs.filter(m => (m.method === 'Runtime.exceptionThrown') || (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) || (m.method === 'Log.entryAdded' && ['error', 'warning'].includes(m.params.entry.level))).map(m => JSON.stringify(m.params).slice(0, 300));
  return { send, ev, metrics, problems, close: async () => { ws.close(); await fetch(`http://127.0.0.1:${port}/json/close/${t.id}`); } };
}
export async function browserWs(port) { const v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise(r => ws.addEventListener('open', r)); let id = 0; const pend = new Map(); ws.addEventListener('message', m => { const d = JSON.parse(m.data); if (d.id && pend.has(d.id)) { pend.get(d.id)(d); pend.delete(d.id); } }); return { send: (method, params = {}) => new Promise(res => { const i = ++id; pend.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); }), close: () => ws.close(), product: v.Browser }; }
export async function procCpu(bws) { const r = await bws.send('SystemInfo.getProcessInfo'); const o = {}; for (const p of r.result.processInfo) o[p.type] = (o[p.type] || 0) + p.cpuTime; return o; }
export function smi(file) { const ch = spawn('nvidia-smi', ['--query-gpu=utilization.gpu,memory.used', '--format=csv,noheader,nounits', '-lms', '500'], { stdio: ['ignore', fs.openSync(file, 'w'), 'ignore'], windowsHide: true }); return { stop: () => { ch.kill(); } }; }
export function smiStats(file) { const rows = fs.readFileSync(file, 'utf8').trim().split(/\r?\n/).map(l => l.split(',').map(Number)).filter(r => r.length === 2 && !r.some(isNaN)); const m = (i) => rows.reduce((a, r) => a + r[i], 0) / (rows.length || 1); return { samples: rows.length, utilMean: +m(0).toFixed(1), utilMax: Math.max(...rows.map(r => r[0])), memMiB: +m(1).toFixed(0) }; }
