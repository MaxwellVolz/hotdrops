"""Build public/3d/city.glb, ground.webp and trees.bin from public survey data.

Local frame: metres from Coit Tower, x east, y north. Scene frame: x east, y up, z south,
S scene units per metre, ground heights stretched by VEX (as the original Blosm map was),
building heights true. See README.md in this folder for the inputs in raw/.
"""
import json, math, sys, time
import numpy as np, shapely, rasterio, rasterio.features as rf, mapbox_earcut as earcut, trimesh
from affine import Affine
from pathlib import Path
from PIL import Image, ImageDraw
from pyproj import Transformer
from scipy import ndimage as ndi
from shapely.geometry import shape, Polygon, MultiPolygon, LineString, Point, box
from shapely.ops import unary_union, polygonize

RAW = Path(sys.argv[1]); OUT = Path(sys.argv[2]); ART = Path(sys.argv[3])
LAT, LON = 37.80238, -122.40582
S = 0.013763606548309326; VEX = 1.5
RM = 1420.0                      # radius of modelled ground, metres
STOREY, BAY = 3.4, 3.0
R = 6378137.0; K = math.cos(math.radians(LAT))
CX = math.radians(LON) * R; CY = math.log(math.tan(math.pi/4 + math.radians(LAT)/2)) * R
rng = np.random.default_rng(1933)
t0 = time.time()
def log(*a): print(f'{time.time()-t0:6.1f}s', *a, flush=True)

def loc(lon, lat):
    lon = np.asarray(lon, float); lat = np.asarray(lat, float)
    return ((np.radians(lon)*R - CX)*K, (np.log(np.tan(np.pi/4 + np.radians(lat)/2))*R - CY)*K)
def unloc(x, y):
    return (np.degrees((x/K + CX)/R), np.degrees(2*np.arctan(np.exp((y/K + CY)/R)) - np.pi/2))
def to_loc(g): return shapely.transform(g, lambda c: np.c_[loc(c[:, 0], c[:, 1])])
def polys(g):
    if g.is_empty: return []
    if g.geom_type == 'Polygon': return [g]
    return [p for q in getattr(g, 'geoms', []) for p in polys(q)]

# ---- ground, 2 m grid -------------------------------------------------------------------
G = 2.0; N = int(2*1480/G)
ax = (np.arange(N) + .5)*G - 1480
gx, gy = np.meshgrid(ax, ax)
with rasterio.open(RAW/'dem.tif') as d:
    lo, la = unloc(gx, gy)
    ux, uy = Transformer.from_crs(4326, d.crs, always_xy=True).transform(lo, la)
    c, r = ~d.transform * (ux, uy)
    dem = d.read(1).astype('f4'); dem[dem < -100] = np.nan
    dem = np.where(np.isfinite(dem), dem, 0)
    ground = ndi.map_coordinates(dem, [r - .5, c - .5], order=1, mode='constant', cval=0)
del dem
ground = ndi.gaussian_filter(ground, .7)
# Level the hilltop: Coit Tower is drawn 2.3 times life size, so its foot is wider than the real summit.
top = float(np.median(ground[np.hypot(gx, gy) < 14])); f = np.clip((np.hypot(gx, gy)-27)/28, 0, 1); f = f*f*(3-2*f)
ground = top + (ground-top)*f
def gnd(x, y):
    return ndi.map_coordinates(ground, [(np.asarray(y)+1480)/G - .5, (np.asarray(x)+1480)/G - .5], order=1, mode='nearest')
water_z = float(np.median(ground[(gx > 900) & (gy > 600)]))
log('ground', ground.min(), ground.max(), 'coit', gnd([0], [0]), 'water', water_z)

# ---- surface model from LiDAR, 0.5 m grid ------------------------------------------------
D = .5; M = int(2*1480/D)
z = np.load(RAW/'lidar.npz'); P, C = z['P'], z['C']
def raster(sel, how):
    p = P[sel]; i = ((p[:, 1]+1480)/D).astype(int).clip(0, M-1)*M + ((p[:, 0]+1480)/D).astype(int).clip(0, M-1)
    a = np.full(M*M, np.nan, 'f4')
    (np.fmax if how == 'max' else np.fmin).at(a, i, p[:, 2]); return a.reshape(M, M)
