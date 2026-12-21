// Realtime shader check on the real GPU, headed Edge. usage: node shcheck.mjs <outDir> <designs,comma> <build> <build>
// Per build and design: screenshots at 3 s and 6 s and after Take Out / Take In, live shader contexts, direct mode, lost contexts, console problems.
// Then loses every WebGL context with WEBGL_lose_context, restores it, and takes a last screenshot.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
import { openTab, wait } from 'file:///D:/ograf-workspace/upstream-studio-test-20261217/scripts/bench-everyday/bench-lib.mjs';
const [outDir, designs, ...builds] = process.argv.slice(2); fs.mkdirSync(outDir, { recursive: true }); const port = 9512 + Math.floor(Math.random() * 20);
const dir = 'D:/ograf-workspace/upstream-studio-test-20261217/out/bench-everyday/tmp';
const args = [`--user-data-dir=${dir}/edge-profile-${port}`, `--remote-debugging-port=${port}`, '--window-size=1920,1080', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', 'about:blank'];
const ch = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args, { detached: true, stdio: 'ignore' }); ch.unref(); await wait(4000);
const preload = `(() => { const m = window.__m = { ctx: [], lost: 0, restored: 0, copies: 0 }; const gc = HTMLCanvasElement.prototype.getContext;
 HTMLCanvasElement.prototype.getContext = function (t, ...a) { const g = gc.call(this, t, ...a); if (t === 'webgl2' && g && !m.ctx.includes(g)) { m.ctx.push(g); this.addEventListener('webglcontextlost', () => m.lost++); this.addEventListener('webglcontextrestored', () => m.restored++); } return g; };
 const di = CanvasRenderingContext2D.prototype.drawImage; CanvasRenderingContext2D.prototype.drawImage = function (s, ...a) { if (s instanceof HTMLCanvasElement) m.copies++; return di.call(this, s, ...a); }; })();`;
const STATE = `(() => { const m = window.__m; const deep = (r) => { for (const e of r.querySelectorAll('*')) { if (e.hasAttribute('data-ograf-direct-shaders')) return true; if (e.shadowRoot && deep(e.shadowRoot)) return true; } return false; }; return { created: m.ctx.length, live: m.ctx.filter(g => !g.isContextLost()).length, lost: m.lost, restored: m.restored, copies: m.copies, direct: deep(document) }; })()`;
const report = {};
for (const d of designs.split(',')) for (const b of builds) {
  const tab = await openTab(port, `file:///D:/ograf-workspace/studio-test-builds/exports/${b}/${d}.html`, preload);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 120; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
  const gl = await tab.ev(`(()=>{const g=document.createElement('canvas').getContext('webgl');const e=g.getExtension('WEBGL_debug_renderer_info');const r=g.getParameter(e.UNMASKED_RENDERER_WEBGL);g.getExtension('WEBGL_lose_context').loseContext();return r})()`);
  if (!/NVIDIA/.test(gl)) throw new Error(gl);
  await tab.ev(`document.getElementById('hide')?.click()`); const shot = async (n) => { const r = await tab.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${outDir}/${d}-${b}-${n}.png`, Buffer.from(r.result.data, 'base64')); };
  const rec = { gl }; const play = () => tab.ev(`document.getElementById('play').click()`);
  await play(); await wait(3000); await shot('t3'); await wait(3000); await shot('t6'); rec.playing = await tab.ev(STATE);
  await tab.ev(`document.getElementById('out').click()`); await wait(2500); await play(); await wait(3000); await shot('again'); rec.again = await tab.ev(STATE); rec.problems = tab.problems();
  await tab.ev(`(async () => { const l = window.__m.ctx.filter(g => !g.isContextLost()).map(g => g.getExtension('WEBGL_lose_context')); l.forEach(x => x && x.loseContext()); await new Promise(r => setTimeout(r, 1000)); l.forEach(x => { try { x && x.restoreContext(); } catch {} }); })()`);
  await wait(3000); await shot('restored'); rec.restored = await tab.ev(STATE); rec.problemsAfterLoss = tab.problems().slice(rec.problems.length, rec.problems.length + 4);
  (report[d] ||= {})[b] = rec; console.log(d, b, JSON.stringify(rec.playing), 'again', rec.again.live, 'lost', rec.again.lost, 'problems', rec.problems.length, '| after loss', JSON.stringify(rec.restored));
  await tab.close(); await wait(800);
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1)); spawn('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); await wait(500); process.exit(0);
