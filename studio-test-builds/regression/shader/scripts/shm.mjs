// Regression matrix for realtime shader drawing: 16 cells whose shaders do not use time, so builds can be compared pixel by pixel.
// 14 shader LAYERS (more than the 8 direct contexts of one graphic) plus shader fills, over a non-black gradient.
import { fresh, squareOp, addFont } from './common.mjs';
export const FILE = process.env.FILE_NAME || 'shader-matrix';
const P = 'vec2 uv = p / iResolution.xy;';
const OPAQUE = `void mainImage(out vec4 c, in vec2 p) { ${P} float g = step(0.5, fract(uv.x * 8.0 + uv.y * 4.0)); c = vec4(mix(vec3(0.9, 0.1, 0.2), vec3(1.0, 0.9, 0.3), g) * (0.6 + 0.4 * uv.y), 1.0); }`;
const ALPHA = `void mainImage(out vec4 c, in vec2 p) { ${P} float d = length(uv - 0.5); float a = smoothstep(0.5, 0.05, d); c = vec4(vec3(0.2, 0.9, 0.6), a); }`;
const HALF = `void mainImage(out vec4 c, in vec2 p) { ${P} c = vec4(uv.x, 1.0 - uv.y, 0.8, 0.5); }`;
const TINT = 'void mainImage(out vec4 c, in vec2 p) { vec4 s = texture(iChannel0, p / iResolution.xy); c = vec4(s.brg, s.a); }';
const sh = (src, x = {}) => ({ type: 'shader', fragmentSource: src, speed: 1, resolutionScale: 1, parameters: {}, ...x });
const fx = (effectType, patch) => [effectType, { blendMode: 'normal', blendOpacity: 1, ...patch }];
const ALL = [
  { id: 's01-opaque', el: sh(OPAQUE) },
  { id: 's02-soft-alpha', el: sh(ALPHA) },
  { id: 's03-half-alpha', el: sh(HALF) },
  { id: 's04-layer-opacity', el: sh(OPAQUE), t: { opacity: 0.5 } },
  { id: 's05-rotated', el: sh(ALPHA), t: { rotation: 12 } },
  { id: 's06-half-res', el: sh(OPAQUE, { resolutionScale: 0.5 }) },
  { id: 's07-shadow', el: sh(ALPHA), fx: [fx('drop-shadow', { name: 'Shadow', params: { offsetX: 8, offsetY: 8, radius: 6, color: '#000000', opacity: 0.9 } })] },
  { id: 's08-blur', el: sh(HALF), fx: [fx('blur', { name: 'Blur', params: { radius: 6 } })] },
  { id: 's09-shader-effect', el: sh(OPAQUE), fx: [fx('shader', { name: 'Swap', shader: sh(TINT) })] },
  { id: 's10-masked', el: sh(OPAQUE), mask: true },
  { id: 's11-blend-screen', el: sh(ALPHA), fx: [fx('glow', { name: 'Glow', blendMode: 'screen', params: { radius: 16, color: '#FFD60A', opacity: 0.9 } })] },
  { id: 's12-overlap-soft', el: sh(ALPHA), extra: sh(HALF) },
  { id: 's13-rect-fill', kind: 'rectangle', el: { fill: sh(OPAQUE), strokeColor: '#FFFFFF', strokeWidth: 6 } },
  { id: 's14-text-fill', kind: 'text', el: { fill: sh(OPAQUE), content: 'SHADER', fontFamily: 'Roboto Condensed, sans-serif', fontWeight: 800, fontSize: 130, color: '#FFFFFF', textAlign: 'center', lineHeight: 1 } },
  { id: 's15-small', el: sh(OPAQUE), t: { width: 90, height: 60 } },
  { id: 's16-last', el: sh(ALPHA) },
];
const PICK = process.env.PICK ? process.env.PICK.split(',') : null;
export const CASES = ALL.filter((c) => !PICK || PICK.includes(c.id.slice(0, 3)));
export async function buildA(s) {
  await fresh(s, 'Regression matrix: 14 shader layers and 2 shader fills, with alpha, opacity, rotation, effects and a mask. The shaders do not use time.', 'shader-matrix');
  await addFont(s);
  const ops = [await squareOp(s), { type: 'add_layer', kind: 'rectangle', name: 'Ground', index: 0, transform: { x: 0, y: 0, width: 1920, height: 1080 }, element: { fill: { type: 'linear', angle: 45, stops: [{ offset: 0, color: '#3A6EA5', opacity: 1 }, { offset: 1, color: '#D8E2EC', opacity: 1 }] } } }];
  CASES.forEach((c, i) => {
    const x = 60 + (i % 4) * 475, y = 40 + Math.floor(i / 4) * 265;
    if (c.mask) ops.push({ type: 'add_layer', kind: 'ellipse', name: `${c.id} mask`, transform: { x: x + 40, y: y + 10, width: 290, height: 170 }, element: { fill: '#FFFFFF' } });
    ops.push({ type: 'add_layer', kind: c.kind || 'shader', name: c.id, transform: { x, y, width: 370, height: 190, ...(c.t || {}) }, element: c.el });
    if (c.extra) ops.push({ type: 'add_layer', kind: 'shader', name: `${c.id} over`, transform: { x: x + 120, y: y + 60, width: 250, height: 130 }, element: c.extra });
  });
  await s.ops(ops, 'layers');
  for (const c of CASES) {
    for (const [effectType, patch] of c.fx || []) await s.ops([{ type: 'add_effect', layerName: c.id, effectType, patch }], c.id);
    if (c.mask) await s.ops([{ type: 'set_layer_mask', layerName: c.id, sourceLayerName: `${c.id} mask`, mode: 'alpha' }], 'mask');
  }
}
export async function addB() {}
