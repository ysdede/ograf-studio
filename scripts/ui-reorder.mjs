// usage: node ui-reorder.mjs <mcpPort> <edgePort> <wsDir> <label> <outJson>
// PR #10 UI path: the effects panel reorders with Move up / Move down buttons (no drag handle exists); CDP real clicks, MCP only to read the stack.
import fs from 'node:fs'; import { execFileSync } from 'node:child_process'; import { mcpClient } from './cdp.mjs'; import { ui, wait } from './ui-lib.mjs';
const [mp, ep, WS, label, outFile] = process.argv.slice(2); const { call } = await mcpClient(mp); const R = { label, steps: [] }; const log = (n, v) => { R.steps.push({ step: n, ...v }); console.log(n, JSON.stringify(v)); };
execFileSync('node', [import.meta.dirname + '/open-set.mjs', ep, `${WS}/fixture-multi-effects.ogs`.replace(/\//g, '\\')], { encoding: 'utf8' }); await wait(3500);
const U = await ui(ep); R.editorTabRenderer = await U.tab.ev(`(()=>{const c=document.createElement('canvas').getContext('webgl2');const e=c.getExtension('WEBGL_debug_renderer_info');return c.getParameter(e.UNMASKED_RENDERER_WEBGL)})()`);
await U.tab.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: 38, y: 45, button: 'left', clickCount: 1 }); await U.tab.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 38, y: 45, button: 'left', clickCount: 1 }); await wait(600);
const stacks = async () => { const p = (await call('ograf_get_project', { sessionId: 'editor', include: ['layers', 'elements'] })).j; const L = p.project.compositions[0].layers; const nm = (n) => L.find(l => l.name === n).effects.stack.map(e => e.name); return { rev: p.revision, Card: nm('Card'), GroupMember1: nm('Group member 1'), GroupMember2: nm('Group member 2') }; };
const uiOrder = () => U.tab.ev(`[...document.querySelectorAll('summary[aria-label^="Effect "]')].map(s=>s.getAttribute('aria-label').replace(/^Effect /,''))`);
const pick = (n, mod) => U.click(`[...document.querySelectorAll('.layer-list-name')].find(x=>x.textContent.trim()==='${n}')`, mod ? { modifiers: mod } : {});
const move = async (name, dir) => { const d = await U.tab.ev(`!!document.querySelector('button[aria-label="Move ${name} ${dir}"]')?.disabled`); await U.click(`document.querySelector('button[aria-label="Move ${name} ${dir}"]')`, { wait: 700 }); return d; };
const eq = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const s0 = await stacks(); log('start', s0);
// layer
await pick('Card'); let o = await uiOrder(); log('layer select Card', { ui: o });
await move('Red edge glow', 'up'); let s = await stacks(); o = await uiOrder(); log('layer: glow up', { ui: o, model: s.Card, pass: eq(o, s.Card.slice(2)) && eq(s.Card.slice(2), ['Red edge glow', 'Box shadow', 'Saturation boost', 'Contrast lift']) });
await move('Contrast lift', 'up'); s = await stacks(); o = await uiOrder(); log('layer: contrast up', { ui: o, model: s.Card, pass: eq(o, s.Card.slice(2)) && eq(s.Card.slice(2), ['Red edge glow', 'Box shadow', 'Contrast lift', 'Saturation boost']) });
await move('Red edge glow', 'down'); s = await stacks(); o = await uiOrder(); log('layer: glow down (two-effect swap)', { ui: o, model: s.Card, pass: eq(o, s.Card.slice(2)) && eq(s.Card.slice(2), ['Box shadow', 'Red edge glow', 'Contrast lift', 'Saturation boost']) });
// group
await pick('Group member 1'); await pick('Group member 2', 8); o = await uiOrder(); log('group select 2 members', { ui: o });
const g0 = (await stacks()).GroupMember1.filter(n => /^Group /.test(n)); log('group stack before', { model: g0 });
await move('Group glow', 'up'); s = await stacks(); let g = s.GroupMember1.filter(n => /^Group /.test(n)), g2 = s.GroupMember2.filter(n => /^Group /.test(n)); o = await uiOrder(); log('group: glow up (swap of two)', { ui: o, member1: g, member2: g2, pass: eq(g, ['Group glow', 'Group box shadow', 'Group saturation']) && eq(g, g2) && eq(o, g) });
await move('Group saturation', 'up'); s = await stacks(); g = s.GroupMember1.filter(n => /^Group /.test(n)); g2 = s.GroupMember2.filter(n => /^Group /.test(n)); o = await uiOrder(); log('group: saturation up (swap of two)', { ui: o, member1: g, member2: g2, pass: eq(g, ['Group glow', 'Group saturation', 'Group box shadow']) && eq(g, g2) && eq(o, g) });
await move('Group glow', 'down'); s = await stacks(); g = s.GroupMember1.filter(n => /^Group /.test(n)); g2 = s.GroupMember2.filter(n => /^Group /.test(n)); o = await uiOrder(); log('group: glow down (swap of two)', { ui: o, member1: g, member2: g2, pass: eq(g, ['Group saturation', 'Group glow', 'Group box shadow']) && eq(g, g2) && eq(o, g) });
const err = await U.tab.ev(`document.body.innerText.match(/(rejected|must include|exactly once)[^\\n]*/i)?.[0] ?? null`); log('error text on page', { err });
R.allPass = R.steps.filter(x => 'pass' in x).every(x => x.pass); console.log('ALL PASS', R.allPass);
fs.writeFileSync(outFile, JSON.stringify(R, null, 1)); process.exit(0);
