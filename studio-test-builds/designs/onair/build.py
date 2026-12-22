"""Builds the on-air benchmark projects from finished designs. usage: python build.py <design-workspaces dir>"""
import copy, json, os, re, sys, uuid
SRC = sys.argv[1]
OUT = os.path.dirname(os.path.abspath(__file__))
R = 'relay-editions-ii-20261203/delivery/'
X = 'crossfeed-18-headless-20261203/native/'
uid = lambda name: str(uuid.uuid5(uuid.NAMESPACE_URL, 'ograf-onair/' + name))

def load(rel):
    d = os.path.join(SRC, rel)
    f = [n for n in os.listdir(d) if n.endswith('.ogs')][0]
    return json.load(open(os.path.join(d, f), encoding='utf8'))

def swap(o, m):
    if isinstance(o, str): return m.get(o, o)
    if isinstance(o, list): return [swap(v, m) for v in o]
    if isinstance(o, dict): return {k: swap(v, m) for k, v in o.items()}
    return o

def shift(layer, dx, dy):
    for k in layer['keyframes']: k['transform']['x'] += dx; k['transform']['y'] += dy
    for axis, d in (('x', dx), ('y', dy)):
        for k in layer['animationTracks'].get(axis, []): k['value'] += d

def frames(c):
    n = [t['durationFrames'] for t in c['transitions']]
    return [0, n[0], n[0] + n[1]]

def retime(layer, src, dst):
    """Moves every key from the source design's in and out timing to the target's."""
    def at(f):
        i = 0 if f <= src[1] else 1
        return round(dst[i] + (f - src[i]) * (dst[i + 1] - dst[i]) / (src[i + 1] - src[i]))
    for k in layer['keyframes']: k['frame'] = at(k['frame'])
    for track in layer['animationTracks'].values():
        for k in track: k['frame'] = at(k['frame'])

def merge(base, other, prefix, dx=0, dy=0, only=None):
    """Adds the layers of another design. With only, adds that one layer at the bottom. Layers follow the base timing."""
    a, b = base['compositions'][0], copy.deepcopy(other['compositions'][0])
    m = {k['id']: next(q['id'] for q in a['keyframes'] if q['role'] == k['role']) for k in b['keyframes']}
    if only:
        b['layers'] = [l for l in b['layers'] if l['name'] == only]
        used = json.dumps(b['layers'])
        b['dataFields'] = [f for f in b['dataFields'] if f['id'] in used]; b['assets'] = [s for s in b['assets'] if s['id'] in used]
    if frames(a) != frames(b):
        for l in b['layers']: retime(l, frames(b), frames(a))
    for s in b['assets']:
        same = next((q for q in a['assets'] if q['dataUri'] == s['dataUri']), None)
        if same: m[s['id']] = same['id']
        else:
            if any(q['packagePath'] == s['packagePath'] for q in a['assets']):
                head, tail = os.path.split(s['packagePath']); s['packagePath'] = f'{head}/{prefix}-{tail}'; s['name'] = f"{prefix}-{s['name']}"
            a['assets'].append(s)
    for f in b['dataFields']: f['key'] = prefix + '_' + f['key']; f['label'] = prefix.capitalize() + ': ' + f['label']
    for l in b['layers']: shift(l, dx, dy); l['name'] = prefix + ' ' + l['name']
    layers = swap(b['layers'], m)
    a['layers'] = layers + a['layers'] if only else a['layers'] + layers
    a['dataFields'] += swap(b['dataFields'], m)

def plain(p, colors):
    """The same design with solid fills instead of shaders."""
    c = p['compositions'][0]; gone = set()
    for l in c['layers']:
        fill = l['element'].get('fill')
        if not (isinstance(fill, dict) and fill.get('type') == 'shader'): continue
        l['element']['fill'] = next(v for k, v in colors if re.search(k, l['name']))
        gone |= {b['fieldId'] for b in l['bindings'] if b['targetProperty'].startswith('fill.parameters')}
        l['bindings'] = [b for b in l['bindings'] if not b['targetProperty'].startswith('fill.parameters')]
        l['visualRules'] = [r for r in l['visualRules'] if not any(a.get('targetProperty', '').startswith('fill.') for a in r['actions'])]
        l['animationTracks'] = {k: v for k, v in l['animationTracks'].items() if not k.startswith('fill.')}
    c['dataFields'] = [f for f in c['dataFields'] if f['id'] not in gone]

def save(p, key, title):
    c = p['compositions'][0]
    p.update(id='project-' + uid(key), name=title, description='', authoringPrompts=[]); c['name'] = title
    json.dump(p, open(os.path.join(OUT, key + '.ogs'), 'w', encoding='utf8'), ensure_ascii=False)
    n = sum(isinstance(l['element'].get('fill'), dict) and l['element']['fill'].get('type') == 'shader' for l in c['layers'])
    print(key, len(c['layers']), 'layers', n, 'shaders')

