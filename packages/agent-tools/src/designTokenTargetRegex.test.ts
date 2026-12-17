import { expect, it } from 'vitest';
import { designTokenTargetPropertySchema } from './schemas';

// The pre-shortening pattern. The schema's pattern is written in a shorter, equivalent form to
// stay inside the provider tool wire budget; both must accept exactly the same strings.
const ORIGINAL =
  /^(effects\.[a-zA-Z0-9_-]+\.(color|radius|blur|spread|offsetX|offsetY|opacity|amount|angle)|(fill|strokePaint)\.parameters\.[A-Za-z_][A-Za-z_0-9]*|fill|fill\.stops\[(0|[1-9]\d*)\]\.color|dropShadowColor|strokeColor|strokeWidth|borderRadius(TopLeft|TopRight|BottomRight|BottomLeft)?|color|fontFamily|fontSize|fontWeight)$/;

const ids = [
  'a',
  'shadow',
  'fx-1',
  'fx_2',
  'A9',
  '-',
  '_',
  '',
  'a.b',
  'a b',
  'é',
  'a\n',
  '$x',
  '9',
  'ａ',
];
const params = [
  'color',
  'radius',
  'blur',
  'spread',
  'offsetX',
  'offsetY',
  'offsetZ',
  'offsetx',
  'offset',
  'offsetXY',
  'opacity',
  'amount',
  'angle',
  'colors',
  'Color',
  '',
  'blur ',
  'offset-X',
];
const names = [
  'intensity',
  '_x',
  'x_1',
  'A',
  '1a',
  '',
  'bad-name',
  'a b',
  'é',
  'a.b',
  'x\n',
  'ｘ',
  'a9_',
];
const stops = ['0', '1', '10', '01', '-1', '', 'x'];
const flat = [
  'fill',
  'fill.',
  'fill.stops[0].color',
  'dropShadowColor',
  'strokeColor',
  'strokeWidth',
  'borderRadius',
  'borderRadiusTopLeft',
  'borderRadiusTop',
  'color',
  'fontFamily',
  'fontSize',
  'fontWeight',
  'fontStyle',
];

function corpus(): string[] {
  const out = [...flat];
  for (const id of ids) for (const p of params) out.push(`effects.${id}.${p}`);
  for (const kind of ['fill', 'strokePaint', 'stroke', 'text'])
    for (const n of names) out.push(`${kind}.parameters.${n}`);
  for (const stop of stops) out.push(`fill.stops[${stop}].color`);
  let seed = 12345;
  const next = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff);
  const alphabet = 'abXY09_-. \n\u00e9[]effctsolrpmnuiaghd'.split('');
  const pieces = [
    'effects.',
    'fill.parameters.',
    'strokePaint.parameters.',
    'offset',
    'X',
    'Y',
    'blur',
    '.color',
  ];
  for (let i = 0; i < 4000; i++) {
    let text = pieces[next() % pieces.length]!;
    for (let j = next() % 6; j > 0; j--)
      text += next() % 3 ? alphabet[next() % alphabet.length]! : pieces[next() % pieces.length]!;
    out.push(text);
  }
  return out;
}

it('accepts and rejects exactly the strings the original token target pattern did', () => {
  const samples = corpus();
  let accepted = 0;
  for (const sample of samples) {
    const expected = ORIGINAL.test(sample);
    if (expected) accepted++;
    expect(designTokenTargetPropertySchema.safeParse(sample).success, JSON.stringify(sample)).toBe(
      expected,
    );
  }
  expect(accepted).toBeGreaterThan(40);
  expect(samples.length - accepted).toBeGreaterThan(1000);
});
