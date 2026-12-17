// usage: node reorder-probe.mjs <mcpPort> <ogsPath> <outJson>
import fs from 'node:fs'; import { mcpClient } from './cdp.mjs';
const [port, ogs, outFile] = process.argv.slice(2); const { call } = await mcpClient(port);
const E = { shadow: 'fx-6513a067-c177-4ae7-ac70-1922ea911c38', glow: 'fx-aa753247-b8ea-4561-b501-b13de4011b65', sat: 'fx-c822c5f1-5a53-4d41-a4e6-dfbd43a34a6f', contrast: 'fx-2da43a70-394e-4639-91a4-b2cd23a2ed65' };
const G = { shadow: 'fx-26e7037e-58d8-4925-9d6a-44a9149a64a7', glow: 'fx-714fd7b1-71e7-4e40-ae67-14a5ab1df848', sat: 'fx-d9c7b59b-e14d-4ddd-871f-d980f32fed9f' }; const GID = 'group-0eac0cde-7119-425e-90b5-605657246aba';
const layer = (ids) => ({ type: 'reorder_effects', layerName: 'Card', effectIds: ids });
const group = (ids) => ({ type: 'reorder_effects', groupId: GID, effectIds: ids });
const cases = [
  ['valid-layer', 'layer, every id once (README valid payload)', layer([E.glow, E.shadow, E.contrast, E.sat])],
  ['dup-layer-full', 'layer, one id repeated, one omitted (README invalid payload)', layer([E.glow, E.glow, E.sat, E.contrast])],
  ['valid-group-full', 'group, every id once', group([G.sat, G.shadow, G.glow])],
  ['valid-group-subset', 'group, two of three ids once (partial reorder is supported)', group([G.glow, G.shadow])],
  ['dup-group-full', 'group, repeated id and one omitted (README invalid payload)', group([G.glow, G.glow, G.sat])],
  ['dup-group-A', 'group, [glow, shadow, glow]: repeated id, same length as the stack', group([G.glow, G.shadow, G.glow])],
  ['dup-group-B', 'group, [shadow, shadow]: repeated id, subset', group([G.shadow, G.shadow])],
  ['dup-group-C', 'group, [sat, shadow, shadow]: repeated id at the end', group([G.sat, G.shadow, G.shadow])],
  ['dup-group-D', 'group, [sat, sat, shadow]', group([G.sat, G.sat, G.shadow])],
];
const stacks = (p) => { const L = p.project.compositions[0].layers; const f = (n) => L.find(l => l.name === n).effects.stack.map(e => e.id.replace(/^fx-([0-9a-f]{4}).*/, '$1')); return { Card: f('Card'), 'Group member 1': f('Group member 1'), 'Group member 2': f('Group member 2') }; };
const res = [];
let n = 0;
for (const [id, desc, op] of cases) {
  const sid = `rp-${id}-${Date.now()}`; await call('ograf_open_project', { sessionId: sid, path: ogs });
  const get = async () => (await call('ograf_get_project', { sessionId: sid, include: ['layers', 'elements'] })).j;
  const b = await get(); const comp = b.project.mainCompositionId;
  const r = await call('ograf_apply_operations', { sessionId: sid, expectedRevision: b.revision, mode: 'apply', operations: [{ compositionId: comp, ...op }] });
  const a = await get();
  const row = { id, desc, op, accepted: !r.err, message: r.t.slice(0, 260), revisionBefore: b.revision, revisionAfter: a.revision, stackBefore: stacks(b), stackAfter: stacks(a), stackChanged: JSON.stringify(stacks(b)) !== JSON.stringify(stacks(a)) };
  res.push(row); console.log(id.padEnd(20), row.accepted ? 'ACCEPTED' : 'REJECTED', '|', row.message.replace(/\s+/g, ' ').slice(0, 110), '| rev', row.revisionBefore, '->', row.revisionAfter, '| group stack', JSON.stringify(row.stackBefore['Group member 1'].slice(2)), '->', JSON.stringify(row.stackAfter['Group member 1'].slice(2)));
}
fs.writeFileSync(outFile, JSON.stringify(res, null, 1)); process.exit(0);
