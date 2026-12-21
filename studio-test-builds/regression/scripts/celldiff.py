"""Per-cell pixel diff of tpcheck screenshots. usage: python celldiff.py <dir> <build> <reference> [<build> <reference> ...]"""
import json, sys
import numpy as np
from PIL import Image

NAMES = ['c01-linear', 'c02-stroke', 'c03-fade', 'c04-typewriter', 'c05-rise', 'c06-radial', 'c07-conic', 'c08-count',
         'c09-roll', 'c10-opacity', 'c11-glow', 'c12-shaderfx', 'c13-serif', 'c14-rtl(no path)', 'c15-data', 'c16-rotated']
TIMES = ['in1-3000', 'in1-5000', 'in1-7000', 'in1-9000', 'in1-11000', 'in1-13000', 'in2-3000', 'in2-7000']
d = sys.argv[1]
pairs = list(zip(sys.argv[2::2], sys.argv[3::2]))
load = lambda b, t: np.asarray(Image.open(f'{d}/{b}-{t}.png').convert('RGB')).astype(int)
for b, ref in pairs:
    print(f'--- {b} vs {ref}: pixels whose largest channel differs by more than 60')
    for i in range(16):
        x = 20 + (i % 4) * 475; y = 10 + (i // 4) * 265; row = []
        for t in TIMES:
            m = np.abs(load(b, t) - load(ref, t)).max(axis=2) > 60
            row.append(int(m[max(0, y - 20):y + 250, max(0, x - 20):x + 470].sum()))
        print('%-18s' % NAMES[i] + ' '.join('%6d' % v for v in row))
r = json.load(open(f'{d}/report.json'))
for b, rec in r.items():
    worst = {}
    for t, dump in rec['dumps'].items():
        for c, x in dump.items():
            w = worst.setdefault(c, {'svgs': set(), 'css': set(), 'will': 0, 'stale': 0, 'multi': 0, 'rect': 0})
            w['svgs'].add(x['svgs']); w['css'].add(x['bgClip']); w['will'] = max(w['will'], x['willChange'])
            w['stale'] = max(w['stale'], x['staleSvg']); w['multi'] = max(w['multi'], x['multiSvg']); w['rect'] = max(w['rect'], x.get('rectDelta', 0))
    print(f'=== {b} problems={len(rec["problems"])}')
    for c, w in sorted(worst.items(), key=lambda k: int(k[0])):
        print(f'  layer {c}: svgs {sorted(w["svgs"])} css {sorted(w["css"])} willChange<= {w["will"]} stale<= {w["stale"]} multi<= {w["multi"]} rectDelta<= {w["rect"]}')
