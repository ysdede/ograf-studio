// Regression matrix for gradient text on a path: 16 path-text cases in a 4x4 grid over an animated shader backdrop.
// Each case varies one thing (stroke, animation type, gradient type, effects, RTL, data change, font metrics) so a
// paint change can be compared case by case against a reference build.
import { fresh, SH, shaderPaint, shaderLayerOp, squareOp, addFont, anim } from './common.mjs';
export const FILE = 'tp-matrix';
const RC = 'Roboto Condensed, Arial Narrow, Arial, sans-serif';
const LIN = (angle = 0) => ({ type: 'linear', angle, stops: [{ offset: 0, color: '#FF3B30', opacity: 1 }, { offset: 0.5, color: '#FFFFFF', opacity: 1 }, { offset: 1, color: '#2F7BFF', opacity: 1 }] });
const RAD = { type: 'radial', angle: 0, stops: [{ offset: 0, color: '#FFFFFF', opacity: 1 }, { offset: 1, color: '#FF3B30', opacity: 1 }] };
const CON = { type: 'conic', angle: 0, stops: [{ offset: 0, color: '#FF3B30', opacity: 1 }, { offset: 0.5, color: '#2F7BFF', opacity: 1 }, { offset: 1, color: '#FF3B30', opacity: 1 }] };
const FX_TINT = 'void mainImage(out vec4 c, in vec2 p) { vec4 s = texture(iChannel0, p / iResolution.xy); c = vec4(s.rgb * vec3(1.0, 0.92, 0.92), s.a); }';
const TA = (type, extra = {}) => ({ type, split: 'grapheme', durationFrames: 24, cursor: 'none', cursorBlinkFrames: 12, replayOnUpdate: false, customActionId: null, countFrom: null, countRoll: 'none', ...extra });
export const CASES = [
  { id: 'c01-linear', text: 'LIVE FROM THE NEWSROOM', fill: LIN() },
  { id: 'c02-stroke', text: 'OUTLINED HEADLINE', fill: LIN(), el: { strokeColor: '#000000', strokeWidth: 4 } },
  { id: 'c03-fade', text: 'FADE IN BY LETTER', fill: LIN(), el: { textAnimation: TA('fade') } },
  { id: 'c04-typewriter', text: 'TYPEWRITER KICKER', fill: LIN(), el: { textAnimation: TA('typewriter') } },
  { id: 'c05-rise', text: 'RISE PRESET', fill: LIN(), el: { textAnimation: TA('rise') } },
  { id: 'c06-radial', text: 'RADIAL GRADIENT', fill: RAD },
  { id: 'c07-conic', text: 'CONIC GRADIENT', fill: CON },
  { id: 'c08-count', text: '2026', fill: LIN(), el: { textAnimation: TA('count-up', { countFrom: 0, durationFrames: 30 }) } },
  { id: 'c09-roll', text: 'ROLL UP 2026', fill: LIN(), el: { textAnimation: TA('roll-up') } },
  { id: 'c10-opacity-animator', text: 'OPACITY ANIMATOR', fill: LIN(), el: { textAnimation: anim([{ id: 'op', unit: 'character', order: 'forward', durationFrames: 12, properties: { opacity: 0 } }]) } },
  { id: 'c11-glow-shadow', text: 'GLOW AND SHADOW', fill: LIN(), fx: [['glow', { name: 'Glow', blendMode: 'normal', blendOpacity: 1, params: { radius: 14, color: '#FFD60A', opacity: 0.8 } }], ['drop-shadow', { name: 'Shadow', blendMode: 'normal', blendOpacity: 1, params: { offsetX: 6, offsetY: 6, radius: 4, color: '#000000', opacity: 0.9 } }]] },
  { id: 'c12-shader-effect', text: 'SHADER EFFECT', fill: LIN(), fx: [['shader', { name: 'Tint', blendMode: 'normal', blendOpacity: 1, shader: { type: 'shader', fragmentSource: FX_TINT, speed: 1, resolutionScale: 1, parameters: {} } }]] },
  { id: 'c13-serif-metrics', text: 'Serif lowercase', fill: LIN(30), el: { fontFamily: 'Georgia, serif', fontWeight: 400, fontSize: 41, lineHeight: 1.3, textTransform: 'uppercase', letterSpacing: 3 } },
  { id: 'c14-rtl', text: '\u05D7\u05D3\u05E9\u05D5\u05EA \u05DE\u05D4\u05D0\u05D5\u05DC\u05E4\u05DF', fill: LIN(), el: { fontFamily: 'Arial, sans-serif', direction: 'rtl', language: 'he' } },
  { id: 'c15-data', text: 'FIRST HEADLINE', fill: LIN(), data: true },
  { id: 'c16-rotated-impact', text: 'ROTATED LAYER', fill: LIN(90), el: { fontFamily: 'Impact, sans-serif', fontWeight: 400, fontSize: 37, lineHeight: 1.15 }, rotation: -8 },
];
const DATA = ['FIRST HEADLINE', 'SECOND STORY', 'THIRD UPDATE HERE', 'FOURTH'];
export async function buildA(s) {
  await fresh(s, 'Regression matrix: gradient text on a path in 16 variants over an animated shader backdrop.', 'tp-matrix');
  await addFont(s);
  await s.ops([await squareOp(s), shaderLayerOp('Backdrop shader', SH('bg-plate'), 0)], 'base');
  const ops = [];
  CASES.forEach((c, i) => {
    const x = 20 + (i % 4) * 475, y = 10 + Math.floor(i / 4) * 265;
    ops.push({ type: 'add_layer', kind: 'path', name: `${c.id} arc`, transform: { x, y, width: 440, height: 240 }, element: { d: 'M 10 220 Q 220 20 430 220', fill: 'transparent', strokeColor: '#3A6EA5', strokeWidth: 2, viewBoxWidth: 440, viewBoxHeight: 240 } });
    ops.push({ type: 'add_layer', kind: 'text', name: c.id, transform: { x, y, width: 440, height: 80, ...(c.rotation ? { rotation: c.rotation } : {}) }, element: { content: c.text, fontFamily: RC, fontWeight: 700, fontSize: 40, color: '#FFFFFF', textAlign: 'left', lineHeight: 1, letterSpacing: 2, fill: c.fill, ...(c.el || {}) } });
  });
  await s.ops(ops, 'layers');
  const layers = (await s.proj(['layers'])).project.compositions[0].layers;
  const paths = []; const fx = [];
  for (const c of CASES) {
    const arc = layers.find(l => l.name === `${c.id} arc`);
    paths.push({ type: 'set_layer_layout', layerName: c.id, textPath: { sourceLayerId: arc.id, startOffset: 0, alignment: 'center' } });
    for (const [effectType, patch] of c.fx || []) fx.push({ type: 'add_effect', layerName: c.id, effectType, patch });
  }
  for (const op of paths) { try { await s.ops([op], op.layerName); } catch (e) { console.log('TEXTPATH REJECTED', op.layerName); } }
  for (const op of fx) { try { await s.ops([op], op.layerName + ' fx'); } catch (e) { console.log('FX REJECTED', op.layerName); } }
  await s.ops([{ type: 'set_data_field', key: 'headline', fieldType: 'text', label: 'Headline', description: 'Changed every 2 s by the feed Function.', defaultValue: DATA[0], constraints: { maxLength: 60 } },
    { type: 'set_layer_bindings', layerName: 'c15-data', bindings: [{ fieldKey: 'headline', targetProperty: 'content' }] }], 'data');
  const fld = (await s.proj(['dataFields'])).project.compositions[0].dataFields.find(f => f.key === 'headline');
  const SRC = `({state, event, nowMs}) => {
  var S = ${JSON.stringify(DATA)};
  var st = state && state.t0 != null ? state : { t0: nowMs, n: -1 };
  if (event.type === 'out') return { state: { t0: null, n: -1 }, wakeAt: null };
  var k = Math.floor((nowMs - st.t0) / 2000);
  var out = { state: { t0: st.t0, n: k }, wakeAt: st.t0 + (k + 1) * 2000 };
  if (k !== st.n) out.data = { headline: S[k % S.length] };
  return out;
}`;
  await s.ops([{ type: 'set_logic_functions', functions: [{ type: 'javascript', version: 1, id: 'headline-feed', name: 'Headline feed', enabled: true, source: SRC, inputs: {}, outputs: { headline: fld.id }, actions: [], initialState: {}, timeoutMs: 100 }] }], 'function');
}
export async function addB() {}