ok = (P[:, 2] > -5) & (P[:, 2] < 420)
veg = ok & np.isin(C, (3, 4, 5))
hard = ok & np.isin(C, (1, 6, 17, 20)) if (C == 6).sum() < 1e5 else ok & np.isin(C, (6,))
log('classes', dict(zip(*np.unique(C, return_counts=True))), 'roof pts', hard.sum())
dsm = raster(hard, 'max')
allz = raster(ok & ~np.isin(C, (7, 18)), 'max')
dsm = np.where(np.isfinite(dsm), dsm, allz)
del P, C, z
log('surface', np.isfinite(dsm).mean())
def samp(a, x, y):
    return a[((y+1480)/D).astype(int).clip(0, M-1), ((x+1480)/D).astype(int).clip(0, M-1)]

# ---- mesh helpers -----------------------------------------------------------------------
class Buf:
    def __init__(s): s.p=[]; s.n=[]; s.c=[]; s.uv=[]; s.i=[]; s.k=0
    def add(s, p, n, c, uv, i):
        s.p.append(p); s.n.append(n); s.uv.append(uv); s.i.append(i + s.k)
        s.c.append(np.broadcast_to(c, (len(p), 3))); s.k += len(p)
    def arrays(s): return [np.concatenate(a) for a in (s.p, s.n, s.c, s.uv, s.i)]
def scene(x, y, h, g):
    """local metres -> scene units. g: ground height under the object (stretched), h: height over it (true)."""
    return np.c_[x*S, np.broadcast_to((np.asarray(g)*VEX + np.asarray(h))*S, np.shape(x)), -y*S]
def ring(r):
    c = np.asarray(r.coords)[:-1, :2]
    return c
def cap(buf, poly, g, h, col, flag):
    rs = [ring(r) for r in [poly.exterior, *poly.interiors]]; rs = [r for r in rs if len(r) > 2]
    v = np.concatenate(rs); idx = earcut.triangulate_float64(v, np.cumsum([len(r) for r in rs]).astype('u4')).reshape(-1, 3)
    if not len(idx): return
    a, b, c = v[idx[:, 0]], v[idx[:, 1]], v[idx[:, 2]]
    u, w = b-a, c-a; neg = u[:, 0]*w[:, 1] - u[:, 1]*w[:, 0] < 0; idx[neg] = idx[neg][:, ::-1]
    buf.add(scene(v[:, 0], v[:, 1], h, g), np.tile([0, 1, 0], (len(v), 1)), col, np.full((len(v), 2), flag), idx.ravel())
def walls(buf, poly, g, h0, h1, col, storey=0, inward=False):
    for k, r in enumerate([poly.exterior, *poly.interiors]):
        c = ring(r)
        if len(c) < 3: continue
        if r.is_ccw != (k == 0): c = c[::-1]
        if inward: c = c[::-1]
        a, b = c, np.roll(c, -1, 0); d = b-a; L = np.hypot(*d.T); m = L > .05
        a, b, d, L = a[m], b[m], d[m], L[m]; n = len(a)
        if not n: continue
        nx, ny = d[:, 1]/L, -d[:, 0]/L
        q = np.stack([scene(*a.T, h0, g), scene(*b.T, h0, g), scene(*b.T, h1, g), scene(*a.T, h1, g)], 1).reshape(-1, 3)
        nn = np.repeat(np.c_[nx, 0*nx, -ny], 4, 0)
        bays = np.where(L > 1.8, np.maximum(1, np.round(L/BAY)), 0)
        if storey: u0 = np.zeros(n); v0, v1 = h0/storey, h1/storey; uv = np.stack([np.c_[u0, u0+v0], np.c_[bays, u0+v0], np.c_[bays, u0+v1], np.c_[u0, u0+v1]], 1).reshape(-1, 2)
        else: uv = np.full((4*n, 2), -1.)
        if storey: uv[np.repeat(bays == 0, 4)] = -1
        i = np.arange(n)[:, None]*4 + np.array([0, 1, 2, 0, 2, 3])
        buf.add(q, nn, col, uv, i.ravel())

