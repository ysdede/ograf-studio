// usage: node snap.mjs <port> <html> <outPng> [settleSeconds]   load an exported page, Take In, wait, screenshot the viewport (1920x1080)
import fs from 'node:fs'; import { openTab, wait } from './bench-lib.mjs';
const [port, html, out, settle = '4'] = process.argv.slice(2);
const tab = await openTab(port, 'file:///' + html.replace(/\\/g, '/'));
await tab.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false });
for (let i = 0; i < 120; i++) { if (await tab.ev(`!!document.getElementById('play') && !document.getElementById('play').disabled`)) break; await wait(500); }
await tab.ev(`document.getElementById('play').click()`); await wait(+settle * 1000);
const r = await tab.send('Page.captureScreenshot', { format: 'png' }); fs.writeFileSync(out, Buffer.from(r.result.data, 'base64'));
const gl = tab.problems(); await tab.close(); console.log('wrote', out, 'problems', gl.length, gl.slice(0, 2).join(' | ')); process.exit(0);
