// usage: node site.mjs <capped|uncapped> <outDir> <designs,comma>   runs the site's own Compare in headed Edge
import { spawn } from 'node:child_process'; import fs from 'node:fs'; import http from 'node:http'; import path from 'node:path';
import { openTab, wait } from 'file:///D:/ograf-workspace/upstream-studio-test-20261217/scripts/bench-everyday/bench-lib.mjs';
const [mode, out, designs] = process.argv.slice(2); fs.mkdirSync(out, { recursive: true }); const root = 'D:/ograf-workspace/studio-test-builds/site', port = 9640 + Math.floor(Math.random() * 20), web = 8600 + Math.floor(Math.random() * 50);
const T = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
http.createServer((q, r) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(web);
const args = [`--user-data-dir=D:/ograf-workspace/upstream-studio-test-20261217/out/bench-everyday/tmp/edge-profile-site`, `--remote-debugging-port=${port}`, '--window-size=1400,1300', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-features=CalculateNativeWinOcclusion', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', ...(mode === 'uncapped' ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : []), 'about:blank'];
const ch = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args, { detached: true, stdio: 'ignore' }); ch.unref(); await wait(4000);
const tab = await openTab(port, `http://localhost:${web}/`); await wait(2500); const all = {};
const shot = async (n) => { const r = await tab.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true }); fs.writeFileSync(`${out}/${n}.png`, Buffer.from(r.result.data, 'base64')); };
await shot(`${mode}-start`);
for (const d of designs.split(',')) {
  await tab.ev(`(() => { window.benchResult = null; document.getElementById('design').value = '${d}'; document.getElementById('run').click(); })()`);
  await wait(20000); if (d === designs.split(',')[0]) await shot(`${mode}-running`);
  for (let i = 0; i < 200 && !(await tab.ev(`!!window.benchResult || document.getElementById('stop').disabled`)); i++) await wait(1000);
  await wait(300); all[d] = await tab.ev(`window.benchResult`); console.log(mode, d, (await tab.ev(`document.getElementById('results').innerText.replace(/\\s+/g,' ') + ' | ' + document.getElementById('status').innerText + ' | ' + document.getElementById('facts').innerText`)));
  await shot(`${mode}-${d}`);
}
console.log('problems', tab.problems().slice(0, 4)); fs.writeFileSync(`${out}/${mode}.json`, JSON.stringify(all, null, 1));
spawn('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); await wait(500); process.exit(0);
