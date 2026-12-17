// usage: node reset-in-set.mjs <mcpPort> <edgePort> <wsDir> <outJson>
// f913017 case with a discriminating setup: set default frameRate 50, then ograf_reset_project (blank project is 25 fps) inside the open set.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { mcpClient } from './cdp.mjs'; import { wait } from './ui-lib.mjs';
const [mp, ep, WS, outFile] = process.argv.slice(2); const { call } = await mcpClient(mp); const R = {};
execFileSync('node', [import.meta.dirname + '/open-set.mjs', ep, `${WS}/fixture-set-child-edits.ogs`.replace(/\//g, '\\')], { encoding: 'utf8' }); await wait(3500);
const proj = async () => (await call('ograf_get_project', { sessionId: 'editor', include: ['layers'] })).j;
const tset = async () => (await call('ograf_get_template_set', { includeProjects: true })).j;
const snap = async () => { const p = await proj(); const t = await tset(); return { rev: p.revision, liveProjectId: p.project.id, liveFrameRate: p.project.frameRate ?? p.project.compositions[0].frameRate, liveLayers: p.project.compositions[0].layers.length, setFrameRate: t.templateSet.settings?.frameRate, active: t.templateSet.templates.find(x => x.id === t.activeTemplateId)?.name, templates: t.templateSet.templates.map(x => ({ name: x.name, projectId: x.projectId, settingsOverrides: x.settingsOverrides, brandKitOverrides: x.brandKitOverrides, typographyOverrides: x.typographyOverrides })) }; };
let t = await tset(); const sd = await call('ograf_update_template_set', { expectedRevision: t.revision, operation: { type: 'set_defaults', patch: { frameRate: 50 }, inheritance: {} } }); R.setDefaults = { err: sd.err, msg: sd.t.slice(0, 160) };
await wait(800); R.before = await snap(); console.log('before', JSON.stringify(R.before).slice(0, 600));
const rr = await call('ograf_reset_project', { sessionId: 'editor', expectedRevision: R.before.rev, confirm: true, originalPrompt: 'pr-test reset inside an open set' }); await wait(1500);
R.reset = { err: rr.err, msg: rr.t.slice(0, 120) }; R.after = await snap(); console.log('after', JSON.stringify(R.after).slice(0, 800));
R.overridesRecorded = R.after.templates.some(x => x.settingsOverrides.length || x.brandKitOverrides.length || x.typographyOverrides.length);
const un = await call('ograf_undo', { sessionId: 'editor', expectedRevision: R.after.rev }); await wait(1500); R.undo = { err: un.err }; R.restored = await snap();
R.childRestored = R.restored.liveProjectId === R.before.liveProjectId && R.restored.liveLayers === R.before.liveLayers; R.overridesAfterUndo = R.restored.templates.some(x => x.settingsOverrides.length);
console.log('overridesRecorded', R.overridesRecorded, 'childRestored', R.childRestored, 'overridesAfterUndo', R.overridesAfterUndo, 'activeAfter', R.after.active, 'templatesAfter', R.after.templates.length);
fs.writeFileSync(outFile, JSON.stringify(R, null, 1)); process.exit(0);
