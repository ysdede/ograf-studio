import { mcpClient } from './cdp.mjs';
const { call } = await mcpClient(process.argv[2]);
const r = await call(process.argv[3], JSON.parse(process.argv[4] || '{}')); console.log(r.t.slice(0, +process.argv[5] || 1500)); process.exit(0);
