// usage: node reset-source.mjs <mcpPort> <edgePort> <wsDir> <outJson> -- where does the frameRate override after ograf_reset_project come from? read order: template set (no projects) first, then with projects.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { mcpClient } from './cdp.mjs'; import { wait } from './ui-lib.mjs';
const [mp, ep, WS, outFile] = process.argv.slice(2); const { call } = await mcpClient(mp); const R = { reads: [] };
execFileSync('node', [import.meta.dirname + '/open-set.mjs', ep, `${WS}/fixture-set-child-edits.ogs`.replace(/\//g, '\\')], { encoding: 'utf8' }); await wait(3500);
const ov = (j) => j.templateSet.templates.map(x => [x.name, x.projectId.slice(0, 16), x.settingsOverrides]);
let t = (await call('ograf_get_template_set', {})).j; await call('ograf_update_template_set', { expectedRevision: t.revision, operation: { type: 'set_defaults', patch: { frameRate: 50 }, inheritance: {} } }); await wait(800);
const p = (await call('ograf_get_project', { sessionId: 'editor' })).j;
await call('ograf_reset_project', { sessionId: 'editor', expectedRevision: p.revision, confirm: true, originalPrompt: 'pr-test reset inside an open set' });
for (const [name, args, w] of [['1 get_template_set (no projects), immediately', {}, 0], ['2 get_template_set (no projects), +2 s', {}, 2000], ['3 get_template_set includeProjects', { includeProjects: true }, 0], ['4 get_template_set (no projects) again', {}, 0]]) { await wait(w); const j = (await call('ograf_get_template_set', args)).j; R.reads.push({ read: name, templates: ov(j) }); console.log(name, JSON.stringify(ov(j))); }
fs.writeFileSync(outFile, JSON.stringify(R, null, 1)); process.exit(0);
