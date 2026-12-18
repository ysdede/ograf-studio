import fs from 'node:fs'; import { ROOT } from './lib.mjs';
export const SH = (n) => fs.readFileSync(`${ROOT}/scripts/bench-everyday/shaders/${n}.glsl`, 'utf8');
export async function fresh(s, prompt, id) {
  const r = await s.call('ograf_create_project', { sessionId: s.sid, mode: 'reset', confirm: true, originalPrompt: prompt, expectedRevision: await s.rev() });
  if (r.err) throw new Error('reset ' + r.t);
  await s.ops([{ type: 'set_project_metadata', authoringPrompt: { id, text: prompt } }, { type: 'apply_style_pack', stylePack: 'news' }], 'meta');
}
// shader paints. parameters left to the declared defaults (pragma defaults are applied by the editor)
export const shaderPaint = (name, src, extra = {}) => ({ type: 'shader', name, fragmentSource: src, speed: 1, resolutionScale: 1, parameters: {}, ...extra });
export async function validate(s, extra = {}) {
  const v = await s.call('ograf_validate_project', { sessionId: s.sid, check: 'project', ...extra });
  const j = v.j?.validation ?? v.j; return { err: v.err, valid: j?.valid, errors: (j?.errors || []).slice(0, 8), warnings: (j?.warnings || []).length, text: v.err ? v.t.slice(0, 500) : '' };
}
export async function save(s, file) {
  let r; for (let i = 0; i < 10; i++) { r = await s.call('ograf_save_project', { sessionId: s.sid, scope: 'template', path: file, confirm: true, overwrite: true }); if (!r.err) break; if (!/waiting for the editor/.test(r.t)) break; await new Promise(x => setTimeout(x, 8000)); }
  if (r.err) throw new Error('save ' + r.t.slice(0, 500)); return r.t.slice(0, 200);
}
export async function tokenId(s, key) {
  const p = await s.proj(['metadata']); let found = null;
  (function walk(o) { if (!o || typeof o !== 'object' || found) return; if (o.key === key && typeof o.id === 'string' && o.id.startsWith('design-token')) { found = o.id; return; } for (const v of Object.values(o)) walk(v); })(p);
  return found;
}
export const squareOp = async (s) => ({ type: 'upsert_design_token', tokenId: await tokenId(s, 'brand.shape.radius'), key: 'brand.shape.radius', tokenType: 'number', value: 0 });
// Embeds the same licensed Roboto Condensed variable font the recipes use (SIL OFL 1.1), for designs that start without a recipe.
export async function addFont(s) {
  const dir = `${ROOT}/scripts/bench-everyday/assets`;
  const data = fs.readFileSync(`${dir}/RobotoCondensed-wght.ttf`).toString('base64');
  await s.ops([{ type: 'add_asset', name: 'Roboto Condensed Variable', mimeType: 'font/ttf', fontFamily: 'Roboto Condensed', fontWeight: '100 900', fontStyle: 'normal', packagePath: 'assets/fonts/roboto-condensed.ttf', licenseName: 'SIL Open Font License 1.1', licenseUrl: 'https://github.com/google/fonts/blob/69d0549e8fc7ad72e1531734c81237be401ec4fd/ofl/robotocondensed/OFL.txt', licenseText: fs.readFileSync(`${dir}/RobotoCondensed-OFL.txt`, 'utf8'), data }], 'font');
}

// A real shader LAYER (kind 'shader'), not a rectangle with a shader fill.
export const shaderLayerOp = (name, src, index) => ({ type: 'add_layer', kind: 'shader', name, index, transform: { x: 0, y: 0, width: 1920, height: 1080 }, element: { type: 'shader', fragmentSource: src, speed: 1, resolutionScale: 1, parameters: {} } });
export const anim = (animators, extra = {}) => ({ type: 'none', split: 'grapheme', durationFrames: 12, cursor: 'none', cursorBlinkFrames: 12, replayOnUpdate: false, customActionId: null, countFrom: null, countRoll: 'none', animators, ...extra });