# ---- buildings --------------------------------------------------------------------------
lin = lambda h: np.array([((int(h[i:i+2], 16)/255+.055)/1.055)**2.4 for i in (1, 3, 5)])
HOUSE = [np.array(c) for c in ([.386,.497,.571],[.863,.546,.371],[.392,.571,.485],[.768,.680,.366],[.584,.468,.658])] + [lin(c) for c in ('#f3e9dc','#e9d3c4','#dfe6ea','#f0d9a8','#c98f7a')]
TOWER = [lin(c) for c in ('#c9c2b4','#a9b4bd','#d8d2c6','#8f9aa6','#b99f86','#7f95a3')]
osm = json.load(open(RAW/'osm.json'))['elements']
def way(e): return np.c_[loc([p['lon'] for p in e['geometry']], [p['lat'] for p in e['geometry']])]
def area(e):
    if e['type'] == 'way':
        c = way(e); return Polygon(c).buffer(0) if len(c) > 3 else Polygon()
    ls = [LineString(np.c_[loc([p['lon'] for p in m['geometry']], [p['lat'] for p in m['geometry']])]) for m in e.get('members', []) if m.get('geometry') and m['role'] == 'outer' and len(m['geometry']) > 1]
    return unary_union(list(polygonize(unary_union(ls)))) if ls else Polygon()
tag = lambda e, k: e.get('tags', {}).get(k)
pyramid = next(area(e) for e in osm if tag(e, 'name') == 'Transamerica Pyramid')
coit = next(area(e) for e in osm if tag(e, 'name') == 'Coit Tower')
feet = []
for f in json.load(open(RAW/'bldg.geojson'))['features']:
    g = to_loc(shape(f['geometry']).buffer(0))
    for p in polys(g):
        if p.area < 12 or p.centroid.distance(Point(0, 0)) > RM-25: continue
        if p.intersection(pyramid).area > .3*min(p.area, pyramid.area) or p.intersection(coit.buffer(6)).area > .3*p.area: continue
        feet.append(p)
