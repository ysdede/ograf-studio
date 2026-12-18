// Design 2: "Starting soon" screen with a field of 300 moving shapes (native local loops), blur and glow effects, a Function-driven countdown line.
import { fresh, SH, shaderPaint, shaderLayerOp, squareOp, addFont } from './common.mjs';
export const FILE = 'd2-particles';
const FONT = 'Roboto Condensed, Arial Narrow, Arial, sans-serif';
function rng(seed) { let a = seed >>> 0; return () => { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const N = +(process.env.PARTICLES || 300);
const COLORS = ['#FFFFFF', '#CFE6FF', '#8EC5FF', '#5AA2F0', '#FFD58A', '#FF8A8A'];
export function particles() {
  const r = rng(20261217); const out = [];
  for (let i = 0; i < N; i++) {
    const roll = r(); const kind = roll < 0.55 ? 'ellipse' : roll < 0.70 ? 'star' : roll < 0.85 ? 'polygon' : 'donut';
    const size = kind === 'ellipse' ? 8 + Math.round(r() * 30) : 12 + Math.round(r() * 22);
    const x = Math.round(r() * 1860), y = Math.round(r() * 1020);
    const color = COLORS[Math.floor(r() * COLORS.length)]; const opacity = +(0.25 + r() * 0.6).toFixed(2);
    const d = 75 + Math.floor(r() * 125); const ax = Math.round(20 + r() * 70), ay = Math.round(30 + r() * 110);
    const blur = kind === 'ellipse' && r() < 0.35 ? +(2 + r() * 5).toFixed(1) : 0; const glow = kind === 'star' || (kind === 'ellipse' && r() < 0.12);
    out.push({ i, kind, size, x, y, color, opacity, d, ax, ay, blur, glow, spin: kind === 'star' || kind === 'polygon', ph: Math.floor(r() * d) });
  }
  return out;
}
export async function buildA(s) {
  await fresh(s, 'Benchmark design 2: starting-soon screen with a field of moving shapes, blur and glow, and a live countdown line.', 'bench-d2');
  await addFont(s);
  await s.ops([
    await squareOp(s),
    { type: 'add_layer', kind: 'rectangle', name: 'Background', transform: { x: 0, y: 0, width: 1920, height: 1080 }, element: { fill: { type: 'linear', angle: 160, stops: [{ offset: 0, color: '#0A1A33', opacity: 1 }, { offset: 0.55, color: '#0E2C57', opacity: 1 }, { offset: 1, color: '#07101F', opacity: 1 }] } } },
  ], 'bg');
  const P = particles();
  for (let c = 0; c < P.length; c += 75) {
    const chunk = P.slice(c, c + 75);
    const adds = chunk.map(p => ({ type: 'add_layer', kind: p.kind, name: 'P' + String(p.i).padStart(3, '0'), transform: { x: p.x, y: p.y, width: p.size, height: p.size, opacity: p.opacity }, element: { fill: p.color }, effects: { blur: p.blur, dropShadowEnabled: p.glow, dropShadowColor: p.color, dropShadowOpacity: 0.9, dropShadowOffsetX: 0, dropShadowOffsetY: 0, dropShadowBlur: 14 } }));
    let t0 = Date.now(); await s.ops(adds, 'add particles ' + c); console.log('adds', c, Date.now() - t0, 'ms'); t0 = Date.now();
    const loops = [];
    for (const p of chunk) {
      const n = 'P' + String(p.i).padStart(3, '0'); const d = p.d; const q = Math.round(d / 4);
      loops.push({ type: 'set_layer_loop', layerName: n, activation: { type: 'lifecycle' }, durationFrames: d, phaseOffsetFrames: p.ph, repeatCount: null });
      loops.push({ type: 'set_loop_property_track', layerName: n, property: 'x', keys: [{ frame: 0, value: p.x }, { frame: q, value: p.x + p.ax, easing: 'sine-in-out' }, { frame: 2 * q, value: p.x, easing: 'sine-in-out' }, { frame: 3 * q, value: p.x - p.ax, easing: 'sine-in-out' }, { frame: d, value: p.x, easing: 'sine-in-out' }] });
      loops.push({ type: 'set_loop_property_track', layerName: n, property: 'y', keys: [{ frame: 0, value: p.y }, { frame: Math.round(d / 2), value: p.y - p.ay, easing: 'sine-in-out' }, { frame: d, value: p.y, easing: 'sine-in-out' }] });
      loops.push({ type: 'set_loop_property_track', layerName: n, property: 'scale', keys: [{ frame: 0, value: 1 }, { frame: Math.round(d / 2), value: 1.25, easing: 'sine-in-out' }, { frame: d, value: 1, easing: 'sine-in-out' }] });
      if (p.spin) loops.push({ type: 'set_loop_property_track', layerName: n, property: 'rotation', keys: [{ frame: 0, value: -25 }, { frame: Math.round(d / 2), value: 25, easing: 'sine-in-out' }, { frame: d, value: -25, easing: 'sine-in-out' }] });
    }
    await s.ops(loops, 'loops ' + c); console.log('loops', c, loops.length, Date.now() - t0, 'ms');
  }
  await s.ops([
    { type: 'set_data_field', key: 'countdown_line', fieldType: 'text', label: 'Countdown line', description: 'Text under the title, updated once a second.', defaultValue: 'STARTS IN 05:00', constraints: { maxLength: 40 } },
    { type: 'add_layer', kind: 'text', name: 'Title', transform: { x: 160, y: 380, width: 1600, height: 230 }, element: { content: 'STARTING SOON', fontFamily: FONT, fontWeight: 900, fontSize: 210, color: '#FFFFFF', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1, letterSpacing: 4, textAnimation: { type: 'rise', split: 'grapheme', durationFrames: 12, cursor: 'none', cursorBlinkFrames: 12, replayOnUpdate: false, customActionId: null, countFrom: null, countRoll: 'none' } } },
    { type: 'add_layer', kind: 'rectangle', name: 'Rule', transform: { x: 760, y: 640, width: 400, height: 6 }, element: { fill: '#E21D2E' } },
    { type: 'add_layer', kind: 'text', name: 'Countdown', transform: { x: 360, y: 672, width: 1200, height: 90 }, element: { content: 'STARTS IN 05:00', fontFamily: FONT, fontWeight: 600, fontSize: 64, color: '#CFE6FF', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1, letterSpacing: 6 } },
    { type: 'set_layer_bindings', layerName: 'Countdown', bindings: [{ fieldKey: 'countdown_line', targetProperty: 'content' }] },
  ], 'title');
  const fld = (await s.proj(['dataFields'])).project.compositions[0].dataFields.find(f => f.key === 'countdown_line');
  const SRC = `({state, event, nowMs}) => {
  var st = state && state.t0 != null ? state : { t0: nowMs, n: -1 };
  if (event.type === 'out') return { state: { t0: null, n: -1 }, wakeAt: null };
  var sec = Math.floor((nowMs - st.t0) / 1000);
  var out = { state: { t0: st.t0, n: sec }, wakeAt: st.t0 + (sec + 1) * 1000 };
  if (sec !== st.n) { var left = Math.max(0, 300 - sec); out.data = { line: 'STARTS IN ' + String(Math.floor(left / 60)).padStart(2, '0') + ':' + String(left % 60).padStart(2, '0') }; }
  return out;
}`;
  await s.ops([
    { type: 'set_logic_functions', functions: [{ type: 'javascript', version: 1, id: 'countdown-feed', name: 'Countdown feed', enabled: true, source: SRC, inputs: {}, outputs: { line: fld.id }, actions: [], initialState: {}, timeoutMs: 100 }] },
    { type: 'set_layer_motion', layerNamePattern: 'P*', side: 'in', spec: { style: 'fade', durationFrames: 12, easing: 'cubic-out' } },
    { type: 'set_layer_motion', layerNamePattern: 'P*', side: 'out', spec: { style: 'fade', durationFrames: 10, easing: 'cubic-in' } },
    { type: 'set_layer_motion', layerName: 'Title', side: 'in', spec: { style: 'slide', direction: 'up', distance: 40, durationFrames: 12, easing: 'cubic-out' } },
    { type: 'set_layer_motion', layerName: 'Title', side: 'out', spec: { style: 'fade', durationFrames: 10, easing: 'cubic-in' } },
    { type: 'set_layer_motion', layerName: 'Rule', side: 'in', spec: { style: 'wipe', direction: 'center', durationFrames: 12, easing: 'cubic-out' } },
    { type: 'set_layer_motion', layerName: 'Rule', side: 'out', spec: { style: 'fade', durationFrames: 10, easing: 'cubic-in' } },
    { type: 'set_layer_motion', layerName: 'Countdown', side: 'in', spec: { style: 'fade', durationFrames: 12, easing: 'cubic-out' } },
    { type: 'set_layer_motion', layerName: 'Countdown', side: 'out', spec: { style: 'fade', durationFrames: 10, easing: 'cubic-in' } },
    { type: 'set_layer_motion', layerName: 'Background', side: 'in', spec: { style: 'fade', durationFrames: 12, easing: 'cubic-out' } },
    { type: 'set_layer_motion', layerName: 'Background', side: 'out', spec: { style: 'fade', durationFrames: 10, easing: 'cubic-in' } },
  ], 'function+motion');
}
export async function addB(s) {
  await s.ops([
    shaderLayerOp('Backdrop shader', SH('bg-plate'), 1),
    { type: 'update_element', layerName: 'Title', patch: { fill: shaderPaint('Text sheen', SH('text-sheen')) } },
  ], 'B');
}
