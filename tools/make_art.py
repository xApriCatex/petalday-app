"""Builds each picture's files from the museum original: <id>.webp (colour), <id>-ink.webp (pen outline), <id>.json (365 pieces).

Run from research/craft-apps/proto with its scripts on the path:  python ../../../petalday/tools/make_art.py
The pieces are cut by research/craft-apps/proto/c7.py. They are vector outlines in a 1200-long-side space, each with sample points inside it for "how much is coloured".
"""
import json,sys,os
import numpy as np,cv2
from concurrent.futures import ProcessPoolExecutor
from skimage.measure import label
sys.path.insert(0,os.getcwd())
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets','art'); LONG=1200; BIG=2400
def path(m,ox,oy):
    up=cv2.GaussianBlur(cv2.resize(np.pad(m,2).astype(np.float32),None,fx=4,fy=4,interpolation=cv2.INTER_LINEAR),(0,0),2.2)
    cs,_=cv2.findContours((up>.42).astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); d=''
    for c in cs:
        if cv2.contourArea(c)<40: continue
        q=cv2.approxPolyDP(c,1.5,True)[:,0]/4-2+[ox,oy]
        if len(q)>2: d+='M'+'L'.join(f'{x:.1f} {y:.1f}' for x,y in q)+'Z'
    return d
def one(job):
    from c7 import year,GROUND,THR; from b import net; from common2 import fit
    name,f,b,wipe,near,tone=job; cv2.setNumThreads(2); src=cv2.imread(f'../{f}.jpg')[...,::-1]; h,w=src.shape[:2]; src=src[int(b[1]*h):int(b[3]*h),int(b[0]*w):int(b[2]*w)].copy()
    im=fit(src,LONG); v,g,_=year(im,wipe=wipe,near=(GROUND,THR) if near else None,tone=tone); H,W=v.shape; n=int(v.max())+1; assert n==365
    k=min(1,BIG/max(src.shape[:2])); big=cv2.resize(src,(round(W*BIG*min(1,k*max(src.shape[:2])/BIG)/LONG),round(H*BIG*min(1,k*max(src.shape[:2])/BIG)/LONG)),interpolation=cv2.INTER_AREA)
    y=np.clip(cv2.resize(net(im,1600),(big.shape[1],big.shape[0]),interpolation=cv2.INTER_CUBIC),0,1)**1.6
    ink=np.dstack([np.full(y.shape,58,np.uint8),np.full(y.shape,66,np.uint8),np.full(y.shape,70,np.uint8),((1-y)*255).astype(np.uint8)])      # BGRA: warm ink, see-through paper
    cv2.imwrite(f'{OUT}/{name}.webp',big[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,86]); cv2.imwrite(f'{OUT}/{name}-ink.webp',ink,[cv2.IMWRITE_WEBP_QUALITY,82])
    ps=[]; rng=np.random.default_rng(7)
    for i in range(n):
        m=(v==i)&(g==0); ys,xs=np.where(m); t,l=ys.min(),xs.min(); d=path(m[t:ys.max()+1,l:xs.max()+1],l,t); dist=cv2.distanceTransform(np.pad(m[t:ys.max()+1,l:xs.max()+1],1).astype(np.uint8),cv2.DIST_L2,3)[1:-1,1:-1]
        cy,cx=np.unravel_index(dist.argmax(),dist.shape); deep=np.argwhere(dist>=min(2,dist.max())); pick=deep[rng.permutation(len(deep))[:28]]
        col=np.median(im[m],0).astype(int); ps.append(dict(d=d,c=[int(cx+l),int(cy+t)],b=[int(l),int(t),int(xs.max()+1),int(ys.max()+1)],s=[[int(x+l),int(yy+t)] for yy,x in pick],k='#%02x%02x%02x'%tuple(col),a=int(m.sum())))
    # suggested order: each day's piece is far from yesterday's and, where possible, a different colour
    # ... and whole, colourful shapes come first: scraps of plank or ground wait for later in the year
    def nice(i):
        m=((v==i)&(g==0)).astype(np.uint8); cs,_=cv2.findContours(m,cv2.RETR_EXTERNAL,cv2.CHAIN_APPROX_SIMPLE); hull=sum(cv2.contourArea(cv2.convexHull(c)) for c in cs)+1; c=np.array([int(ps[i]['k'][j:j+2],16) for j in(1,3,5)])
        return min(1,m.sum()/hull)*1.2-.35*(len(cs)-1)+min(1,(c.max()-c.min())/110)+min(1,ps[i]['a']/(W*H*.0016))*.6
    rank=sorted(range(n),key=nice,reverse=True); place={i:k for k,i in enumerate(rank)}
    left=set(range(n)); cur=min(rank[:25],key=lambda i:(ps[i]['c'][0]-W/2)**2+(ps[i]['c'][1]-H/2)**2); order=[]; rgb=[np.array([int(p['k'][j:j+2],16) for j in(1,3,5)]) for p in ps]
    while True:
        order.append(cur); left.discard(cur)
        if not left: break
        pool=[i for i in sorted(left) if place[i]<90+len(order)] or sorted(left); cand=rng.choice(pool,min(12,len(pool)),replace=False); cur=int(max(cand,key=lambda i:min(1,np.hypot(ps[i]['c'][0]-ps[cur]['c'][0],ps[i]['c'][1]-ps[cur]['c'][1])/350)+min(1,np.linalg.norm(rgb[i]-rgb[cur])/120)))
    out=dict(w=W,h=H,ground='#%02x%02x%02x'%tuple(np.median(im[g>0],0).astype(int)),pieces=[ps[i] for i in order]); open(f'{OUT}/{name}.json','w').write(json.dumps(out,separators=(',',':')))
    missing=sum(not p['d'] for p in ps); sz=[os.path.getsize(f'{OUT}/{name}{e}')//1024 for e in('.webp','-ink.webp','.json')]
    return f"{name} {W}x{H} colour {big.shape[1]}x{big.shape[0]} pieces {n} without outline {missing} fewest samples {min(len(p['s']) for p in ps)} smallest {min(p['a'] for p in ps)} px, KB {sz}"
if __name__=='__main__':
    from c7 import J
    with ProcessPoolExecutor(3) as ex:
        for r in ex.map(one,J): print(r,flush=True)