def words(p, m):
    c = p['compositions'][0]
    for l in c['layers']:
        if l['element'].get('content') in m: l['element']['content'] = m[l['element']['content']]
    for f in c['dataFields']:
        if isinstance(f['defaultValue'], str) and f['defaultValue'] in m: f['defaultValue'] = m[f['defaultValue']]

A = 'airplay-24-tv-20261202/native/'
C = 'coast-station-12-shaders-20261203/native/'
W = 'serein-live-chroma-20261203/native/'

def news():
    p = load(C + 'national-desk-key'); merge(p, load(W + 'prism-clean'), 'wall', only='Material')
    merge(p, load(A + 'story-key'), 'box', dy=-70); return p

save(news(), 'news-desk', 'News desk')
p = news(); plain(p, [('wall', '#1B2A55'), ('Surface', '#101C3A'), ('.', '#F5F5EB')]); save(p, 'news-desk-plain', 'News desk, solid fills')
p = load(X + 'na04-official-review'); merge(p, load(X + 'na02-back-in-play'), 'wall', only='Surface'); merge(p, load(X + 'na05-around-the-league'), 'ribbon', dy=-770); save(p, 'hockey-night', 'Hockey night')
p = load(A + 'forecast'); merge(p, load(W + 'pelagic-clean'), 'wall', only='Material'); words(p, {'New York City': 'London', '68°': '14°', '71°': '16°', '66°': '13°'}); save(p, 'weather-strip', 'Weather strip')
save(load(X + 'na03-saturday-faceoff'), 'match-card', 'Match card')
save(load(A + 'event-standby'), 'event-standby', 'Event standby')

SWEEP = '''// Station colour with a light sweep that crosses the plate.
void mainImage(out vec4 color, in vec2 pixel) {
  vec2 uv = pixel / iResolution.xy;
  vec3 tint = vec3(%s);
  float at = fract(iTime * %s) * 1.9 - 0.45;
  float band = smoothstep(0.22, 0.0, abs(uv.x + uv.y * 0.3 - at));
  color = vec4(tint * (0.8 + 0.2 * uv.y) + band * 0.4, 1.0);
}'''
ROWS = [  # label, y, leaves towards, label colour, window, text, pixels per second
    ('BREAKING', 54, -110, '#D81E2C', '#0B1F3A', '#FFFFFF', 230),
    ('SPORT', 128, -110, '#0E9F4E', '#F2F4F7', '#10151C', 150),
    ('WORLD', 818, 1120, '#1565D8', '#0B1F3A', '#FFFFFF', 190),
    ('WEATHER', 892, 1120, '#0B8F9C', '#F2F4F7', '#10151C', 120),
    ('MARKETS', 966, 1120, '#E11D2E', '#101418', '#FFFFFF', 270),
]

def tickers():
    """Five stacked tickers over a dimmed shader wall. The ticker row comes from the d1 design, built with Studio's own tools."""
    p = json.load(open(os.path.join(OUT, '..', 'd1-lowerthird-ticker-B.ogs'), encoding='utf8')); c = p['compositions'][0]
    row = [l for l in c['layers'] if l['name'].startswith('TK')]; last = c['transitions'][0]['durationFrames'] + c['transitions'][1]['durationFrames']
    c['layers'] = []; c['functions'] = []; c['dataFields'] = [f for f in c['dataFields'] if f['key'].startswith('ticker_')]
    tag = 'recipe-964e0ea2-8096-48d7-a8bb-bdc098bac7ca'
    for n, (label, y, leave, hue, window, ink, speed) in enumerate(ROWS):
        keep = n == len(ROWS) - 1
        group = row if keep else json.loads(json.dumps(row).replace('asset-' + tag, 'ASSET').replace(tag, f'row{n}-{tag[7:]}').replace('ASSET', 'asset-' + tag))
        hold = group[0]['keyframes'][-2]['transform']['y']
        for l in group:
            for k in l['keyframes']: k['transform']['y'] += (leave - 1120 if k['frame'] == last else y - hold)
            for k in l['animationTracks'].get('y', []): k['value'] += (leave - 1120 if k['frame'] == last else y - hold)
            e = l['element']; l['name'] = l['name'].replace('TK', label.capitalize())
            if not keep: l['bindings'] = []
            if l['name'].endswith('Window'): e['fill'] = window
            if l['name'].endswith('Label Plate'):
                rgb = ', '.join(f'{int(hue[i:i + 2], 16) / 255:.3f}' for i in (1, 3, 5))
                e['fill'] = {'type': 'shader', 'name': 'Plate sweep', 'fragmentSource': SWEEP % (rgb, f'{0.22 + 0.06 * n:.2f}'), 'speed': 1, 'resolutionScale': 1, 'parameters': {}}
                l['animationTracks'] = {k: v for k, v in l['animationTracks'].items() if not k.startswith('fill.')}
            if l['name'].endswith('Label'): e['content'] = label
            if e['type'] == 'ticker':
                e['speedPixelsPerSecond'] = speed; e['items'] = e['items'][n * 10:] + e['items'][:n * 10]
                for item in e['items']:
                    if item['element']['type'] == 'text': item['element'].update(color=ink, fill=ink)
        c['layers'] += group
    for f in c['dataFields']:
        if f['key'] == 'ticker_label': f['defaultValue'] = 'MARKETS'
    merge(p, load(W + 'ribbon-clean'), 'wall', only='Material')
    wall = c['layers'][0]
    for k in wall['keyframes']: k['transform']['opacity'] *= 0.45
    for k in wall['animationTracks'].get('opacity', []): k['value'] *= 0.45
    return p

