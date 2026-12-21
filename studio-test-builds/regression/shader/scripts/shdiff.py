import sys,glob,os,numpy as np
from PIL import Image
d,a,b=sys.argv[1:4]
for f in sorted(glob.glob(f'{d}/*-{a}-*.png')):
    g=f.replace(f'-{a}-',f'-{b}-')
    x=np.asarray(Image.open(f).convert('RGB')).astype(int); y=np.asarray(Image.open(g).convert('RGB')).astype(int); q=np.abs(x-y).max(axis=2)
    print(os.path.basename(f), 'max',q.max(),'>4',int((q>4).sum()),'>16',int((q>16).sum()),'>60',int((q>60).sum()))