log('footprints', len(feet))
B = Buf(); SB = Buf(); stats = dict(skipped=0, levels=0); tall = []; foot_union = []
def building(p):
    p = p.simplify(.35)
    if p.geom_type != 'Polygon' or p.area < 10: return
    mr = np.asarray(p.minimum_rotated_rectangle.exterior.coords)[:-1]
    e = mr[1]-mr[0]; th = math.atan2(e[1], e[0]); ct, st = math.cos(th), math.sin(th)
    q = shapely.transform(p, lambda c: np.c_[c[:, 0]*ct + c[:, 1]*st, -c[:, 0]*st + c[:, 1]*ct])
    x0, y0, x1, y1 = q.bounds; w, h = max(2, int((x1-x0)/D)), max(2, int((y1-y0)/D))
    T = Affine(D, 0, x0, 0, D, y0)
    mask = rf.rasterize([q], (h, w), transform=T).astype(bool)
    if mask.sum() < 20: return
    uu, vv = np.meshgrid(x0+(np.arange(w)+.5)*D, y0+(np.arange(h)+.5)*D)
    X, Y = uu*ct - vv*st, uu*st + vv*ct
    gg = gnd(X, Y); gm = float(np.median(gg[mask])); gmin = float(gg[mask].min())
    H = samp(dsm, X, Y) - gm
    bad = ~np.isfinite(H) | ~mask
    if bad.all(): return
    H = H[tuple(ndi.distance_transform_edt(bad, return_distances=False, return_indices=True))]
    H = ndi.median_filter(H, 3)
    # Edge cells often catch the pavement: only keep low cells that form a real court.
    low = (H < 2) & mask; court = ndi.binary_opening(low, np.ones((5, 5)))
    fix = low & ~court
    if fix.any() and (~low & mask).any(): H = H[tuple(ndi.distance_transform_edt(low & ~court | ~mask, return_distances=False, return_indices=True))]
    v = np.sort(H[mask]); top = np.percentile(v, 98)
    if np.median(v) < 1.8 and top < 3: stats['skipped'] += 1; return   # gone since the footprints were drawn
    # Roof levels: repeatedly take the most crowded height window.
    win = max(1.1, .035*top); left = v.copy(); lv = []; need = max(24, .02*len(v))
    while len(left) > need and len(lv) < 9:
        j = np.searchsorted(left, left+win, 'right') - np.arange(len(left)); a = int(j.argmax())
        if j[a] < need: break
        lv.append(float(np.median(left[a:a+j[a]]))); left = np.concatenate([left[:a], left[a+j[a]:]])
    lv = sorted(lv) or [float(np.median(v))]
    out = [lv[0]]
    for l in lv[1:]:
        if l - out[-1] >= .8: out.append(l)
    lv = [max(l, .4) for l in out]
    L = np.abs(H[..., None] - np.array(lv)).argmin(-1)
    L = ndi.median_filter(L, 5, mode='nearest')
    tw = top > 32; near = math.hypot(*p.centroid.coords[0]) < 750     # parapets only where the camera gets close
    col = (TOWER if tw else HOUSE)[rng.integers(len(TOWER if tw else HOUSE))]
    col = np.clip(col*rng.uniform(.82, 1.12) + rng.normal(0, .015, 3), .02, .95)
    prev = -(gm-gmin)*VEX - 1.5     # walls run down to the lowest ground under the footprint
    st_h = top/max(1, round(top/STOREY))
    back = lambda g: shapely.transform(g, lambda c: np.c_[c[:, 0]*ct - c[:, 1]*st, c[:, 0]*st + c[:, 1]*ct])
    for k, l in enumerate(lv):
        if k == 0: parts = [p]
        else:
            m = ndi.binary_opening((L >= k) & mask, np.ones((3, 3)))
            m |= (L >= k) & mask & ndi.binary_dilation(m)
            if not m.any(): continue
            u = unary_union([shape(s) for s, _ in rf.shapes(m.astype('u1'), m, transform=T)])
            u = u.simplify(.8).buffer(.6, join_style=2).intersection(q).buffer(-.05).buffer(.05, join_style=2).intersection(q)
            parts = [back(x) for x in polys(u) if x.area > 4]
        for x in parts:
            x = x.simplify(.12)
            if x.geom_type != 'Polygon' or x.area < 3: continue
            if k == 0 or (x.area > 25 and l-prev > 2):
                y = x.simplify(.6)
                if y.geom_type == 'Polygon' and y.area > 3: walls(SB, y, gm, prev, l, col); cap(SB, y, gm, l, col, -3)
            rim = .9 if l > 4 and x.area > 45 and (near or tw) else 0
            inner = x.buffer(-.4, join_style=2) if rim else None
            if rim and (inner.geom_type != 'Polygon' or inner.area < 25): rim = 0
            walls(B, x, gm, prev, l+rim, col, st_h)
            if rim:
                inner = inner.simplify(.05)
                try: cap(B, x.difference(inner), gm, l+rim, col*1.08, -2)
                except Exception: pass
                walls(B, inner, gm, l, l+rim, col*.9, inward=True); cap(B, inner, gm, l, col, -3)
            else: cap(B, x, gm, l, col, -3)
        prev = l; stats['levels'] += 1
    tall.append((round(float(top), 1), [round(v) for v in p.centroid.coords[0]])); foot_union.append(p)
