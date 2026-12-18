// usage: node cap.mjs <port> <frame> <outPng> [matte]
import { mcpClient } from '../pr-tests/cdp.mjs'; import fs from 'node:fs';
const [port, frame, out, matte = '#2a3038'] = process.argv.slice(2); const { c } = await mcpClient(port);
const r = await c.callTool({ name: 'ograf_capture', arguments: { sessionId: 'editor', mode: 'frame', target: 'composition', frame: +frame, maxDimension: 1920, matte, enableBase64Response: true } });
const img = (r.content || []).find(x => x.type === 'image'); if (!img) { console.log('no image', JSON.stringify(r.content).slice(0, 600)); process.exit(1); }
fs.writeFileSync(out, Buffer.from(img.data, 'base64')); console.log('wrote', out, img.data.length); process.exit(0);
