// uncapped A/B like the Hub Workstation bench: headed Edge, vsync + frame-rate limit off, 2.5 s settle, 10 s window, rounds alternate order
import { spawn } from 'node:child_process'; import fs from 'node:fs';
import { openTab, wait } from 'file:///D:/ograf-workspace/upstream-studio-test-20261217/scripts/bench-everyday/bench-lib.mjs';
const [design, rounds, ...builds] = process.argv.slice(2); const port = 9432 + Math.floor(Math.random()*40);
const dir = 'D:/ograf-workspace/upstream-studio-test-20261217/out/bench-everyday/tmp'; try { fs.rmSync(`${dir}/edge-profile-${port}`, { recursive: true, force: true }); } catch {}
const args = [`--user-data-dir=${dir}/edge-profile-${port}`, `--remote-debugging-port=${port}`, '--window-size=1920,1080', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--disable-gpu-vsync', '--disable-frame-rate-limit', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', 'about:blank'];
const ch = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args, { detached: true, stdio: 'ignore' }); ch.unref(); await wait(4000);
const res = {};
for (let r = 1; r <= +rounds; r++) {
  const order = r % 2 ? builds : [...builds].reverse();
  for (const b of order) {
    const tab = await openTab(port, `file:///D:/ograf-workspace/studio-test-builds/exports/${b}/${design}.html`);
    await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
    for (let i = 0; i < 120; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
    await tab.ev(`document.getElementById('play').click()`); await wait(2500);
    const m0 = await tab.metrics();
    const fps = await tab.ev(`new Promise(res=>{let n=0;const t0=performance.now();const f=()=>{n++;if(performance.now()-t0<10000)requestAnimationFrame(f);else res(n/((performance.now()-t0)/1000))};requestAnimationFrame(f)})`);
    const m1 = await tab.metrics();
    const busy = ((m1.TaskDuration - m0.TaskDuration) / 10) * 100;
    (res[b] ||= []).push({ fps: +fps.toFixed(1), busy: +busy.toFixed(1) }); console.log(design, b, 'round', r, fps.toFixed(1), 'fps', busy.toFixed(1), '% busy');
    await tab.close(); await wait(1000);
  }
}
const med = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)];
for (const b of builds) console.log('SUMMARY', design, b, 'fps median', med(res[b].map(x => x.fps)), 'range', Math.min(...res[b].map(x => x.fps)), Math.max(...res[b].map(x => x.fps)), 'busy median', med(res[b].map(x => x.busy)));
try { process.kill(ch.pid); } catch {} 
spawn('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); process.exit(0);
