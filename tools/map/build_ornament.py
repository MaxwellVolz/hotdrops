"""Build coit_ornament.raw.glb: the light-up ornament's shell and its LED cap, in millimetres, y up.

Usage: build_ornament.py <coit_tower_ornament folder> <out dir>
Both STLs are in print orientation, which is also how they assemble: the cap stands on z = 0 and
the shell sits on its 1.6 mm flange (FL in the ornament's build.py; CoitTower.tsx adds that).
"""
import sys
import fast_simplification, numpy as np, trimesh
from pathlib import Path
src, out = Path(sys.argv[1]), Path(sys.argv[2])
scene = trimesh.Scene()
for name, faces in (('tower', None), ('cap', 14000)):
    m = trimesh.load(src/f'coit_tower_ornament_{name}.stl'); m.merge_vertices()
    if faces: m = trimesh.Trimesh(*fast_simplification.simplify(m.vertices.astype('f4'), m.faces, target_count=faces))
    m = trimesh.graph.smooth_shade(m, angle=np.radians(30))
    m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2, [1, 0, 0]))
    m.visual = trimesh.visual.ColorVisuals(); n = m.vertex_normals.copy(); v = m.vertices
    if name == 'cap':
        # The clip narrows in 0.1 mm printed steps. Lit as ledges they sparkle, so shade them as one smooth wall.
        r = np.maximum(np.hypot(v[:, 0], v[:, 2]), 1e-6); clip = (v[:, 1] > 5.7) & (v[:, 1] < 24.5) & (r > 5) & (r < 9.5) & (np.abs(n[:, 1]) > .15)
        side = np.where(r > (r[clip].min()+r[clip].max())/2, 1, -1)
        n[clip] = np.c_[v[:, 0]/r*side, 0*r, v[:, 2]/r*side][clip]; m.vertex_normals = n; print('smoothed', clip.sum())
    scene.add_geometry(m, node_name=name, geom_name=name); print(name, len(m.faces), m.bounds.round(1).tolist())
(out/'coit_ornament.raw.glb').write_bytes(trimesh.exchange.gltf.export_glb(scene, include_normals=True))
