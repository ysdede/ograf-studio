import fs from 'node:fs'; import { openTab, wait } from './bench-lib.mjs';
const [port, html, outPrefix] = process.argv.slice(2);
const tab = await openTab(port, 'file:///' + html.replace(/\\/g, '/'));
await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
for (let i = 0; i < 120; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
await tab.ev(`document.getElementById('play').click()`); await wait(6000);
for (let k = 0; k < 6; k++) { const r = await tab.send('Page.captureScreenshot', { format: 'png', clip: { x: 300, y: 50, width: 1400, height: 260, scale: 0.6 } }); fs.writeFileSync(`${outPrefix}-${k}.png`, Buffer.from(r.result.data, 'base64')); await wait(700); }
await tab.close(); process.exit(0);
