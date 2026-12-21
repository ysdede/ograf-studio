// Gradient text on a path with semi-transparent stops (premultiplied vs straight interpolation), over an animated backdrop.
import { fresh, SH, shaderLayerOp, squareOp, addFont } from './common.mjs';
export const FILE = 'tp-alpha';
const RC = 'Roboto Condensed, Arial Narrow, Arial, sans-serif';
const st = (o, c, a) => ({ offset: o, color: c, opacity: a });
export const CASES = [
  { id: 'a01-red-to-blue-20', fill: { type: 'linear', angle: 90, stops: [st(0, '#FF0000', 1), st(1, '#0000FF', 0.2)] } },
  { id: 'a02-white-to-clear', fill: { type: 'linear', angle: 90, stops: [st(0, '#FFFFFF', 1), st(1, '#FFFFFF', 0)] } },
  { id: 'a03-red-to-clear-green', fill: { type: 'linear', angle: 90, stops: [st(0, '#FF0000', 1), st(1, '#00FF00', 0)] } },
  { id: 'a04-mid-half', fill: { type: 'linear', angle: 45, stops: [st(0, '#FFD60A', 1), st(0.5, '#FF2D55', 0.5), st(1, '#5AC8FA', 1)] } },
];
export async function buildA(s) {
  await fresh(s, 'Gradient text on a path with semi-transparent stops.', 'tp-alpha');
  await addFont(s);
  await s.ops([await squareOp(s), shaderLayerOp('Backdrop shader', SH('bg-plate'), 0)], 'base');
  const ops = [];
  CASES.forEach((c, i) => {
    const x = 20 + (i % 2) * 950, y = 40 + Math.floor(i / 2) * 500;
    ops.push({ type: 'add_layer', kind: 'path', name: `${c.id} arc`, transform: { x, y, width: 880, height: 440 }, element: { d: 'M 20 400 Q 440 40 860 400', fill: 'transparent', strokeColor: '#3A6EA5', strokeWidth: 2, viewBoxWidth: 880, viewBoxHeight: 440 } });
    ops.push({ type: 'add_layer', kind: 'text', name: c.id, transform: { x, y, width: 880, height: 120 }, element: { content: 'TRANSPARENT STOPS', fontFamily: RC, fontWeight: 800, fontSize: 80, color: '#FFFFFF', textAlign: 'left', lineHeight: 1, letterSpacing: 2, fill: c.fill } });
  });
  await s.ops(ops, 'layers');
  const layers = (await s.proj(['layers'])).project.compositions[0].layers;
  for (const c of CASES) await s.ops([{ type: 'set_layer_layout', layerName: c.id, textPath: { sourceLayerId: layers.find(l => l.name === `${c.id} arc`).id, startOffset: 0, alignment: 'center' } }], c.id);
}
export async function addB() {}
