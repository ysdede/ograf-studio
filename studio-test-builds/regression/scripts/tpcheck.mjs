// Real-GPU regression check for gradient text on a path.
// usage: node tpcheck.mjs <outDir> <label=htmlPath>...
// Headed Edge (real GPU, normal vsync). For each build: Take In, screenshots + DOM dump at fixed times, Take Out,
// Take In again, screenshot + DOM dump. Console problems are recorded.
import { spawn } from 'node:child_process'; import fs from 'node:fs';
import { openTab, wait } from 'file:///D:/ograf-workspace/upstream-studio-test-20261217/scripts/bench-everyday/bench-lib.mjs';
const [outDir, ...specs] = process.argv.slice(2); fs.mkdirSync(outDir, { recursive: true });
const port = 9472 + Math.floor(Math.random() * 20);
const dir = 'D:/ograf-workspace/upstream-studio-test-20261217/out/bench-everyday/tmp'; try { fs.rmSync(`${dir}/edge-profile-${port}`, { recursive: true, force: true }); } catch {}
const args = [`--user-data-dir=${dir}/edge-profile-${port}`, `--remote-debugging-port=${port}`, '--window-size=1920,1080', '--ignore-gpu-blocklist', '--enable-gpu-rasterization', '--use-angle=d3d11', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion', '--autoplay-policy=no-user-gesture-required', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', 'about:blank'];
const ch = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', args, { detached: true, stdio: 'ignore' }); ch.unref(); await wait(4000);
const DUMP = `(() => {
  const roots = [document]; const walk = (r) => { for (const el of r.querySelectorAll('*')) if (el.shadowRoot) { roots.push(el.shadowRoot); walk(el.shadowRoot); } }; walk(document);
  const cells = {}; let index = -1;
  for (const r of roots) for (const c of r.querySelectorAll('[data-ograf-modifier-text="true"]')) {
    index += 1;
    const glyphs = [...c.querySelectorAll('[data-ograf-text-path-glyph]')]; if (!glyphs.length) continue;
    const cell = index;
    let rectDelta = 0;
    for (const g of glyphs) {
      const svgText = g.querySelector('svg text'); if (!svgText || g.style.visibility === 'hidden') continue;
      const range = document.createRange(); const nodes = [...g.childNodes].filter(n => n.nodeType === 3);
      if (!nodes.length) continue; range.setStartBefore(nodes[0]); range.setEndAfter(nodes[nodes.length - 1]);
      const h = range.getBoundingClientRect(), v = svgText.getBoundingClientRect();
      rectDelta = Math.max(rectDelta, Math.abs(h.left - v.left), Math.abs(h.top - v.top), Math.abs(h.right - v.right), Math.abs(h.bottom - v.bottom));
    }
    const light = (g) => [...g.childNodes].filter(n => !(n.nodeType === 1 && n.dataset && n.dataset.ografTextPathPaint)).map(n => n.textContent).join('');
    const svgs = c.querySelectorAll('[data-ograf-text-path-paint], svg[aria-hidden]');
    cells[cell] = {
      glyphs: glyphs.length,
      visible: glyphs.filter(g => g.style.visibility !== 'hidden').map(light).join(''),
      svgs: svgs.length,
      staleSvg: glyphs.filter(g => { const t = g.querySelector('svg text'); return t && t.textContent !== light(g); }).length,
      multiSvg: glyphs.filter(g => g.querySelectorAll('svg').length > 1).length,
      willChange: glyphs.filter(g => g.style.willChange === 'transform').length,
      bgClip: glyphs.filter(g => g.style.backgroundClip === 'text' || g.querySelector('[style*="background-clip"]')).length,
      textContent: c.textContent.length,
      rectDelta: +rectDelta.toFixed(2),
    };
  }
  return cells;
})()`;
const TIMES = [3000, 5000, 7000, 9000, 11000, 13000];
const report = {};
for (const spec of specs) {
  const [label, html] = spec.split('=');
  const tab = await openTab(port, `file:///${html}`);
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 120; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
  const gl = await tab.ev(`(()=>{const c=document.createElement('canvas');const g=c.getContext('webgl2');const e=g&&g.getExtension('WEBGL_debug_renderer_info');return e?g.getParameter(e.UNMASKED_RENDERER_WEBGL):'none'})()`);
  if (!/NVIDIA/.test(gl)) throw new Error('not on the NVIDIA GPU: ' + gl);
  await tab.ev(`document.getElementById('hide').click()`); await wait(300);
  const shot = async (name) => { const r = await tab.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(`${outDir}/${label}-${name}.png`, Buffer.from(r.result.data, 'base64')); };
  const rec = { gl, dumps: {} };
  await tab.ev(`document.getElementById('play').click()`); const t0 = Date.now();
  for (const t of TIMES) { await wait(Math.max(0, t - (Date.now() - t0))); await shot(`in1-${t}`); rec.dumps[`in1-${t}`] = await tab.ev(DUMP); }
  await tab.ev(`document.getElementById('out').click()`); await wait(2500);
  rec.dumps.out = await tab.ev(DUMP);
  await tab.ev(`document.getElementById('play').click()`); const t1 = Date.now();
  for (const t of [3000, 7000]) { await wait(Math.max(0, t - (Date.now() - t1))); await shot(`in2-${t}`); rec.dumps[`in2-${t}`] = await tab.ev(DUMP); }
  rec.problems = tab.problems();
  report[label] = rec; console.log(label, gl.slice(0, 40), 'problems', rec.problems.length);
  await tab.close(); await wait(800);
}
fs.writeFileSync(`${outDir}/report.json`, JSON.stringify(report, null, 1));
spawn('taskkill', ['/PID', String(ch.pid), '/T', '/F'], { stdio: 'ignore' }); await wait(500); process.exit(0);
