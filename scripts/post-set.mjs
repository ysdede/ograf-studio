// usage: node post-set.mjs <mcpPort> <edgePort> <workspaceDir>
import { mcpClient } from './cdp.mjs'; import { execFileSync } from 'node:child_process';
const [mp, ep, W] = process.argv.slice(2); const { call } = await mcpClient(mp);
const live = async () => { const p = (await call('ograf_get_project', { sessionId: 'editor', include: ['layers', 'elements'] })).j; const l = p.project.compositions[0].layers.find(x => x.name === 'Title child'); return { projectId: p.project.id, fontSize: l.element.fontSize }; };
console.log('live before save', JSON.stringify(await live()));
let ts = (await call('ograf_get_template_set', {})).j;
const sv = await call('ograf_save_project', { scope: 'set', path: `${W}/set-after-edit.ogs`, confirm: true, overwrite: true, expectedRevision: ts.revision, archiveMode: 'compact' });
console.log('save set', sv.err, sv.t.slice(0, 200));
const cert = await call('ograf_certify_project', { sessionId: 'editor', profile: 'dual' });
console.log('certify', cert.err, JSON.stringify(cert.j?.certification ?? cert.j ?? cert.t).slice(0, 300));
ts = (await call('ograf_get_template_set', {})).j;
const ex = await call('ograf_export_package', { scope: 'template', path: `${W}/child-after-edit.ograf.zip`, confirm: true, overwrite: true, profile: 'dual' });
console.log('export template', ex.err, ex.t.slice(0, 400));
const val = await call('ograf_validate_project', { sessionId: 'editor', check: 'project' });
console.log('validate', val.err, JSON.stringify(val.j).slice(0, 300));
// reopen the saved set and read the child back
console.log(execFileSync('node', [import.meta.dirname + '/open-set.mjs', ep, `${W}/set-after-edit.ogs`.replace(/\//g, '\\')], { encoding: 'utf8' }).split('\n').pop());
await new Promise(r => setTimeout(r, 4000));
console.log('live after reopening saved set', JSON.stringify(await live()));
process.exit(0);
