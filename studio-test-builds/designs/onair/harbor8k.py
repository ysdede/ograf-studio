"""Harbor Desk 8K: python harbor8k.py <design-workspaces folder>

Doubles harbor-desk-4k.ogs to 7680 x 4320 with the same type and layout, moves it to a steel-blue and copper palette, and
keeps shaders on small areas: the program picture at half resolution, the Breaking tab, the headline and the crawling text
of the Breaking and Weather tickers. Everything else is a solid colour or a native gradient.
"""
import base64, json, math, os, re, sys, urllib.parse, uuid

ROOT = sys.argv[1]; HERE = os.path.dirname(os.path.abspath(__file__))
INK, STEEL, MIST, PAPER, COPPER = '#17222D', '#2B587F', '#A9BDCF', '#F1F0EC', '#D39C68'
COAST, SEREIN = 'coast-continuity-12-20261202/native', 'serein-live-chroma-20261203/native'
def vec(h, k=1.0): return ', '.join(f'{int(h[i:i + 2], 16) / 255 * k:.4f}' for i in (1, 3, 5))
def fill_of(path, layer):
    c = json.load(open(os.path.join(ROOT, path), encoding='utf8'))['compositions'][0]
    return next(l for l in c['layers'] if l['name'] == layer)['element']['fill']
def shader(name, source, scale=1): return {'type': 'shader', 'name': name, 'fragmentSource': source, 'speed': 1, 'resolutionScale': scale, 'parameters': {}}
def sub(pattern, new, text):
    text, n = re.subn(pattern, lambda m: new, text); assert n == 1, (pattern, n); return text

# Colour: green-blue hues become steel blue and brass becomes copper, at the same lightness.
def recolour(h):
    r, g, b = (((v / 255 + .055) / 1.055) ** 2.4 if v > 10 else v / 255 / 12.92 for v in (int(h[i:i + 2], 16) for i in (1, 3, 5)))
    l, m, s = (x ** (1 / 3) for x in (.4122214708 * r + .5363325363 * g + .0514459929 * b, .2119034982 * r + .6806995451 * g + .1073969566 * b, .0883024619 * r + .2817188376 * g + .6299787005 * b))
    L, A, B = .2104542553 * l + .793617785 * m - .0040720468 * s, 1.9779984951 * l - 2.428592205 * m + .4505937099 * s, .0259040371 * l + .7827717662 * m - .808675766 * s
    C, H = math.hypot(A, B), math.degrees(math.atan2(B, A)) % 360
    if C < .012 or H < 40 or H > 320: return h
    if H > 120: H, C = 248, max(C, .018) * 1.2
    else: H, C = H - 16, C * 1.08
    if L > .93: return PAPER
    A, B = C * math.cos(math.radians(H)), C * math.sin(math.radians(H))
    l, m, s = ((L + x * A + y * B) ** 3 for x, y in ((.3963377774, .2158037573), (-.1055613458, -.0638541728), (-.0894841775, -1.291485548)))
    rgb = (4.0767416621 * l - 3.3077115913 * m + .2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - .3413193965 * s, -.0041960863 * l - .7034186147 * m + 1.707614701 * s)
    return '#' + ''.join(f'{round(255 * min(1, max(0, 1.055 * v ** (1 / 2.4) - .055 if v > .0031308 else 12.92 * v))):02X}' for v in rgb)

