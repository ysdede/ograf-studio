// Design 3: text geometry. Outlined gradient display type, per-character reveal, curved text on a path, a long multi-line block changed by data every 500 ms.
import { fresh, SH, shaderPaint, shaderLayerOp, squareOp, addFont, anim } from './common.mjs';
export const FILE = 'd3-text-geometry';
const FONT = 'Roboto Condensed, Arial Narrow, Arial, sans-serif';
export const STORIES = [
  'Negotiators from twelve countries agreed overnight on a framework to cut cross-border shipping delays, ending three days of talks in the capital. The text sets common inspection windows at major ports, creates a shared tracking portal for freight and commits signatories to publish monthly waiting-time figures. Industry groups welcomed the outline but warned that the details on customs staffing remain open.',
  'Heavy rain moved across the northern provinces this morning, bringing flash-flood warnings to river valleys and slowing traffic on the main coastal route. Emergency services have pre-positioned pumps in four districts, schools in the worst-hit areas will open late, and forecasters expect the system to clear by early evening with cooler air following behind.',
  'The national statistics office said retail sales rose by 1.8 percent last month, the strongest gain since spring, led by electronics, clothing and fuel. Economists had expected growth of about one percent. Analysts caution that part of the increase reflects the early start of seasonal discounts, and they will watch the next two reports for confirmation of a lasting trend.',
  'A new cultural quarter opens to the public this weekend after nine years of planning. The site includes a concert hall seating 1,800 people, two galleries, a public library and a covered market. Entry to the galleries is free for the first month, and extra evening trams will run from the central station until midnight on Friday and Saturday.',
  'Scientists at the coastal research institute reported that sea temperatures this season have stayed above the ten-year average for the fourth month running. The team is tracking effects on fish stocks and seagrass meadows and has asked local fishing cooperatives to share catch records so that early signs of change can be compared against the long-term survey data.',
  'The transport ministry confirmed that the airport rail link will carry its first passengers in March, three months earlier than announced. Trains will leave every ten minutes at peak times and every twenty minutes at night, and the journey from the central station will take twenty-four minutes. A single fare will cover the link, local buses and the metro.',
];
async function chk(s, l) { await new Promise(r => setTimeout(r, 5000)); const r = await s.call('ograf_get_capabilities', { sections: ['editor'] }); console.log('chk', l, r.j?.editor?.connected); }
export async function buildA(s) {
  await fresh(s, 'Benchmark design 3: text geometry - outlined gradient display type, curved text, per-character animation and a long text block updated by data every 500 ms.', 'bench-d3');
  await addFont(s);
  await s.ops([
    await squareOp(s),
    { type: 'add_layer', kind: 'rectangle', name: 'Background', transform: { x: 0, y: 0, width: 1920, height: 1080 }, element: { fill: { type: 'linear', angle: 180, stops: [{ offset: 0, color: '#0A1A33', opacity: 1 }, { offset: 1, color: '#05101F', opacity: 1 }] } } },
    { type: 'add_layer', kind: 'path', name: 'Arc', transform: { x: 260, y: 40, width: 1400, height: 320 }, element: { d: 'M 0 300 Q 700 -120 1400 300', fill: 'transparent', strokeColor: '#3A6EA5', strokeWidth: 2, viewBoxWidth: 1400, viewBoxHeight: 320 } },
    { type: 'add_layer', kind: 'text', name: 'Curved kicker', transform: { x: 260, y: 40, width: 1400, height: 120 }, element: { content: 'LIVE FROM THE NEWSROOM  \u2022  ISTANBUL', fontFamily: FONT, fontWeight: 700, fontSize: 56, color: '#CFE6FF', textAlign: 'left', lineHeight: 1, letterSpacing: 8, fill: { type: 'linear', angle: 0, stops: [{ offset: 0, color: '#8EC5FF', opacity: 1 }, { offset: 0.5, color: '#FFFFFF', opacity: 1 }, { offset: 1, color: '#8EC5FF', opacity: 1 }] } } },
    { type: 'add_layer', kind: 'text', name: 'Display', transform: { x: 100, y: 250, width: 1720, height: 330 }, element: { content: 'BREAKING', fontFamily: FONT, fontWeight: 900, fontSize: 320, color: '#E21D2E', textAlign: 'center', verticalAlign: 'middle', lineHeight: 1, letterSpacing: 6, strokeColor: '#FFFFFF', strokeWidth: 6, textAnimation: anim([{ id: 'rise', unit: 'character', order: 'random', seed: 7, durationFrames: 16, properties: { y: 60, opacity: 0 } }], { durationFrames: 16 }) } },
    { type: 'add_layer', kind: 'rectangle', name: 'Rule', transform: { x: 160, y: 610, width: 1600, height: 4 }, element: { fill: '#E21D2E' } },
    { type: 'set_data_field', key: 'story', fieldType: 'text', label: 'Story text', description: 'Multi-line story summary, replaced every 500 ms by the feed Function.', defaultValue: STORIES[0], constraints: { maxLength: 900 } },
    { type: 'add_layer', kind: 'text', name: 'Story', transform: { x: 160, y: 640, width: 1600, height: 380 }, element: { content: STORIES[0], fontFamily: FONT, fontWeight: 500, fontSize: 40, color: '#FFFFFF', textAlign: 'left', verticalAlign: 'top', lineHeight: 1.3, letterSpacing: 0.3, autoFit: 'shrink-to-fit', textSizing: { wrap: true }, minFontSize: 28, overflowPolicy: 'clip', fill: { type: 'linear', angle: 90, stops: [{ offset: 0, color: '#FFFFFF', opacity: 1 }, { offset: 1, color: '#C8DCF5', opacity: 1 }] }, textAnimation: anim([{ id: 'in', unit: 'character', order: 'forward', durationFrames: 8, properties: { opacity: 0 } }], { durationFrames: 8, replayOnUpdate: true }) } },
    { type: 'set_layer_bindings', layerName: 'Story', bindings: [{ fieldKey: 'story', targetProperty: 'content' }] },
  ], 'layers');
  await chk(s, 'layers');
  const arc = (await s.proj(['layers'])).project.compositions[0].layers.find(l => l.name === 'Arc');
  const fld = (await s.proj(['dataFields'])).project.compositions[0].dataFields.find(f => f.key === 'story');
  const SRC = `({state, event, nowMs}) => {
  var S = ${JSON.stringify(STORIES)};
  var st = state && state.t0 != null ? state : { t0: nowMs, n: -1 };
  if (event.type === 'out') return { state: { t0: null, n: -1 }, wakeAt: null };
  var k = Math.floor((nowMs - st.t0) / 500);
  var out = { state: { t0: st.t0, n: k }, wakeAt: st.t0 + (k + 1) * 500 };
  if (k !== st.n) out.data = { story: S[k % S.length] };
  return out;
}`;
  await s.ops([{ type: 'set_layer_layout', layerName: 'Curved kicker', textPath: { sourceLayerId: arc.id, startOffset: 0, alignment: 'center' } }], 'textpath'); await chk(s, 'textpath');
  await s.ops([
    { type: 'set_layer_layout', layerName: 'Curved kicker', textPath: { sourceLayerId: arc.id, startOffset: 0, alignment: 'center' } },
    { type: 'set_logic_functions', functions: [{ type: 'javascript', version: 1, id: 'story-feed', name: 'Story feed', enabled: true, source: SRC, inputs: {}, outputs: { story: fld.id }, actions: [], initialState: {}, timeoutMs: 100 }] },
    { type: 'update_element', layerName: 'Curved kicker', patch: { textAnimation: { type: 'fade', split: 'grapheme', durationFrames: 12, cursor: 'none', cursorBlinkFrames: 12, replayOnUpdate: false, customActionId: null, countFrom: null, countRoll: 'none' } } },
    ...['Background', 'Curved kicker', 'Rule', 'Story'].flatMap(n => [
      { type: 'set_layer_motion', layerName: n, side: 'in', spec: { style: n === 'Rule' ? 'wipe' : 'fade', ...(n === 'Rule' ? { direction: 'center' } : {}), durationFrames: 12, easing: 'cubic-out' } },
      { type: 'set_layer_motion', layerName: n, side: 'out', spec: { style: 'fade', durationFrames: 10, easing: 'cubic-in' } }]),
    { type: 'set_layer_motion', layerName: 'Display', side: 'in', spec: { style: 'scale', durationFrames: 12, easing: 'cubic-out' } },
    { type: 'set_layer_motion', layerName: 'Display', side: 'out', spec: { style: 'fade', durationFrames: 10, easing: 'cubic-in' } },
  ], 'path+function+motion');
  await chk(s, 'final');
}
export async function addB(s) {
  await s.ops([
    shaderLayerOp('Backdrop shader', SH('bg-plate'), 1),
    { type: 'update_element', layerName: 'Display', patch: { fill: shaderPaint('Text sheen', SH('text-sheen')) } },
  ], 'B');
}