for p in feet: building(p)
bp, bn, bc, buv, bi = B.arrays()
log('buildings', len(tall), stats, 'tris', len(bi)//3, 'verts', len(bp), 'tallest', sorted(tall, reverse=True)[:6])

# ---- piers ------------------------------------------------------------------------------
disc = Point(0, 0).buffer(RM, 128)
PB = Buf(); pier_shapes = []
pier_u = unary_union([area(e) if tag(e, 'area') == 'yes' or e['type'] == 'relation' or way(e)[0].tolist() == way(e)[-1].tolist() else LineString(way(e)).buffer(1.5) for e in osm if tag(e, 'man_made') == 'pier' and (e['type'] == 'relation' or len(e.get('geometry', [])) > 1)])
for p in polys(pier_u.intersection(disc).simplify(.4)):
    if p.area < 15: continue
    p = p.buffer(0)
    for q in polys(p):
        walls(PB, q, 0, -4, 3.4*VEX, lin('#8d8578')); cap(PB, q, 0, 3.4*VEX, lin('#b8ae9d'), -3)
log('pier tris', PB.k)

# ---- terrain mesh, 7 m grid -------------------------------------------------------------
st = 7.0; n = int(2*RM/st)+1; tx = np.linspace(-RM, RM, n); X, Y = np.meshgrid(tx, tx)
Zt = gnd(X, Y); land = ndi.map_coordinates(ndi.gaussian_filter((ground > water_z+.9).astype('f4'), 1), [(Y+1480)/G-.5, (X+1480)/G-.5], order=1)
Zt = np.where(land > .5, np.maximum(Zt, water_z+1.6), water_z - 5)
rr = np.hypot(X, Y); inside = rr < RM
idx = np.arange(n*n).reshape(n, n); a, b, c, d = idx[:-1, :-1], idx[:-1, 1:], idx[1:, 1:], idx[1:, :-1]
near = ndi.binary_dilation(land > .5, iterations=2)
keep = (inside & near).ravel(); q = np.stack([a, b, c, a, c, d], -1).reshape(-1, 3); q = q[keep[q].all(1)]
used, inv = np.unique(q, return_inverse=True); ti = inv.reshape(-1)
tp = scene(X.ravel()[used], Y.ravel()[used], 0, Zt.ravel()[used])
gyy, gxx = np.gradient(Zt*VEX, st); tn = np.c_[-gxx.ravel(), np.ones(n*n), gyy.ravel()][used]; tn /= np.linalg.norm(tn, axis=1)[:, None]
tuv = np.c_[(X.ravel()[used]+RM)/(2*RM), 1-(Y.ravel()[used]+RM)/(2*RM)]
log('terrain tris', len(ti)//3)

# ---- ground texture ---------------------------------------------------------------------
TS = 8192; img = Image.new('RGB', (TS, TS), '#b7b0a3'); dr = ImageDraw.Draw(img); px = lambda c: [((x+RM)/(2*RM)*TS, (RM-y)/(2*RM)*TS) for x, y in np.asarray(c)[:, :2]]
def paint(g, col):
    for p in polys(g):
        dr.polygon(px(p.exterior.coords), fill=col)
def line(c, w, col):
    for p in polys(LineString(c).buffer(w/2, cap_style=1)): dr.polygon(px(p.exterior.coords), fill=col); [dr.polygon(px(i.coords), fill='#b7b0a3') for i in p.interiors if Polygon(i).area > 1e9]
WID = dict(trunk=16, primary=15, secondary=13, tertiary=11, residential=9, unclassified=9, living_street=7, primary_link=8, tertiary_link=8, busway=8, service=4.5, construction=8)
roads = [(e, way(e), WID[tag(e, 'highway')]) for e in osm if e['type'] == 'way' and tag(e, 'highway') in WID and len(e['geometry']) > 1 and tag(e, 'tunnel') != 'yes']
for e, c, w in roads:
    if w > 5: line(c, w+7, '#d3cdc1')                                      # pavements
green = {'park':'#7fa263','garden':'#84a866','grass':'#8aad69','wood':'#5f8450','scrub':'#6d8d57','shrubbery':'#6d8d57','flowerbed':'#a58a6a','playground':'#c9a46f','pitch':'#6fa07a','recreation_ground':'#8aad69','common':'#8aad69','track':'#b9785a','swimming_pool':'#6fc0d8'}
for order in ('park', 'recreation_ground', 'common', 'garden', 'grass', 'wood', 'scrub', 'shrubbery', 'flowerbed', 'playground', 'track', 'pitch', 'swimming_pool'):
    for e in osm:
        if order in (tag(e, 'leisure'), tag(e, 'landuse'), tag(e, 'natural')) and tag(e, 'location') != 'roof': paint(area(e), green[order])
for e in osm:
    if e['type'] == 'way' and len(e['geometry']) > 1 and tag(e, 'footway') not in ('sidewalk', 'crossing') and tag(e, 'tunnel') != 'yes' and tag(e, 'indoor') != 'yes':
        if tag(e, 'highway') in ('footway', 'path', 'cycleway'): line(way(e), 2, '#d9d0bd')
        if tag(e, 'highway') == 'steps': line(way(e), 2.4, '#c7a889')
        if tag(e, 'highway') == 'pedestrian':
            paint(area(e), '#d6cab4') if tag(e, 'area') == 'yes' else line(way(e), 5, '#d6cab4')
for e, c, w in sorted(roads, key=lambda r: r[2]): line(c, w, '#8a8880' if w < 5 else '#5d6068')
for e in osm:                                                              # crossings
    if e['type'] == 'way' and tag(e, 'footway') == 'crossing' and len(e['geometry']) > 1:
        l = LineString(way(e)); s = 0
        while s < l.length:
            a, b = l.interpolate(s), l.interpolate(min(s+.7, l.length)); s += 1.5
            if a.distance(b) > .2: line([a.coords[0], b.coords[0]], 0, '#fff') if False else [dr.polygon(px(p.exterior.coords), fill='#e6e4dc') for p in polys(LineString([a, b]).buffer(1.3, cap_style=2))]
for e, c, w in roads:
    if w >= 11 and tag(e, 'oneway') != 'yes': line(c, .45, '#d9b44a')
for e in osm:
    if tag(e, 'railway') == 'tram': [line(np.asarray(LineString(way(e)).parallel_offset(o, 'left').coords), .4, '#a9abb0') for o in (-.6, .6) if not LineString(way(e)).parallel_offset(o, 'left').is_empty and LineString(way(e)).parallel_offset(o, 'left').geom_type == 'LineString']
img = img.resize((4096, 4096), Image.LANCZOS); img.save(OUT/'ground.webp', quality=82, method=6)
log('texture', (OUT/'ground.webp').stat().st_size)

# ---- trees ------------------------------------------------------------------------------
g05 = gnd(*np.meshgrid((np.arange(M//2)+.5)-1480, (np.arange(M//2)+.5)-1480))
can = allz.reshape(M//2, 2, M//2, 2); can = np.nanmax(np.where(np.isfinite(can), can, -99), axis=(1, 3)) - g05
T1 = Affine(1, 0, -1480, 0, 1, -1480)
built = rf.rasterize([p.buffer(1.2) for p in feet] + [pier_u.buffer(1), pyramid.buffer(3), coit.buffer(4)], can.shape, transform=T1).astype(bool)
road_m = rf.rasterize([LineString(c).buffer(w*.22) for _, c, w in roads if w > 5], can.shape, transform=T1).astype(bool)
can = np.where(built | road_m | (g05 < water_z+1.2) | (can > 32) | (can < 2.5), 0, can)
can = ndi.median_filter(can, 3); sm = ndi.gaussian_filter(can, 1)
pk = (sm == ndi.maximum_filter(sm, 5)) & (sm > 2.6)
iy, ix = np.nonzero(pk); tr = np.c_[ix+.5-1480, iy+.5-1480, can[iy, ix].clip(3, 28)]; tr = tr[np.hypot(tr[:, 0], tr[:, 1]) < RM-15]
rad = (1.1 + .26*tr[:, 2]).clip(1.6, 5.2)
tb = np.c_[scene(tr[:, 0], tr[:, 1], 0, gnd(tr[:, 0], tr[:, 1])), tr[:, 2]*S, rad*S].astype('f4'); tb.tofile(OUT/'trees.bin')
log('trees', len(tb))

# ---- the Transamerica ornament ------------------------------------------------------------------
def stl(name, scale):
    m = trimesh.load(ART/name); m.merge_vertices(); m.apply_translation([0, 0, -m.bounds[0][2]]); m.apply_scale(scale)
    f = m.triangles; nrm = np.repeat(m.face_normals, 3, 0); vn = m.vertex_normals[m.faces].reshape(-1, 3)
    nn = np.where((nrm*vn).sum(1, keepdims=True) > .85, vn, nrm)           # smooth shallow edges, keep creases
    v = f.reshape(-1, 3); fix = lambda a: np.c_[a[:, 0], a[:, 2], -a[:, 1]]
    return fix(v), fix(nn)
mr = np.asarray(pyramid.minimum_rotated_rectangle.exterior.coords)[:-1]; e = mr[1]-mr[0]
ang = math.atan2(e[1], e[0]); ang = (ang + math.pi/4) % (math.pi/2) - math.pi/4     # nearest to due east; wings face east and west
pc = np.asarray(pyramid.minimum_rotated_rectangle.centroid.coords[0]); pg = float(np.median(gnd(*(pc[:, None] + rng.uniform(-20, 20, (2, 99))))))
tv, tnn = stl('transamerica_ornament/transamerica_ornament_tower.stl', 260/150.8*S)
ppos = scene(pc[:1], pc[1:], 0, pg)[0]
place = dict(pyramid=dict(position=ppos.tolist(), rotationY=ang, metres=pc.tolist(), ground=pg, height=260, footprint=float(np.hypot(*e))),
             coitGround=float(gnd([0], [0])[0]), seaLevel=float(water_z*VEX*S), metre=S, radius=RM*S, trees=len(tb))
(OUT/'city.json').write_text(json.dumps(place, indent=1)); log(place)

# ---- write ------------------------------------------------------------------------------
class Glb:
    def __init__(s): s.b=bytearray(); s.v=[]; s.a=[]; s.m=[]; s.n=[]
    def acc(s, arr, typ, ct, target, norm=False):
        while len(s.b) % 4: s.b.append(0)
        s.v.append(dict(buffer=0, byteOffset=len(s.b), byteLength=arr.nbytes, target=target)); s.b += arr.tobytes()
        d = dict(bufferView=len(s.v)-1, componentType=ct, count=len(arr) if typ != 'SCALAR' else arr.size, type=typ)
        if norm: d['normalized'] = True
        if target == 34962 and typ == 'VEC3' and ct == 5126: d['min'] = arr.min(0).tolist(); d['max'] = arr.max(0).tolist()
        s.a.append(d); return len(s.a)-1
    def mesh(s, name, p, n, i=None, c=None, uv=None, **node):
        f = lambda a: np.ascontiguousarray(a, 'f4'); at = dict(POSITION=s.acc(f(p), 'VEC3', 5126, 34962), NORMAL=s.acc(f(n), 'VEC3', 5126, 34962))
        if uv is not None: at['TEXCOORD_0'] = s.acc(f(uv), 'VEC2', 5126, 34962)
        if c is not None: at['COLOR_0'] = s.acc(np.ascontiguousarray(np.c_[np.clip(c, 0, 1), np.ones(len(c))]*65535, 'u2'), 'VEC4', 5123, 34962, True)
        i = np.arange(len(p)) if i is None else i
        s.m.append(dict(name=name, primitives=[dict(attributes=at, indices=s.acc(np.ascontiguousarray(i, 'u4'), 'SCALAR', 5125, 34963))])); s.n.append(dict(name=name, mesh=len(s.m)-1, **node))
    def save(s, path):
        j = json.dumps(dict(asset=dict(version='2.0', generator='tools/map/build_map.py'), scene=0, scenes=[dict(nodes=list(range(len(s.n))))], nodes=s.n, meshes=s.m, accessors=s.a, bufferViews=s.v, buffers=[dict(byteLength=len(s.b))])).encode()
        j += b' '*(-len(j) % 4); s.b += b'\0'*(-len(s.b) % 4)
        import struct
        path.write_bytes(struct.pack('<4sII', b'glTF', 2, 28+len(j)+len(s.b)) + struct.pack('<II', len(j), 0x4E4F534A) + j + struct.pack('<II', len(s.b), 0x004E4942) + s.b)
log('uv range', buv.min(), buv.max()); buv = buv.clip(-16, 128); w = Glb()
ctr = bp[bi.reshape(-1, 3)].mean(1); TILE = 6.6     # tiles, so what is off screen is culled
tile = (np.floor(ctr[:, 0]/TILE)*100 + np.floor(ctr[:, 2]/TILE)).astype(int)
for n, t in enumerate(np.unique(tile)):
    f = bi.reshape(-1, 3)[tile == t]; u, inv = np.unique(f, return_inverse=True); w.mesh(f'buildings_{n}', bp[u], bn[u], inv.reshape(-1), bc[u], (buv[u]+16)/144)   # packed into [0, 1] so it can be quantised; City.tsx unpacks it
# Shadows are redrawn every frame, so they come from these plain blocks instead: main roof levels only.
sp, _, _, _, si = SB.arrays(); w.mesh('shadow', sp, np.tile([0., 1, 0], (len(sp), 1)), si); log('shadow tris', len(si)//3)
w.mesh('terrain', tp, tn, ti, uv=tuv)
pp, pn, pcq, puv, pi = PB.arrays(); w.mesh('piers', pp, pn, pi, pcq)
w.mesh('transamerica', tv, tnn, translation=ppos.tolist(), rotation=[0, math.sin(ang/2), 0, math.cos(ang/2)])
w.save(OUT/'city.raw.glb')
log('done')
