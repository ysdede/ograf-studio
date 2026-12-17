// usage: node finish-check.mjs <mcpPort> <ogsPath> <profile> <outPrefix>
import { mcpClient } from './cdp.mjs'; import fs from 'node:fs';
const [port, ogs, profile, prefix] = process.argv.slice(2); const { call } = await mcpClient(port);
const o = await call('ograf_open_project', { sessionId: 'editor', path: ogs }); console.log('open', o.err, o.t.slice(0, 100).replace(/\s+/g, ' '));
const val = await call('ograf_validate_project', { sessionId: 'editor', check: 'project' }); console.log('validate', val.err, JSON.stringify(val.j?.validation));
const cert = await call('ograf_certify_project', { sessionId: 'editor', profile }); const cj = cert.j?.certification ?? cert.j; console.log('certify', cert.err, 'valid=' + cj?.valid, JSON.stringify((cj?.checks || []).map(c => [c.id, c.valid])));
const ex = await call('ograf_export_package', { scope: 'template', sessionId: 'editor', path: `${prefix}.ograf.zip`, confirm: true, overwrite: true, profile }); console.log('export zip', ex.err, ex.t.slice(0, 200).replace(/\s+/g, ' '));
const exh = await call('ograf_export_package', { scope: 'template', sessionId: 'editor', path: `${prefix}.html`, confirm: true, overwrite: true, profile }); console.log('export html', exh.err, exh.t.slice(0, 200).replace(/\s+/g, ' '));
fs.writeFileSync(`${prefix}-check.json`, JSON.stringify({ open: o.t.slice(0, 300), validate: val.j, certify: cert.j, exportZip: ex.t, exportHtml: exh.t }, null, 1));
process.exit(0);
