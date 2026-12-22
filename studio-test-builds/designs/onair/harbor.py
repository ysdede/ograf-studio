"""Harbor Desk 4K with library shaders: python harbor.py <design-workspaces folder>

Keeps the layout, palette and tickers of harbor-kit/studio/Harbor_Desk_4K.ogs. Puts a Coast Continuity scene in the
program window as a stand-in picture, Serein Live materials on the two side panels, and a clearer sweep on the ticker beds.
"""
import base64, json, os, re, sys

ROOT = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__))
INK, PETROL, MIST, PAPER, BRASS = '#102025', '#245358', '#A4BBB5', '#F0EEE5', '#C9A870'
def vec(h, k=1.0): return ', '.join(f'{int(h[i:i + 2], 16) / 255 * k:.4f}' for i in (1, 3, 5))
def fill_of(path, layer):
    c = json.load(open(os.path.join(ROOT, path), encoding='utf8'))['compositions'][0]
    return next(l for l in c['layers'] if l['name'] == layer)['element']['fill']
def shader(name, source, scale=1): return {'type': 'shader', 'name': name, 'fragmentSource': source, 'speed': 1, 'resolutionScale': scale, 'parameters': {}}

def material(key, base, light, accent, speed):
    """A Serein Live material with its colours and speed fixed in the source."""
    src = fill_of(f'serein-live-chroma-20261203/native/{key}-clean/{key}-clean.ogs', 'Material')['fragmentSource']
    for name, value in (('baseColor', base), ('lightColor', light), ('accentColor', accent)):
        src, n = re.subn(r'#pragma ograf %s color\s*\n[^\n]*' % name, f'const vec3 {name} = vec3({value});', src); assert n == 1, name
    for name, value in (('motionSpeed', speed), ('phaseOffset', '0.0')):
        src, n = re.subn(r'#pragma ograf %s slider[^\n]*\n[^\n]*' % name, f'const float {name} = {value};', src); assert n == 1, name
    return shader(f'Serein Live / {key}', src)

def window():
    """Coast Continuity 'banked tunnel', held in its middle and breathing slowly, in the Harbor palette."""
    src = fill_of('coast-continuity-12-20261202/native/banked-tunnel/banked-tunnel.ogs', 'Surface')['fragmentSource']
    src = src[:src.index('#pragma ograf programFrame')]
    src, n = re.subn(r'#pragma ograf styleIndex[^\n]*\n[^\n]*\n', '', src); assert n == 1
    src += f'''void mainImage(out vec4 outputColor, in vec2 pixel) {{
  vec2 p = vec2(pixel.x, iResolution.y - pixel.y) / iResolution.xy;
  float t = 0.51 + 0.11 * sin(iTime * 0.35);
  float focus = 0.62 + 0.16 * sin(iTime * 0.23);
  Sample image = scene(0, p, t, focus, 1.0, 0.4957, vec3({vec(INK)}), vec3({vec(PETROL)}), vec3({vec(BRASS, 0.9)}), vec3({vec(MIST)}), vec3({vec(PAPER)}));
  outputColor = vec4(image.color, 1.0);
}}'''
    return shader('Coast Continuity / banked tunnel', src, 0.75)

p = json.load(open(os.path.join(HERE, 'harbor-kit/studio/Harbor_Desk_4K.ogs'), encoding='utf8')); c = p['compositions'][0]; L = c['layers']
by = lambda text: next(l for l in L if text in l['name'])
by('headline plate')['element']['fill'] = material('meridian', vec(INK, 0.8), vec(PETROL, 0.95), vec(BRASS, 0.55), '0.6')
by('Crossing guide')['element']['fill'] = material('estuario', vec(INK, 0.95), vec(PETROL, 1.1), vec(MIST, 0.6), '0.5')
by('Program header')['element']['fill'] = '#16292E'
for l in L:
    f = l['element'].get('fill')
    if isinstance(f, dict) and f.get('type') == 'shader' and 'rolling satin' in f.get('name', ''):
        s, n = re.subn(r'([0-9.]+)\*sweep', lambda m: f'{float(m[1]) * 2.3:.2f}*sweep', f['fragmentSource']); assert n == 1, f['name']
        s, n = re.subn(r'iTime\*([0-9.]+)', lambda m: f'iTime*{float(m[1]) * 2.6:.3f}', s, count=1); assert n == 1, f['name']
        f['fragmentSource'] = s
def lettering(style, sheen):
    """Coast Continuity 'Headline fill': paper letters with a moving sheen (style 2) or a slow wave (style 1)."""
    src = fill_of('coast-continuity-12-20261202/native/banked-tunnel/banked-tunnel.ogs', 'Title')['fragmentSource']
    src, n = re.subn(r'#pragma ograf styleIndex[^\n]*\nconst int styleIndex = \d+;', f'const int styleIndex = {style};', src); assert n == 1
    src, n = re.subn(r'mix\(vec3\([^)]*\),vec3\([^)]*\),amount\)', f'mix(vec3({vec(PAPER)}),vec3({vec(sheen)}),amount)', src); assert n == 1
    return shader('Coast Continuity / headline fill', src)

