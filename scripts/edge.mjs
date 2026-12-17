// usage: node edge.mjs <name> <edgePort> <url>
import { spawn } from 'node:child_process'; import fs from 'node:fs';
const [name, port, url] = process.argv.slice(2);
const dir = `<work>/out/pr-tests/${name}`;
const out = fs.openSync(`${dir}/edge.log`, 'w');
const ch = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', ['--headless=new', `--user-data-dir=${dir}/edge-profile`, `--remote-debugging-port=${port}`, '--window-size=1920,1080', '--disable-extensions', '--disable-sync', '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--enable-unsafe-swiftshader', url], { detached: true, stdio: ['ignore', out, out], windowsHide: true });
ch.unref();
const p = JSON.parse(fs.readFileSync(`${dir}/pids.json`, 'utf8')); p.pids.edge = ch.pid; fs.writeFileSync(`${dir}/pids.json`, JSON.stringify(p));
console.log('edge', ch.pid);
