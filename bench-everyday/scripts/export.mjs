// usage: node export.mjs <mcpPort> <build> <ogsPath>...   open, validate, certify (realtime), export realtime .ograf.zip and .html with the build's own editor+MCP.
// Output goes to <stack workspace>/exports-<build>/<name>.{ograf.zip,html} and <name>-check.json
import fs from 'node:fs'; import path from 'node:path'; import { session, ROOT } from './lib.mjs';
const [port, build, ...files] = process.argv.slice(2);
const s = await session(+port); const ws = `${ROOT}/out/bench-everyday/stacks/${build}/workspace`; const outDir = `${ws}/exports-${build}`; fs.mkdirSync(outDir, { recursive: true });
const retry = async (fn) => { let r; for (let i = 0; i < 12; i++) { r = await fn(); if (!r.err || !/waiting for the editor|not connected|disconnected|open and connected/.test(r.t)) return r; await new Promise(x => setTimeout(x, 8000)); } return r; };
for (const f of files) {
  const name = path.basename(f).replace(/\.ogs$/, ''); const dst = `${ws}/${name}.ogs`; if (path.resolve(f) !== path.resolve(dst)) fs.copyFileSync(f, dst);
  const o = await retry(() => s.call('ograf_open_project', { sessionId: 'editor', path: dst })); console.log(name, 'open', o.err, o.t.slice(0, 80).replace(/\s+/g, ' '));
  await new Promise(x => setTimeout(x, 6000));
  const val = await retry(() => s.call('ograf_validate_project', { sessionId: 'editor', check: 'project' }));
  const cert = await retry(() => s.call('ograf_certify_project', { sessionId: 'editor', profile: 'realtime' })); const cj = cert.j?.certification ?? cert.j;
  console.log(name, 'validate', val.j?.validation?.valid, 'certify valid=' + cj?.valid, JSON.stringify((cj?.checks || []).map(c => [c.id, c.valid])).slice(0, 200));
  const zip = await retry(() => s.call('ograf_export_package', { scope: 'template', sessionId: 'editor', path: `${outDir}/${name}.ograf.zip`, confirm: true, overwrite: true, profile: 'realtime' }));
  const html = await retry(() => s.call('ograf_export_package', { scope: 'template', sessionId: 'editor', path: `${outDir}/${name}.html`, confirm: true, overwrite: true, profile: 'realtime' }));
  console.log(name, 'zip', zip.err, zip.t.slice(0, 120).replace(/\s+/g, ' '), '| html', html.err, html.t.slice(0, 120).replace(/\s+/g, ' '));
  const h = fs.existsSync(`${outDir}/${name}.html`) ? fs.readFileSync(`${outDir}/${name}.html`, 'utf8') : '';
  fs.writeFileSync(`${outDir}/${name}-check.json`, JSON.stringify({ build, name, validate: val.j?.validation, certification: cj, exportZip: zip.t.slice(0, 600), exportHtml: html.t.slice(0, 600), directShaders: h.includes('data-ograf-direct-shaders'), htmlBytes: h.length }, null, 1));
}
process.exit(0);
