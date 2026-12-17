// usage: node gpu-edge.mjs <port> <headless|headed> [url]   real-GPU Edge with its own profile (out/pr-tests/shader-gpu/edge-profile-<port>)
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [port, mode, url = 'about:blank'] = process.argv.slice(2);
const dir = '<work>/out/pr-tests/shader-gpu'; fs.mkdirSync(dir, { recursive: true });
const flags = [`--user-data-dir=${dir}/edge-profile-${port}`, `--remote-debugging-port=${port}`, '--disable-extensions', '--disable-sync', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', ...(process.env.EXTRA ? process.env.EXTRA.split(' ') : [])];
if (mode === 'headless') flags.push('--headless=new', '--window-size=1920,1080'); else flags.push('--window-size=1920,1080', '--window-position=2000,0');
const out = fs.openSync(`${dir}/edge-${port}.log`, 'w');
const ch = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [...flags, url], { detached: true, stdio: ['ignore', out, out], windowsHide: mode === 'headless' }); ch.unref();
fs.writeFileSync(`${dir}/edge-${port}.pid`, String(ch.pid)); console.log('edge', mode, ch.pid);
