"""Builds each picture's files from the museum original: <id>.webp (colour), <id>-ink.webp (pen outline), <id>.json (365 pieces).

Run from research/craft-apps/proto with its scripts on the path:  python ../../../petalday/tools/make_art.py
The pieces are cut by research/craft-apps/proto/c8.py from the whole things sam.py found (run that first; it needs the graphics card). They are vector outlines in a 1200-long-side space, each with sample points inside it for "how much is coloured".
"""
import json,sys,os
import numpy as np,cv2
from concurrent.futures import ProcessPoolExecutor
from skimage.measure import label
sys.path.insert(0,os.getcwd())
OUT=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','assets','art'); LONG=1200; BIG=2400
def path(m,ox,oy):
    up=cv2.GaussianBlur(cv2.resize(np.pad(m,4).astype(np.float32),None,fx=4,fy=4,interpolation=cv2.INTER_LINEAR),(0,0),6)
    cs,_=cv2.findContours((up>.42).astype(np.uint8),cv2.RETR_CCOMP,cv2.CHAIN_APPROX_NONE); d=''
    for c in cs:
        if cv2.contourArea(c)<40: continue
        q=cv2.approxPolyDP(c,.8,True)[:,0]/4-4+[ox,oy]
        if len(q)>2: d+='M'+'L'.join(f'{x:.1f} {y:.1f}' for x,y in q)+'Z'
    return d
# The opening weeks, chosen by eye from tools/pd-pieces.py's sheets: whole birds, leaves, flowers and moths, never two alike
# in a row. Each is a point inside the piece, so the choice survives a new cut.
OPENING={"trellis":[[263,991],[589,526],[320,229],[417,81],[868,515],[906,703],[666,110],[34,703],[663,567],[71,65],[161,369],[579,971],[202,1116],[936,541],[115,575],[674,488],[503,555],[155,981],[297,182],[396,1170],[64,561],[287,291],[617,101],[484,371],[653,948],[204,105],[420,503],[820,548]],"wreath":[[1038,22],[146,341],[527,852],[863,730],[1118,881],[1089,887],[757,662],[621,458],[855,1014],[1089,561],[1037,138],[473,659],[384,786],[866,43],[1021,86],[576,433],[903,196],[1072,121],[658,205],[556,94],[801,266],[1026,872],[950,978],[324,40],[1021,742],[894,461]],"roses":[[696,738],[528,59],[445,679],[349,1009],[952,540],[1003,239],[446,492],[699,244],[646,981],[1085,904],[500,441],[451,244],[294,933],[420,827],[749,193],[697,493],[901,369],[253,679]]}
def fatten(v,g,n):
    """A strip too thin to rub (plank edges at the picture's side, slivers of petal) joins the piece it touches most; its number goes to half of the biggest piece."""
    from scipy import ndimage as ndi
    thick=lambda m:cv2.distanceTransform(np.pad(m,1).astype(np.uint8),cv2.DIST_L2,5).max(); done=0
    for i in range(n):
        m=(v==i)&~g; ys,xs=np.where(m)
        if thick(m)>=6.5: continue
        e=ndi.binary_dilation(m,iterations=3)&~g&~m
        if not e.any(): continue
        v[m]=np.bincount(v[e]).argmax(); z=np.bincount(v[~g],minlength=n); p=np.argwhere((v==int(z.argmax()))&~g); cv2.setRNGSeed(5)
        _,q,_=cv2.kmeans(p.astype(np.float32),2,None,(3,30,.5),4,cv2.KMEANS_PP_CENTERS); p=p[q.ravel()==1]; v[p[:,0],p[:,1]]=i; done+=1
    return done
def lines(im,pad=96):
    """The pen drawing. The network fades near a border, so it is shown a mirrored margin that is cut off again."""
    from b import net
    h,w=im.shape[:2]; y=net(cv2.copyMakeBorder(im,pad,pad,pad,pad,cv2.BORDER_REFLECT_101),round(1600*(max(h,w)+2*pad)/max(h,w))); ky,kx=y.shape[0]/(h+2*pad),y.shape[1]/(w+2*pad)
    return y[round(pad*ky):round((pad+h)*ky),round(pad*kx):round((pad+w)*kx)]
def pen(m,long=40):
    """One even pen line along the edge of a mask."""
    m=cv2.copyMakeBorder(m.astype(np.uint8),9,9,9,9,cv2.BORDER_REPLICATE)      # lines run right off the picture's edge, with no frame drawn along it
    cs,_=cv2.findContours(m,cv2.RETR_LIST,cv2.CHAIN_APPROX_NONE); e=np.zeros(m.shape,np.uint8); cv2.drawContours(e,[c for c in cs if len(c)>long],-1,255,2,cv2.LINE_AA); return e[9:-9,9:-9].copy()
