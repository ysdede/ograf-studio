// Builds the "params" variant of fixture-realtime-shaders on the baseline stack (scratch copy; the fixture itself is not changed).
import fs from 'node:fs'; import { mcpClient } from './cdp.mjs';
const W = '<work>/out/pr-tests'; const { call } = await mcpClient(4401);
await call('ograf_open_project', { sessionId: 'editor', path: `${W}/base/workspace/fixture-realtime-shaders.ogs` });
const proj = async (inc = ['layers', 'dataFields']) => (await call('ograf_get_project', { sessionId: 'editor', include: inc })).j;
let p = await proj(); const comp = p.project.mainCompositionId;
const PROBE = `// OGRAF_PROBE\n#pragma ograf probe slider min(0) max(1) step(0.001)\nconst float probe = 0.0;\nvoid mainImage(out vec4 c, in vec2 p){ c = vec4(probe, 0.0, 0.0, 1.0); }`;
let r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: p.revision, mode: 'apply', operations: [{ compositionId: comp, type: 'add_layer', kind: 'shader', name: 'Probe static', transform: { x: 1700, y: 580, width: 100, height: 100 }, element: { type: 'shader', fragmentSource: PROBE, speed: 1, resolutionScale: 1, parameters: {} } }] });
console.log('add probe', r.err, r.t.slice(0, 200));
p = await proj(); const df = p.project.compositions[0].dataFields || p.dataFields || p.project.dataFields; const fid = {}; for (const f of df) fid[f.key] = f.id;
const by = (n) => Object.entries(fid).find(([k, v]) => v.endsWith(':' + n))?.[1];
const out = { frame: fid.frameLabel, clock: fid.clockLabel, waveScale: by('waveScale'), stripeSpeed: by('stripeSpeed'), pulseRate: by('pulseRate'), gridMix: by('gridMix'), probe: by('probe') };
console.log(JSON.stringify(out));
const SRC = `({state, event, nowMs}) => {
  const st = state && state.t0 != null ? state : { t0: nowMs, frames: 0, tenths: -1 };
  if (event.type === 'out') return { state: { t0: null, frames: 0, tenths: -1 }, wakeAt: null };
  if (event.type === 'custom-action' && event.actionId === 'ticker.reset') { st.t0 = nowMs; st.frames = 0; st.tenths = -1; }
  st.frames += event.type === 'tick' ? 1 : 0;
  const tenths = Math.floor((nowMs - st.t0) / 100);
  const f = st.frames;
  const data = { frame: 'FRAME ' + String(f).padStart(6, '0'), waveScale: 1 + 0.5 * Math.sin(f / 10), stripeSpeed: 1 + 0.5 * Math.sin(f / 13), pulseRate: 1 + 0.5 * Math.sin(f / 17), gridMix: 0.5 + 0.5 * Math.sin(f / 7), probe: (f % 256) / 255 };
  if (tenths !== st.tenths) {
    st.tenths = tenths;
    const m = Math.floor(tenths / 600), sec = Math.floor(tenths / 10) % 60;
    data.clock = String(m).padStart(2, '0') + ':' + String(sec).padStart(2, '0') + '.' + (tenths % 10);
  }
  return { state: st, data: data, wakeAt: nowMs + 16 };
}`;
p = await proj(['layers']);
r = await call('ograf_apply_operations', { sessionId: 'editor', expectedRevision: p.revision, mode: 'apply', operations: [{ compositionId: comp, type: 'set_logic_functions', functions: [{ type: 'javascript', version: 1, id: 'ticker', name: 'Frame ticker', enabled: true, source: SRC, inputs: {}, outputs: out, actions: ['ticker.reset'], initialState: {}, timeoutMs: 100 }] }] });
console.log('set function', r.err, r.t.slice(0, 600));
const sv = await call('ograf_save_project', { scope: 'template', path: `${W}/base/workspace/fixture-realtime-shaders-params.ogs`, confirm: true, overwrite: true }); console.log('save', sv.err, sv.t.slice(0, 200));
fs.writeFileSync(`${W}/variants-field-ids.json`, JSON.stringify(out, null, 1)); process.exit(0);
