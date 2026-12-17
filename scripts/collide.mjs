import { mcpClient } from './cdp.mjs'; const { call } = await mcpClient(process.argv[2]);
const ts = (await call('ograf_get_template_set', {})).j; const L = ts.templateSet.templates; console.log('templates', JSON.stringify(L.map(t => [t.name, t.projectId])));
const act = ts.activeTemplateId; const other = L.find(t => t.id !== act);
const p = (await call('ograf_get_project', { sessionId: 'editor' })).j;
const r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: p.revision, mode: 'apply', operations: [{ type: 'set_project_metadata', id: other.projectId }] });
console.log('apply id=other child id', r.err, r.t.slice(0, 250));
const ts2 = (await call('ograf_get_template_set', {})).j; console.log('after', JSON.stringify(ts2.templateSet.templates.map(t => [t.name, t.projectId])), 'active', ts2.activeTemplateId);
process.exit(0);
