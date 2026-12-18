// usage: node edge.mjs <name> <edgePort> <url> [gpu]   headless Edge, own profile under out/bench-everyday/tmp. gpu -> real GPU flags, else SwiftShader (authoring)
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [name, port, url, gpu] = process.argv.slice(2);
const dir = `<work>/out/bench-everyday/tmp`; fs.mkdirSync(dir, { recursive: true });
const flags = [`--user-data-dir=${dir}/browser-tmp-${port}`, `--remote-debugging-port=${port}`, '--headless=new', '--window-size=1920,1080', '--disable-extensions', '--disable-sync', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(gpu ? ['--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11'] : ['--enable-unsafe-swiftshader'])];
const out = fs.openSync(`${dir}/edge-${port}.log`, 'w');
const ch = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [...flags, url], { detached: true, stdio: ['ignore', out, out], windowsHide: true }); ch.unref();
fs.writeFileSync(`${dir}/edge-${port}.pid`, String(ch.pid)); console.log('edge', name, ch.pid);