save(tickers(), 'ticker-wall', 'Ticker wall')

SHIMMER = '''// Two station colours with moving diagonal light.
void mainImage(out vec4 color, in vec2 pixel) {
  vec2 uv = pixel / iResolution.xy;
  vec3 a = vec3(%s);
  vec3 b = vec3(%s);
  float wave = 0.5 + 0.5 * sin(uv.x * 9.0 - uv.y * 5.0 + iTime * %s);
  float flare = pow(0.5 + 0.5 * sin(uv.x * 3.0 + iTime * 1.7), 12.0);
  color = vec4(mix(a, b, wave) + flare * %s, 1.0);
}'''

def rgb(h): return ', '.join(f'{int(h[i:i + 2], 16) / 255:.3f}' for i in (1, 3, 5))
def glow(a, b, rate, flare='0.45'): return {'type': 'shader', 'name': 'Shimmer', 'fragmentSource': SHIMMER % (rgb(a), rgb(b), rate, flare), 'speed': 1, 'resolutionScale': 1, 'parameters': {}}

def blend(a, b, angle=90): return {'type': 'linear', 'angle': angle, 'stops': [{'offset': 0, 'color': a, 'opacity': 1}, {'offset': 1, 'color': b, 'opacity': 1}]}

def put(l, x, y, w, h, last, alpha=1):
    """Hold a layer at one place: hidden on the first and last frame."""
    box = {'x': x, 'y': y, 'width': w, 'height': h}
    for k in l['keyframes']: k['transform'].update(box, opacity=0 if k['frame'] in (0, last) else alpha)
    for name, keys in l['animationTracks'].items():
        for k in keys:
            if name in box: k['value'] = box[name]
            if name == 'opacity': k['value'] = 0 if k['frame'] in (0, last) else alpha
    l['animationTracks'] = {k: v for k, v in l['animationTracks'].items() if not k.startswith('fill.')}

STORM = [  # label, y, label colours, window colours, text, pixels per second, direction
    ('BREAKING', 0, '#A3202E', '#B06A1E', '#FFE600', '#FF7A00', '#14002B', 520, 'left'),
    ('LIVE', 150, '#1D4E89', '#1F7F8C', '#3A00B8', '#C800FF', '#FFFFFF', 340, 'right'),
    ('ELECTION', 1560, '#7A2E6B', '#A8502F', '#0B0B8F', '#0066FF', '#FFFFFF', 420, 'left'),
    ('SPORT', 1710, '#1F6B47', '#6F7F2A', '#FFFFFF', '#D6FFE9', '#06301A', 300, 'right'),
    ('MARKETS', 1860, '#A67A1C', '#9A3B22', '#B00020', '#FF0033', '#FFFFFF', 600, 'left'),
    ('WEATHER', 2010, '#1B7285', '#2A5596', '#FFE600', '#FFB300', '#14002B', 380, 'left'),
]
TILES = [('EXCLUSIVE', '#A3202E', '#B06A1E'), ('118 / 240', '#1D4E89', '#1F7F8C'), ('LIVE COUNT', '#1F6B47', '#6F7F2A'), ('INDEX +0.8%', '#7A2E6B', '#A8502F'), ('CITY 14°', '#A67A1C', '#9A3B22')]