PX = {'x', 'y', 'width', 'height', 'fontSize', 'minFontSize', 'letterSpacing', 'baselineShift', 'strokeWidth', 'gap', 'speedPixelsPerSecond', 'entryFade', 'exitFade', 'distance',
      'blur', 'dropShadowBlur', 'dropShadowOffsetX', 'dropShadowOffsetY', 'minWidth', 'maxWidth', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'}
def double(o):
    for k, v in (o.items() if isinstance(o, dict) else enumerate(o)):
        if k == 'animationTracks':
            for name, keys in v.items():
                if name in PX:
                    for key in keys: key['value'] *= 2
        elif isinstance(v, (dict, list)): double(v)
        elif k in PX and isinstance(v, (int, float)) and not isinstance(v, bool): o[k] = v * 2

def place(layer, **box):
    for k in layer['keyframes']: k['transform'].update(box)
    for name, value in box.items():
        for k in layer['animationTracks'][name]: k['value'] = value

def gradient(top, bottom): return {'type': 'linear', 'angle': 180, 'stops': [{'color': top, 'offset': 0, 'opacity': 1}, {'color': bottom, 'offset': 1, 'opacity': 1}]}

def streak(period, tint):
    """Light that runs along the letters in reading order: a sharp front with a long smeared tail, as a moving lamp leaves."""
    return shader('Harbor / light trail', f'''float lane(float n) {{ return fract(sin(n * 91.345 + 7.13) * 43758.5453); }}
void mainImage(out vec4 outputColor, in vec2 pixel) {{
  float h = iResolution.y;
  float x = pixel.x / h, span = iResolution.x / h, tail = 5.0;
  float y = pixel.y / h * 26.0, cell = floor(y), f = smoothstep(0.0, 1.0, fract(y));
  float ragged = mix(lane(cell), lane(cell + 1.0), f);
  float front = fract(iTime / {period:.2f}) * (span + tail * 1.6) - 0.3;
  float behind = front - x + 0.35 * (ragged - 0.5);
  float light = smoothstep(0.0, 0.10, behind) * exp(-max(behind, 0.0) / (tail * mix(0.18, 0.42, ragged)));
  vec3 color = mix(vec3({vec(PAPER)}), vec3({vec(tint)}), clamp(light * 1.15, 0.0, 1.0));
  outputColor = vec4(color, 1.0);
}}''')

def water():
    """Coast Continuity 'tidal caustic', held in its middle and moving slowly."""
    src = fill_of(f'{COAST}/tidal-caustic/tidal-caustic.ogs', 'Surface')['fragmentSource']; src = src[:src.index('#pragma ograf programFrame')]
    return shader('Coast Continuity / tidal caustic', src + f'''void mainImage(out vec4 outputColor, in vec2 pixel) {{
  vec2 p = vec2(pixel.x, iResolution.y - pixel.y) / iResolution.xy;
  float t = 0.50 + 0.16 * sin(iTime * 0.30);
  float focus = 0.60 + 0.14 * sin(iTime * 0.21);
  Sample image = scene(styleIndex, p, t, focus, 1.0, 0.51006711, vec3({vec(INK)}), vec3({vec(STEEL, 0.72)}), vec3({vec(STEEL, 1.25)}), vec3({vec(MIST)}), vec3({vec(PAPER)}));
  outputColor = vec4(image.color, 1.0);
}}''', 0.5)

p = json.load(open(os.path.join(HERE, 'harbor-desk-4k.ogs'), encoding='utf8')); c = p['compositions'][0]; L = c['layers']
double(L); c.update(width=c['width'] * 2, height=c['height'] * 2, name='Harbor Desk 8K')
p.update(id='project-' + str(uuid.uuid5(uuid.NAMESPACE_URL, 'harbor-desk-8k')), name='Harbor Desk 8K', description='Fictional opening-day broadcast at 7680 x 4320 with a keyed program window, seven crawls and shader-filled crawling text.')
name = lambda text: next(l for l in L if text in l['name'])

def solid(fill):
    """The resting colour of a satin bed, between its two ends."""
    a, b = [[float(x) for x in m.split(',')] for m in re.findall(r'vec3\(([0-9., ]+)\)', fill['fragmentSource'])[-2:]]
    return '#' + ''.join(f'{round(255 * (x * .62 + y * .38)):02X}' for x, y in zip(a, b))
for l in L:
    f = l['element'].get('fill')
    if isinstance(f, dict) and 'rolling satin' in f['name']: l['element']['fill'] = solid(f)
name('Masthead · satin')['element']['fill'] = STEEL; name('Masthead')
next(l for l in L if l['name'] == 'Masthead')['element']['fill'] = PAPER
for l in L:
    f = l['element'].get('fill')
    if isinstance(f, dict) and ('signal enamel' in f['name'] or 'headline fill' in f['name']):
        hexed = lambda m: 'vec3(' + vec(recolour('#' + ''.join(f'{round(float(x) * 255):02X}' for x in m[1].split(',')))) + ')'
        f['fragmentSource'] = re.sub(r'vec3\((\s*[0-9.]+\s*,\s*[0-9.]+\s*,\s*[0-9.]+\s*)\)', hexed, f['fragmentSource'])
PANELS = (('headline plate', '#1D3850', '#14222F'), ('Crossing guide', '#2A5377', '#1D3B57'))
for ticker, period, tint in (('Breaking · native crawl', 3.6, COPPER), ('Weather · native crawl', 5.2, '#7FB2DC')):
    for item in name(ticker)['element']['items']:
        if item['element']['type'] == 'text': item['element']['fill'] = streak(period, tint)

# The program picture is a true 16:9 opening between the panels. The wall is only the caption strip below it, so hiding the
# picture leaves a clean key with nothing drawn behind it.
picture, wall = name('Program stand-in'), name('Studio wall')
place(picture, x=2512, y=846, width=3408, height=1917); picture['element']['fill'] = water()
place(wall, x=2512, y=2763, width=3408, height=205); wall['name'] = 'Program caption · bed'; wall['element']['fill'] = '#16292E'

name('Wire · identifier')['element']['fill'] = name('Wire · identifier')['element']['color'] = '#D6E2DA'
mark = next(a for a in c['assets'] if a['name'] == 'Wire separator')
for k, v in mark.items():
    if isinstance(v, str) and v.startswith('data:image/svg+xml'):
        head, body = v.split(',', 1); b64 = head.endswith(';base64')
        svg = base64.b64decode(body).decode() if b64 else urllib.parse.unquote(body)
        svg, n = re.subn(r'#[0-9A-Fa-f]{6}', lambda m: COPPER, svg); assert n, 'no colour in the mark'
        mark[k] = head + ',' + (base64.b64encode(svg.encode()).decode() if b64 else urllib.parse.quote(svg))
text = re.sub(r'#[0-9A-Fa-f]{6}(?=")', lambda m: recolour(m[0].upper()), json.dumps(p, ensure_ascii=False)); p = json.loads(text)
L = p['compositions'][0]['layers']
for key, top, bottom in PANELS: next(l for l in L if key in l['name'])['element']['fill'] = gradient(top, bottom)
n = [l['name'] for l in L if isinstance(l['element'].get('fill'), dict) and l['element']['fill']['type'] == 'shader']
n += [l['name'] + ' text' for l in L if l['element']['type'] == 'ticker' and any(isinstance(i['element'].get('fill'), dict) for i in l['element']['items'])]; assert len(n) == 6, n
json.dump(p, open(os.path.join(HERE, 'harbor-desk-8k.ogs'), 'w', encoding='utf8'), ensure_ascii=False)
print(len(L), 'layers;', len(n), 'shaders:', n)