def quilt_pen(big,y,v,g,n,pieces):
    """A quilt is flat cloth with stitched edges the network keeps losing, so its lines follow the cloth in the photograph: cloth against
    the plain ground, red against green, and (pieces) one shape against the next. The network draws only what is inside."""
    q=cv2.cvtColor(cv2.medianBlur(big,7).astype(np.float32)/255,cv2.COLOR_RGB2LAB); G=cv2.resize((g>0).astype(np.uint8),y.shape[::-1],interpolation=cv2.INTER_NEAREST)>0
    k=(round(y.shape[1]/24)|1); w=cv2.erode(G.astype(np.uint8),np.ones((5,5))).astype(np.float32); near=lambda x:cv2.GaussianBlur(x*w,(0,0),k)/np.maximum(cv2.GaussianBlur(w,(0,0),k),1e-4)      # the ground's own colour round here: the photograph is not lit evenly
    far=np.linalg.norm((q-np.dstack([near(q[...,c]) for c in range(3)]))*np.float32([.8,1,1]),axis=2); sm=lambda m,r=2:cv2.GaussianBlur(m.astype(np.float32),(0,0),r)>.5
    def tidy(m,a):                                          # no crumbs and no pinholes
        for flip in (False,True):
            l,c=label(m^flip,return_num=True,connectivity=1); z=np.bincount(l.ravel(),minlength=c+1); z[0]=1<<30; m=m^(z[l]<a)
        return m
    cloth=sm(cv2.resize((g==0).astype(np.float32),y.shape[::-1],interpolation=cv2.INTER_LINEAR)>.5) if pieces else tidy(sm(far>19,1.3),160);      # the wreath has pale cloth the photograph barely parts from the ground: its own pieces know it better
    red=tidy(sm((q[...,1]>(21 if pieces else 14))&cloth),220); edge=pen(cloth); wall=(edge<120).astype(np.uint8)
    def add(e,gap):
        f=e.copy(); f[(cv2.distanceTransform(wall,cv2.DIST_L2,5)<gap)|~cloth]=0; l,c=label(f>60,return_num=True); z=np.bincount(l.ravel(),minlength=c+1); keep=(z[l]>=18)&(l>0)      # a line of its own, not the old one again
        e=np.where((cv2.dilate(keep.astype(np.uint8),cv2.getStructuringElement(cv2.MORPH_ELLIPSE,(2*gap+5,2*gap+5)))>0)&cloth,e,0); np.maximum(edge,e,out=edge); wall[e>120]=0      # and run on to meet it
    add(pen(red),4)
    if pieces:
        z=y.shape[0]/v.shape[0]; e=np.zeros_like(edge)
        for i in range(n): e=np.maximum(e,pen(cv2.GaussianBlur(cv2.resize(((v==i)&(g==0)).astype(np.float32),y.shape[::-1],interpolation=cv2.INTER_LINEAR),(0,0),2)>.5))
        add(e,5)
    V=cv2.resize(v.astype(np.int32),y.shape[::-1],interpolation=cv2.INTER_NEAREST); inner=np.clip((cv2.distanceTransform(wall,cv2.DIST_L2,5)-5)/2,0,1)*cloth; a=np.bincount(V[cloth],minlength=n); full=np.bincount(V[cloth],((1-y)*inner)[cloth],minlength=n)/np.maximum(a,1)
    ink=(1-y)*inner; thick=cv2.GaussianBlur(ink.astype(np.float32),(0,0),7)/np.maximum(cv2.GaussianBlur(inner.astype(np.float32),(0,0),7),.25); inner=inner*(1-np.clip((cv2.dilate(thick,np.ones((13,13)))-.2)/.04,0,1)) if pieces else inner
    if not pieces: inner=inner*(cv2.erode(red.astype(np.uint8),np.ones((9,9)))>0)      # leaves and stems are plain shapes: inside them the network leaves only scratches
    else: full[[int(v[int(fy*v.shape[0]),int(fx*v.shape[1])]) for fx,fy in PLAIN]]=1
    inner=inner*~(full>BUSY)[V]                               # printed cloth (the urn) is left plain to colour: its print only reads as scribble
    return np.minimum(1-(1-y)*inner,1-cv2.GaussianBlur(edge,(0,0),.6).astype(np.float32)/255*.82)
