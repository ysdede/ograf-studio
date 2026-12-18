// usage: node visual.mjs <port> <outDir>   screenshot every build x design x variant (1920x1080, Take In + 4 s) and diff the builds against baseline in the page
import fs from 'node:fs'; import { openTab, wait } from './bench-lib.mjs';
const [port, outDir] = process.argv.slice(2); const R = '<work>/out/bench-everyday'; fs.mkdirSync(outDir, { recursive: true });
const names = ['d1-lowerthird-ticker', 'd2-particles', 'd3-text-geometry']; const builds = ['base', 'base2', 'shader', 'forkdev']; const res = [];
async function snap(file, html) {
  const tab = await openTab(port, 'file:///' + html.replace(/\\/g, '/'));
  await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
  for (let i = 0; i < 120; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
  await tab.ev(`document.getElementById('play').click()`); await wait(4000);
  const r = await tab.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: 1920, height: 1080, scale: 1 } }); fs.writeFileSync(file, Buffer.from(r.result.data, 'base64')); const p = tab.problems().length; await tab.close(); return p;
}
for (const n of names) for (const v of ['A', 'B']) for (const b of builds) { const bd = b === 'base2' ? 'base' : b; const f = `${outDir}/${n.split('-')[0]}-${v}-${b}.png`; const p = await snap(f, `${R}/exports/${bd}/${n}-${v}.html`); console.log(f, 'problems', p); }
// diff in a blank page
const t = await openTab(port, 'about:blank');
const diffJs = (a, b) => `(async () => { const load = async (x) => { const bl = await (await fetch('data:image/png;base64,' + x)).blob(); const bm = await createImageBitmap(bl); const c = new OffscreenCanvas(bm.width, bm.height); const g = c.getContext('2d'); g.drawImage(bm, 0, 0); return g.getImageData(0, 0, bm.width, bm.height).data; };
  const A = await load(${JSON.stringify(a)}), B = await load(${JSON.stringify(b)}); let sum = 0, n = 0, over = 0; for (let i = 0; i < A.length; i += 4) { const d = Math.abs(A[i] - B[i]) + Math.abs(A[i + 1] - B[i + 1]) + Math.abs(A[i + 2] - B[i + 2]); sum += d / 3; n++; if (d > 60) over++; } return JSON.stringify({ meanAbsDiff: +(sum / n).toFixed(3), pctPixelsOver20: +(100 * over / n).toFixed(3) }); })()`;
for (const n of names) for (const v of ['A', 'B']) { const k = n.split('-')[0]; const rd = (b) => fs.readFileSync(`${outDir}/${k}-${v}-${b}.png`).toString('base64');
  const row = { design: k, variant: v }; for (const [name, a, b] of [['base_vs_base2 (noise floor)', 'base', 'base2'], ['base_vs_shader', 'base', 'shader'], ['base_vs_forkdev', 'base', 'forkdev'], ['shader_vs_forkdev', 'shader', 'forkdev']]) row[name] = JSON.parse(await t.ev(diffJs(rd(a), rd(b)))); res.push(row); console.log(JSON.stringify(row)); }
fs.writeFileSync(`${outDir}/visual-diff.json`, JSON.stringify(res, null, 1)); process.exit(0);
