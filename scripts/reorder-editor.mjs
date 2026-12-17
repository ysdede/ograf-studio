import { mcpClient } from './cdp.mjs'; const { call } = await mcpClient(process.argv[2]);
const G = { shadow: 'fx-26e7037e-58d8-4925-9d6a-44a9149a64a7', glow: 'fx-714fd7b1-71e7-4e40-ae67-14a5ab1df848', sat: 'fx-d9c7b59b-e14d-4ddd-871f-d980f32fed9f' }; const GID = 'group-0eac0cde-7119-425e-90b5-605657246aba';
const stack = async () => { const p = (await call('ograf_get_project', { sessionId: 'editor', include: ['layers', 'elements'] })).j; const l = p.project.compositions[0].layers.find(x => x.name === 'Group member 1'); return { rev: p.revision, comp: p.project.mainCompositionId, s: l.effects.stack.slice(2).map(e => e.id.slice(3, 7)) }; };
for (const [n, ids] of [['dup-group-A', [G.glow, G.shadow, G.glow]], ['valid-group-full', [G.sat, G.shadow, G.glow]]]) {
  const b = await stack(); const r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: b.rev, mode: 'apply', operations: [{ compositionId: b.comp, type: 'reorder_effects', groupId: GID, effectIds: ids }] });
  const a = await stack(); console.log('LIVE EDITOR', n, r.err ? 'REJECTED' : 'ACCEPTED', r.t.slice(0, 100).replace(/\s+/g, ' '), '|', JSON.stringify(b.s), '->', JSON.stringify(a.s), 'rev', b.rev, '->', a.rev);
}
process.exit(0);
