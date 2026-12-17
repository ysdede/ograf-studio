// usage: node nonrt-export.mjs <mcpPort> <workspaceDir> <outPrefix> -- params variant minus Functions, exported with the non-realtime profile
import { mcpClient } from './cdp.mjs'; import fs from 'node:fs';
const [port, ws, prefix] = process.argv.slice(2); const { call } = await mcpClient(port);
const o = await call('ograf_open_project', { sessionId: 'editor', path: `${ws}/fx-params.ogs` }); console.log('open', o.err);
let p = (await call('ograf_get_project', { sessionId: 'editor', include: ['layers'] })).j; const comp = p.project.mainCompositionId;
const r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: p.revision, mode: 'apply', operations: [{ compositionId: comp, type: 'set_logic_functions', functions: [] }] }); console.log('drop functions', r.err, r.t.slice(0, 160).replace(/\s+/g, ' '));
const val = await call('ograf_validate_project', { sessionId: 'editor', check: 'project' }); console.log('validate', JSON.stringify(val.j?.validation));
const cert = await call('ograf_certify_project', { sessionId: 'editor', profile: 'non-realtime' }); const cj = cert.j?.certification ?? cert.j; console.log('certify', 'valid=' + cj?.valid, JSON.stringify((cj?.checks || []).map(c => [c.id, c.valid])), cj?.errors && JSON.stringify(cj.errors).slice(0, 300));
const ex = await call('ograf_export_package', { scope: 'template', sessionId: 'editor', path: `${prefix}.html`, confirm: true, overwrite: true, profile: 'non-realtime' }); console.log('export html', ex.err, ex.t.slice(0, 200).replace(/\s+/g, ' '));
process.exit(0);
