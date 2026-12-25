# Download the EPT nodes that cover the map disc, down to a depth cap, and store local metres.
import sys,json,math,requests,io,numpy as np,laspy,concurrent.futures as cf
B='https://usgs-lidar-public.s3.amazonaws.com/CA_SanFrancisco_1_B23/'
S=requests.Session(); S.mount('https://',requests.adapters.HTTPAdapter(pool_maxsize=32,max_retries=4))
LAT,LON=37.80238,-122.40582; R=6378137
cx=math.radians(LON)*R; cy=math.log(math.tan(math.pi/4+math.radians(LAT)/2))*R; k=math.cos(math.radians(LAT))
E=S.get(B+'ept.json').json(); b=E['bounds']; W=b[3]-b[0]; H=1480/k; CAP=int(sys.argv[1])
def hit(key):
    d,x,y,z=map(int,key.split('-')); s=W/2**d; x0=b[0]+x*s;y0=b[1]+y*s
    dx=max(x0-cx,0,cx-x0-s);dy=max(y0-cy,0,cy-y0-s)
    return d<=CAP and dx*dx+dy*dy<H*H
nodes={}
def walk(root):
    todo=[root]
    while todo:
        with cf.ThreadPoolExecutor(24) as p: pages=list(p.map(lambda r:S.get(B+f'ept-hierarchy/{r}.json').json(),todo))
        todo=[]
        for pg in pages:
            for key,n in pg.items():
                if not hit(key): continue
                if n==-1: todo.append(key)
                elif n>0: nodes[key]=n
walk('0-0-0-0')
by={}
for q,n in nodes.items(): d=int(q.split('-')[0]); by.setdefault(d,[0,0]); by[d][0]+=1; by[d][1]+=n
print({d:v for d,v in sorted(by.items())},flush=True)
if len(sys.argv)<3: sys.exit()
def get(q):
    r=S.get(B+f'ept-data/{q}.laz'); r.raise_for_status(); L=laspy.read(io.BytesIO(r.content))
    x=(np.asarray(L.x)-cx)*k; y=(np.asarray(L.y)-cy)*k; m=(x*x+y*y<1480**2)
    return np.c_[x[m],y[m],np.asarray(L.z)[m]].astype('f4'),np.asarray(L.classification)[m].astype('u1')
with cf.ThreadPoolExecutor(16) as p: out=list(p.map(get,nodes))
P=np.concatenate([o[0] for o in out]);C=np.concatenate([o[1] for o in out]); np.savez('raw/lidar.npz',P=P,C=C)
print(P.shape,P.min(0),P.max(0),dict(zip(*np.unique(C,return_counts=True))))
