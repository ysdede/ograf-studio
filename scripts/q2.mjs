import { mcpClient } from './cdp.mjs'; const { call } = await mcpClient(process.argv[2]);
const o = await call('ograf_open_project', { sessionId: 'probe0', path: process.argv[3] }); console.log(o.err, o.t.slice(0, 200));
const p = (await call('ograf_get_project', { sessionId: 'probe0', include: ['layers'] })).j;
const L = p.project.compositions[0].layers; console.log(JSON.stringify(L.map(l => ({ id: l.id, name: l.name, type: l.type, group: l.groupId, fx: Object.keys(l.effects || {}), stack: l.effects?.stack?.map?.(e => e.id) })), null, 0).slice(0, 2500));
console.log(JSON.stringify(p.project.compositions[0].groups ?? p.project.groups ?? null).slice(0, 500));
process.exit(0);
