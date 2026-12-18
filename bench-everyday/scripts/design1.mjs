// Design 1: lower third + native ticker (24 headlines) + live data bug updated by a Function every second.
import { fresh, SH, shaderPaint, shaderLayerOp, squareOp, anim } from './common.mjs';
const HEAD = ['ECB holds rates steady, euro edges higher against the dollar', 'Oil settles near $82 a barrel as stockpiles draw down', 'Parliament passes the national transport bill after a late session', 'Storm warning issued for the western coast through Friday', 'Tech shares lead the rally as chipmakers beat forecasts', 'Central bank governor says inflation is on track to ease by spring', 'Rail strike talks resume in the capital on Monday morning', 'City council approves the new riverside housing plan', 'Wheat prices climb after export limits are announced', 'National team names a 23-player squad for the qualifiers', 'Hospital waiting times fall for the third month in a row', 'Airline reports record summer bookings across Europe', 'Harvest festival draws more than 40,000 visitors to the old town', 'Regulator opens review of the streaming merger', 'Home sales rise 3.2 percent in the latest monthly survey', 'Scientists confirm a new species of deep-sea octopus', 'Mayor opens the extended metro line to the airport', 'Unemployment steady at 4.1 percent, statistics office says', 'Gold edges up as investors weigh the jobs report', 'Marathon organisers add 5,000 places after record demand', 'University unveils a quantum computing research centre', 'Power grid operator expects peak demand to stay below limits', 'Museum reopens the east wing after a two-year renovation', 'Weekend forecast: sunny spells, light winds and mild temperatures'];
export const FILE = 'd1-lowerthird-ticker';
export async function buildA(s) {
  await fresh(s, 'Benchmark design 1: lower third with a native ticker and a live data bug.', 'bench-d1');
  const r = await s.ops([
    { type: 'create_recipe', recipe: 'lower-third', stylePack: 'news', name: 'LT', asComponent: false, theme: { background: '#0b1f3a' }, content: { headline: 'Maria Okafor', subheadline: 'Chief Economist, Central Bank' }, fieldKeys: { headline: 'guest_name', subheadline: 'guest_title' } },
    { type: 'create_recipe', recipe: 'ticker', stylePack: 'news', name: 'TK', asComponent: false, content: { label: 'MARKETS', text: HEAD[0] }, fieldKeys: { label: 'ticker_label', text: 'ticker_first' } },
  ], 'recipes');
  const p = await s.proj(['layers', 'elements']); const c = p.project.compositions[0];
  const tk = c.layers.find(l => l.element.type === 'ticker'); const sep = tk.element.items.find(i => i.id === 'separator'); const head0 = tk.element.items.find(i => i.id === 'headline');
  const items = [];
  HEAD.forEach((h, i) => {
    const w = Math.round(h.length * 13.4 + 20);
    if (i === 0) items.push({ ...head0, width: w }); else items.push({ id: 'h' + String(i).padStart(2, '0'), name: 'Headline ' + (i + 1), width: w, element: { ...head0.element, content: h } });
    items.push({ ...sep, id: i === 0 ? 'separator' : 's' + String(i).padStart(2, '0') });
  });
  await s.ops([
    await squareOp(s),
    // no shader fills in variant A: replace the recipe's accent/window shaders with solid colors
    { type: 'update_element', layerName: 'LT · Accent', patch: { fill: '#E21D2E' } },
    { type: 'update_element', layerName: 'TK · Window', patch: { fill: '#0B1F3A' } },
    { type: 'update_element', layerName: 'TK · Label', patch: { fill: '#FFFFFF', color: '#FFFFFF' } },
    { type: 'update_element', layerName: 'TK · Native ticker', patch: { items, speedPixelsPerSecond: 180 } },
    // per-character text animators (Studio text animators, unit: character)
    { type: 'update_element', layerName: 'LT · Headline', patch: { textAnimation: anim([{ id: 'rise', unit: 'character', order: 'random', seed: 42, durationFrames: 14, properties: { y: 30, opacity: 0 } }], { durationFrames: 14 }) } },
    { type: 'update_element', layerName: 'LT · Subheadline', patch: { textAnimation: anim([{ id: 'fade', unit: 'character', order: 'forward', durationFrames: 12, properties: { opacity: 0, x: 18 } }]) } },
    // live data bug (top right)
    { type: 'set_data_field', key: 'live_value', fieldType: 'text', label: 'Live value', description: 'Market index line, updated once a second.', defaultValue: 'BIST 100  10,482.35  +0.42%', constraints: { maxLength: 40 } },
    { type: 'add_layer', kind: 'rectangle', name: 'Live · Plate', transform: { x: 1264, y: 64, width: 560, height: 64 }, element: { fill: '#0B1F3A' } },
    { type: 'add_layer', kind: 'rectangle', name: 'Live · Tag', transform: { x: 1264, y: 64, width: 92, height: 64 }, element: { fill: '#E21D2E' } },
    { type: 'add_layer', kind: 'text', name: 'Live · Tag text', transform: { x: 1264, y: 64, width: 92, height: 64 }, element: { content: 'LIVE', fontFamily: 'Roboto Condensed, Arial Narrow, Arial, sans-serif', fontWeight: 900, fontSize: 30, color: '#FFFFFF', textAlign: 'center', verticalAlign: 'middle', letterSpacing: 1, lineHeight: 1 } },
    { type: 'add_layer', kind: 'text', name: 'Live · Value', transform: { x: 1372, y: 64, width: 440, height: 64 }, element: { content: 'BIST 100  10,482.35  +0.42%', fontFamily: 'Roboto Condensed, Arial Narrow, Arial, sans-serif', fontWeight: 600, fontSize: 28, color: '#FFFFFF', textAlign: 'left', verticalAlign: 'middle', lineHeight: 1, autoFit: 'shrink-to-fit', minFontSize: 20, overflowPolicy: 'clip' } },
    { type: 'set_layer_bindings', layerName: 'Live · Value', bindings: [{ fieldKey: 'live_value', targetProperty: 'content' }] },
  ], 'extras');
  const fld = (await s.proj(['dataFields'])).project.compositions[0].dataFields.find(f => f.key === 'live_value');
  const SRC = `({state, event, nowMs}) => {
  var st = state && state.t0 != null ? state : { t0: nowMs, n: -1 };
  if (event.type === 'out') return { state: { t0: null, n: -1 }, wakeAt: null };
  var sec = Math.floor((nowMs - st.t0) / 1000);
  var out = { state: { t0: st.t0, n: sec }, wakeAt: st.t0 + (sec + 1) * 1000 };
  if (sec !== st.n) {
    var v = 1048235 + Math.round(Math.sin(sec * 0.7) * 900 + Math.cos(sec * 1.9) * 350);
    var pct = (v - 1048235) / 1048235 * 100;
    var s = String(Math.floor(v / 100)); var s2 = s.slice(0, -3) + ',' + s.slice(-3);
    out.data = { value: 'BIST 100  ' + s2 + '.' + String(v % 100).padStart(2, '0') + '  ' + (pct >= 0 ? '+' : '') + pct.toFixed(2) + '%' };
  }
  return out;
}`;
  await s.ops([
    { type: 'set_logic_functions', functions: [{ type: 'javascript', version: 1, id: 'live-feed', name: 'Live feed', enabled: true, source: SRC, inputs: {}, outputs: { value: fld.id }, actions: [], initialState: {}, timeoutMs: 100 }] },
    { type: 'set_layer_motion', layerNamePattern: 'Live · *', side: 'in', spec: { style: 'slide', direction: 'right', distance: 120, durationFrames: 10, easing: 'cubic-out' } },
    { type: 'set_layer_motion', layerNamePattern: 'Live · *', side: 'out', spec: { style: 'slide', direction: 'right', distance: 120, durationFrames: 8, easing: 'cubic-in' } },
  ], 'function+motion');
}
export async function addB(s) {
  await s.ops([
    shaderLayerOp('Backdrop shader', SH('bg-plate'), 0),
    { type: 'update_element', layerName: 'LT · Headline', patch: { fill: shaderPaint('Text sheen', SH('text-sheen')) } },
  ], 'B');
}