for name, style, sheen in (('Headline · lead', 2, BRASS), ('Headline · close', 2, BRASS), ('Masthead', 1, MIST)):
    text = next(l for l in L if l['name'] == name and l['element']['type'] == 'text'); text['element']['fill'] = lettering(style, sheen)
# A crawl must bring the start of each sentence in first: Latin, Greek, Cyrillic and CJK move left, Arabic moves right.
for l in L:
    if l['element']['type'] == 'ticker':
        l['element']['direction'] = 'right' if l['element']['textDirection'] == 'rtl' else 'left'

# Six headlines in German, Dutch and Chinese. Their widths come from the fonts, so the gaps stay even.
from io import BytesIO
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib.instancer import instantiateVariableFont
HEADLINES = {'Breaking': ('de-DE', 'Beide Brückenzufahrten sind frei'), 'Wire': ('nl-NL', 'Ochtendboten varen volgens schema'),
             'Transit': ('zh-CN', '滨江步道入口已开放'), 'Sport': ('de-DE', 'Ruderer bereiten sich auf das Finale vor'),
             'Markets': ('nl-NL', 'Vraag naar opslagruimte neemt toe'), 'Weather': ('zh-CN', '沿海预计有微风')}
asset = lambda n: next(a for a in c['assets'] if a['name'] == n)
def font_of(a): return TTFont(BytesIO(base64.b64decode(a['dataUri'].split(',', 1)[1])))
roman = instantiateVariableFont(font_of(asset('Roboto Condensed Variable')), {'wght': 700})
chinese = TTFont(os.path.join(HERE, 'fonts/NotoSansCJKSC-Bold.otf')); cut = subset.Subsetter(subset.Options(name_IDs=[1, 2, 4, 6, 13, 14], notdef_outline=True))
cut.populate(text=''.join(t for lang, t in HEADLINES.values() if lang == 'zh-CN')); cut.subset(chinese)
for r in chinese['name'].names:
    if r.nameID in (1, 4, 6): r.string = 'HarborGothicSC' if r.nameID == 6 else 'Harbor Gothic SC'
data = BytesIO(); chinese.save(data); data = data.getvalue()
c['assets'].append({**asset('Harbor Gothic JP Bold'), 'id': 'asset-harbor-font-zh', 'name': 'Harbor Gothic SC Bold', 'dataUri': 'data:font/otf;base64,' + base64.b64encode(data).decode(),
                    'originalFileName': 'harbor-sc.otf', 'byteSize': len(data), 'packagePath': 'assets/fonts/harbor-sc.otf', 'fontFamily': 'Harbor Gothic SC'})
def advance(font, text, size):
    cmap, hmtx = font.getBestCmap(), font['hmtx']; return sum(hmtx[cmap[ord(x)]][0] for x in text) / font['head'].unitsPerEm * size
cyrillic = re.compile('[\u0400-\u052f]')
for l in L:
    if l['element']['type'] != 'ticker': continue
    row = l['name'].split(' · ')[0]
    for item in l['element']['items']:
        e = item['element']
        if e['type'] != 'text': continue
        if cyrillic.search(e['content']):
            lang, words = HEADLINES[row]; zh = lang == 'zh-CN'
            e.update(content=words, language=lang, fontFamily='Roboto Condensed, Harbor Gothic SC' if zh else 'Roboto Condensed')
            item['width'] = round(advance(chinese if zh else roman, words, e['fontSize'])) + 4
assert not cyrillic.search(json.dumps(p, ensure_ascii=False))

wall = L[0]; picture = json.loads(json.dumps(wall)); picture.update(id=wall['id'] + '-program', name='Program stand-in (hide for keyed playout)')
picture['element']['fill'] = window(); box = {'x': 1260, 'y': 423, 'width': 1696, 'height': 954}
for k in picture['keyframes']: k['id'] = k['id'] + '-program' if 'id' in k else None; k['transform'].update(box)
for name, keys in picture['animationTracks'].items():
    for k in keys:
        k['id'] = k['id'] + '-program'
        if name in box: k['value'] = box[name]
picture['bindings'] = []; L.insert(1, picture); c['name'] = 'Harbor Desk 4K'
json.dump(p, open(os.path.join(HERE, 'harbor-desk-4k.ogs'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(L), 'layers', sum(isinstance(l['element'].get('fill'), dict) and l['element']['fill'].get('type') == 'shader' for l in L), 'shaders')
