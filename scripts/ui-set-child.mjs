// usage: node ui-set-child.mjs <mcpPort> <edgePort> <wsDir> <label> <outJson>
// UI-path checks for PR #9 (set child): CDP mouse/keyboard in the editor, MCP only to read state and for the agent id change / reset.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { mcpClient } from './cdp.mjs'; import { ui, wait } from './ui-lib.mjs';
const [mp, ep, WS, label, outFile] = process.argv.slice(2); const { call } = await mcpClient(mp); const R = { label, steps: [] }; const step = (n, v) => { R.steps.push({ step: n, ...v }); console.log(n, JSON.stringify(v)); };
const openSet = async () => { execFileSync('node', [import.meta.dirname + '/open-set.mjs', ep, `${WS}/fixture-set-child-edits.ogs`.replace(/\//g, '\\')], { encoding: 'utf8' }); await wait(3500); };
const proj = async () => (await call('ograf_get_project', { sessionId: 'editor', include: ['layers', 'elements'] })).j;
const state = async () => { const p = await proj(); const l = p.project.compositions[0].layers.find(x => x.name === 'Title child'); const ts = (await call('ograf_get_template_set', {})).j; const st = (await call('ograf_get_template_set', { includeProjects: true })).j; const tpl = st.templateSet.templates; const active = ts.activeTemplateId; const lt = tpl.find(t => t.name === 'Lower third');
  return { rev: p.revision, liveProjectId: p.project.id, liveFontSize: l?.element.fontSize ?? null, liveLayers: p.project.compositions[0].layers.length, active: tpl.find(t => t.id === active)?.name, templates: tpl.map(t => ({ name: t.name, projectId: t.projectId, settingsOverrides: t.settingsOverrides, brandKitOverrides: t.brandKitOverrides, typographyOverrides: t.typographyOverrides })), storedLowerThirdFontSize: lt.project?.compositions?.[0]?.layers?.find(x => x.name === 'Title child')?.element?.fontSize ?? null, storedLowerThirdProjectId: lt.projectId }; };
const U = await ui(ep);
const hwl = await U.tab.ev(`(()=>{const c=document.createElement('canvas').getContext('webgl2');const e=c.getExtension('WEBGL_debug_renderer_info');return c.getParameter(e.UNMASKED_RENDERER_WEBGL)})()`); R.editorTabRenderer = hwl; console.log('renderer', hwl);
const tabLayers = async () => { await U.tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 38, y: 45, button: 'left', clickCount: 1 }); await U.tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 38, y: 45, button: 'left', clickCount: 1 }); await wait(600); };
const tabTemplates = async () => { await U.tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 106, y: 45, button: 'left', clickCount: 1 }); await U.tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 106, y: 45, button: 'left', clickCount: 1 }); await wait(600); };
const selectTitle = async () => { await tabLayers(); await U.click(`[...document.querySelectorAll('.layer-list-name')].find(x=>x.textContent.trim()==='Title child')`); await wait(500); };
const uiFont = async () => U.tab.ev(`(()=>{const i=[...document.querySelectorAll('input')].find(i=>(i.getAttribute('aria-description')||'').startsWith('Authored font size'));return i?+i.value:null})()`);
const setFontUI = async (v) => { await selectTitle(); await U.typeInto(`[...document.querySelectorAll('input')].find(i=>(i.getAttribute('aria-description')||'').startsWith('Authored font size'))`, String(v)); };
const openTemplateUI = async (n, name) => { await tabTemplates(); await U.click(`[...document.querySelectorAll('button')].find(b=>(b.getAttribute('aria-label')||b.title||'').startsWith('Open template ${n}: ${name}'))`, { wait: 1500 }); };
const trial = async (name, withIdChange, size) => {
  await openSet(); const s0 = await state(); step(`${name}.0 opened`, s0);
  if (withIdChange) { const p = await proj(); const r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: p.revision, mode: 'apply', operations: [{ type: 'set_project_metadata', id: 'lower-third-' + Date.now().toString(36) }] }); step(`${name}.1 agent id change (MCP; the editor UI has no project id field)`, { err: r.err, state: await state() }); }
  await setFontUI(size); const s2 = await state(); step(`${name}.2 fontSize ${size} typed in the Properties panel (UI)`, { uiFontSize: await uiFont(), ...s2 });
  await openTemplateUI(2, 'Studio bug'); step(`${name}.3 clicked template 2 in Templates panel`, { active: (await state()).active });
  await openTemplateUI(1, 'Lower third'); await selectTitle(); const s4 = await state(); const uf = await uiFont();
  step(`${name}.4 back on Lower third (UI)`, { uiFontSize: uf, ...s4 }); const pass = uf === size && s4.liveFontSize === size; step(`${name} RESULT`, { pass, detail: pass ? 'edit survived' : `edit lost (UI ${uf}, live ${s4.liveFontSize}, wanted ${size})` });
};
// Template Settings dialog: does it expose a project id?
await openSet(); await U.tab.ev(`[...document.querySelectorAll('button')].find(x=>x.textContent.trim().startsWith('Template Settings'))?.click()`); await wait(1500);
R.settingsDialog = await U.tab.ev(`(()=>{const d=document.querySelector('[role=dialog]');if(!d)return null;const labels=[...d.querySelectorAll('label,span,h3,h4,button')].map(x=>x.textContent.trim()).filter(t=>t&&t.length<40);return {inputs:[...d.querySelectorAll('input,select,textarea')].map(i=>[i.type,i.getAttribute('aria-label'),i.value.slice(0,30)]),hasIdLikeLabel:labels.some(t=>/\\b(project|template|package|graphic)?\\s*id\\b/i.test(t)),searchedIdMatches:null}})()`);
await U.click(`document.querySelector('[role=dialog] input[type=search]')`); await U.tab.send('Input.insertText', { text: 'id' }); await wait(700);
R.settingsDialog.textAfterSearchId = await U.tab.ev(`document.querySelector('[role=dialog]').innerText.slice(0,500)`); step('settings dialog', R.settingsDialog);
await U.tab.ev(`[...document.querySelectorAll('[role=dialog] button')].find(x=>x.textContent.trim()==='Close')?.click()`); await wait(500);
await trial('UI-A id-change+UI-edit', true, 72);
await trial('UI-B control (no id change)', false, 80);
// f913017: ograf_reset_project inside the open set
await openSet(); const before = await state(); step('RESET.0 opened', before);
const p = await proj(); const tsr = (await call('ograf_get_template_set', {})).j.revision;
const rr = await call('ograf_reset_project', { sessionId: 'editor', expectedRevision: p.revision, confirm: true, originalPrompt: 'pr-test reset inside an open set' });
await wait(1500); const after = await state(); const setNow = (await call('ograf_get_template_set', {})).j;
step('RESET.1 ograf_reset_project', { err: rr.err, msg: rr.t.slice(0, 200), after });
const overridesRecorded = after.templates.some(t => t.settingsOverrides.length || t.brandKitOverrides.length || t.typographyOverrides.length);
step('RESET.2 verdict', { setStillOpen: !!setNow.templateSet && after.templates.length === 2, otherTemplateKept: after.templates.some(t => t.name === 'Studio bug'), overridesRecorded, activeTemplate: after.active, liveProjectIdChanged: after.liveProjectId !== before.liveProjectId });
const p2 = await proj(); const un = await call('ograf_undo', { sessionId: 'editor', expectedRevision: p2.revision }); await wait(1500); const restored = await state();
step('RESET.3 ograf_undo', { err: un.err, msg: un.t.slice(0, 200), restored, childRestored: restored.liveProjectId === before.liveProjectId && restored.liveFontSize === before.liveFontSize && restored.liveLayers === before.liveLayers });
fs.writeFileSync(outFile, JSON.stringify(R, null, 1)); process.exit(0);