def storm():
    """3840 x 2160: six full-width tickers, a side band of tiles and a headline slab over a vivid wall, all saturated."""
    p = json.load(open(os.path.join(OUT, '..', 'd1-lowerthird-ticker-B.ogs'), encoding='utf8')); c = p['compositions'][0]
    row = [l for l in c['layers'] if l['name'].startswith('TK')]; last = sum(t['durationFrames'] for t in c['transitions'])
    c.update(width=3840, height=2160, layers=[], functions=[]); c['dataFields'] = [f for f in c['dataFields'] if f['key'].startswith('ticker_')]
    tag = 'recipe-964e0ea2-8096-48d7-a8bb-bdc098bac7ca'
    def copy(n): return json.loads(json.dumps(row).replace('asset-' + tag, 'ASSET').replace(tag, f'{n}-{tag[7:]}').replace('ASSET', 'asset-' + tag))
    def plate(src, name, fill, x, y, w, h, alpha=1):
        l = src; l.update(name=name, parentId=None, groupId=None, bindings=[], clipChildren=False); l['element']['fill'] = fill; put(l, x, y, w, h, last, alpha); return l
    def text(src, name, content, size, ink, x, y, w, h):
        l = src; l.update(name=name, parentId=None, groupId=None, bindings=[]); l['element'].update(content=content, fontSize=size, minFontSize=size // 2, color=ink, fill=ink, fontWeight=800); put(l, x, y, w, h, last); return l
    for n, (label, y, la, lb, wa, wb, ink, speed, way) in enumerate(STORM):
        keep = n == len(STORM) - 1; win, pl, lab, tk = row if keep else copy(f'row{n}')
        if not keep:
            for l in (win, pl, lab, tk): l['bindings'] = []
        for l in (win, pl, lab, tk): l['name'] = l['name'].replace('TK', label.capitalize())
        win['element'].update(fill=blend(wa, wb), strokeWidth=0); put(win, 0, y, 3840, 150, last)
        pl['element']['fill'] = glow(la, lb, f'{3 + n * 0.5:.1f}', '0.12'); put(pl, 0, y, 520, 150, last)
        lab['element'].update(content=label, fontSize=84, minFontSize=40, fontWeight=800); put(lab, 20, y + 10, 480, 130, last)
        e = tk['element']; e.update(speedPixelsPerSecond=speed, gap=110, direction=way, entryFade=60, exitFade=60); e['items'] = e['items'][n * 8:] + e['items'][:n * 8]
        for item in e['items']:
            if 'height' in item: item.update(width=64, height=64)
            else: item['width'] = round(item['width'] * 2.35); item['element'].update(color=ink, fill=ink, fontSize=72, minFontSize=48, fontWeight=700)
        put(tk, 540, y + 14, 3280, 122, last); c['layers'] += [win, pl, lab, tk]
    for f in c['dataFields']:
        if f['key'] == 'ticker_label': f['defaultValue'] = 'WEATHER'
    extra = []
    _, pl, lab, _ = copy('side'); extra.append(plate(pl, 'Side band', glow('#1A1D3A', '#3A2A5E', '0.8', '0.06'), 0, 300, 760, 1260))
    for n, (words, a, b) in enumerate(TILES):
        _, pl, lab, _ = copy(f'tile{n}'); y = 330 + n * 244
        extra += [plate(pl, f'Tile {n + 1}', glow(a, b, f'{2 + n * 0.7:.1f}', '0.12') if n % 2 == 0 and n < 4 else blend(a, b, 135), 30, y, 700, 220), text(lab, f'Tile {n + 1} text', words, 104, '#FFFFFF', 50, y + 20, 660, 180)]
    _, pl, lab, _ = copy('slab'); _, _, sub, _ = copy('slabsub')
    extra += [plate(pl, 'Headline slab', glow('#FF0033', '#FFD400', '4.0'), 800, 1250, 3040, 310),
              text(lab, 'Headline', 'ELECTION NIGHT: RESULTS LIVE', 190, '#FFFFFF', 850, 1262, 2940, 190),
              text(sub, 'Headline sub', 'All 240 seats  •  Turnout 67.4%  •  First leads within the hour', 76, '#14002B', 850, 1452, 2940, 96)]
    _, pl, lab, _ = copy('bug'); extra += [plate(pl, 'Channel bug', glow('#0033FF', '#00E5FF', '2.5'), 3280, 330, 530, 200), text(lab, 'Channel bug text', 'NEWS LIVE', 96, '#FFFFFF', 3290, 345, 510, 170)]
    c['layers'] += extra
    merge(p, load(W + 'prism-clean'), 'wall', only='Material')
    wall = c['layers'][0]
    for k in wall['keyframes']: k['transform'].update(width=3840, height=2160)
    for name in ('width', 'height'):
        for k in wall['animationTracks'].get(name, []): k['value'] *= 2
    return p

save(storm(), 'ticker-storm-4k', 'Ticker storm 4K')
