import { mcpClient } from './cdp.mjs'; const { call } = await mcpClient(process.argv[2]);
const p = (await call('ograf_get_project', { sessionId: 'probe0', include: ['layers', 'elements'] })).j;
const l = p.project.compositions[0].layers[0]; console.log(Object.keys(l), JSON.stringify(l.element?.effects ?? l.effects ?? l).slice(0, 1200));
process.exit(0);