BUSY=.13; PLAIN=[(.5,.636),(.49,.5)]      # two small printed cloths in the wreath picture that stay under the limit
def no_dots(y,g):
    """A speck of the print floating on the plain ground, joined to nothing, is not part of the drawing."""
    l,c=label(y<.75,return_num=True); z=np.bincount(l.ravel(),minlength=c+1); G=cv2.resize((g>0).astype(np.uint8),y.shape[::-1],interpolation=cv2.INTER_NEAREST)>0; on=np.bincount(l.ravel(),(~G).ravel(),minlength=c+1)
    o=(z<420)&(on==0); o[0]=False; y=y.copy(); y[(cv2.dilate(o[l].astype(np.uint8),np.ones((9,9)))>0)&~(cv2.dilate(((l>0)&~o[l]).astype(np.uint8),np.ones((7,7)))>0)]=1; return y      # without biting into a neighbour
def one(job):
    from c7 import GROUND,THR; from c8 import year,load; from common2 import fit
    name,f,b,wipe,near,tone=job; cv2.setNumThreads(2); src=cv2.imread(f'../{f}.jpg')[...,::-1]; h,w=src.shape[:2]; src=src[int(b[1]*h):int(b[3]*h),int(b[0]*w):int(b[2]*w)].copy()
    im=fit(src,LONG); M=load(name,im.shape[:2]); raw=lines(im)
    if name=='trellis': raw=np.minimum(raw,cv2.resize(lines(im[:,::-1].copy())[:,::-1],raw.shape[::-1]))      # what it misses one way round it mostly finds in the mirror
    v,g,_=year(im,M,near=(GROUND,THR) if near else None,pen=cv2.resize(raw,(im.shape[1],im.shape[0]),interpolation=cv2.INTER_AREA)<.6); H,W=v.shape; n=int(v.max())+1; assert n==365; thin=fatten(v,g>0,n)
    k=min(1,BIG/max(src.shape[:2])); big=cv2.resize(src,(round(W*BIG*min(1,k*max(src.shape[:2])/BIG)/LONG),round(H*BIG*min(1,k*max(src.shape[:2])/BIG)/LONG)),interpolation=cv2.INTER_AREA)
    y=np.clip(cv2.resize(raw,(big.shape[1],big.shape[0]),interpolation=cv2.INTER_CUBIC),0,1)**1.6
    y=quilt_pen(big,y,v,g,n,name=='wreath') if name!='trellis' else no_dots(y,g)
    ink=np.dstack([np.full(y.shape,58,np.uint8),np.full(y.shape,66,np.uint8),np.full(y.shape,70,np.uint8),((1-y)*255).astype(np.uint8)])      # BGRA: warm ink, see-through paper
    cv2.imwrite(f'{OUT}/{name}.webp',big[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,86]); cv2.imwrite(f'{OUT}/{name}-ink.webp',ink,[cv2.IMWRITE_WEBP_QUALITY,82])
    cv2.imwrite(f'{OUT}/{name}-small.webp',cv2.resize(big,(900,round(900*big.shape[0]/big.shape[1])),interpolation=cv2.INTER_AREA)[...,::-1],[cv2.IMWRITE_WEBP_QUALITY,84])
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
    left=set(range(n)); first=list(dict.fromkeys(int(v[y,x]) for x,y in OPENING[name])); cur=first[0]; order=[]; rgb=[np.array([int(p['k'][j:j+2],16) for j in(1,3,5)]) for p in ps]
    while True:
        order.append(cur); left.discard(cur)
        if not left: break
        if len(order)<len(first): cur=first[len(order)]; continue
        pool=[i for i in sorted(left) if place[i]<90+len(order)] or sorted(left); cand=rng.choice(pool,min(12,len(pool)),replace=False); cur=int(max(cand,key=lambda i:min(1,np.hypot(ps[i]['c'][0]-ps[cur]['c'][0],ps[i]['c'][1]-ps[cur]['c'][1])/350)+min(min(1,np.linalg.norm(rgb[i]-rgb[j])/120) for j in order[-2:])+.7*min(min(1,abs(np.log(ps[i]['a']/ps[j]['a']))) for j in order[-3:])))
    out=dict(w=W,h=H,ground='#%02x%02x%02x'%tuple(np.median(im[g>0],0).astype(int)),pieces=[ps[i] for i in order]); open(f'{OUT}/{name}.json','w').write(json.dumps(out,separators=(',',':')))
    missing=sum(not p['d'] for p in ps); sz=[os.path.getsize(f'{OUT}/{name}{e}')//1024 for e in('.webp','-ink.webp','.json')]
    return f"{name} {W}x{H} colour {big.shape[1]}x{big.shape[0]} pieces {n} without outline {missing} fewest samples {min(len(p['s']) for p in ps)} thin ones joined {thin}, opening {len(first)}, smallest {min(p['a'] for p in ps)} px, KB {sz}"
if __name__=='__main__':
    from c7 import J
    with ProcessPoolExecutor(3) as ex:
        for r in ex.map(one,[j for j in J if len(sys.argv)<2 or j[0] in sys.argv[1:]]): print(r,flush=True)
