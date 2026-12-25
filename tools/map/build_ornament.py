"""Build the light-up ornaments, <name>_ornament.raw.glb: the shell and its LED cap, in millimetres, y up.

Usage: build_ornament.py <folder of ornament projects> <out dir>
The STLs are in print orientation, which is also how they assemble: the cap stands on z = 0 and
the shell sits on its 1.6 mm flange (FL in the ornaments' build.py; LightUp.tsx adds that).
"""
import sys
import fast_simplification, numpy as np, trimesh
from pathlib import Path
art, out = Path(sys.argv[1]), Path(sys.argv[2])


def shine(m):
    """How much light each face of a shell lets out, 0 to 1: measured wall thickness, thin is bright.
    0.8 mm (behind a window) is 1, 2 mm is about 0.25. Faces that look inward are lit directly: 1."""
    c, n = m.triangles_center, m.face_normals
    out_facing = (c[:, :2]*n[:, :2]).sum(1) > 0
    t = np.full(len(c), 9.)
    hit, ray, _ = m.ray.intersects_location(c - n*1e-3, -n, multiple_hits=True)
    np.minimum.at(t, ray, np.linalg.norm(hit - c[ray], axis=1))
    print('wall mm', np.percentile(t[out_facing], [5, 25, 50, 75, 95]).round(2).tolist())
    return np.where(out_facing, np.exp(-(t - .8).clip(0)/.87), 1)


for name in ('coit_tower', 'transamerica'):
    scene = trimesh.Scene()
    for part, faces in (('tower', None), ('cap', 14000)):
        m = trimesh.load(art/f'{name}_ornament/{name}_ornament_{part}.stl'); m.merge_vertices()
        if faces: m = trimesh.Trimesh(*fast_simplification.simplify(m.vertices.astype('f4'), m.faces, target_count=faces))
        s = shine(m) if name == 'transamerica' and part == 'tower' else None
        if s is None: m = trimesh.graph.smooth_shade(m, angle=np.radians(30))
        else: m.unmerge_vertices()          # flat faces, each with its own brightness; pack.sh welds what is equal
        m.apply_transform(trimesh.transformations.rotation_matrix(-np.pi/2, [1, 0, 0]))
        n = (m.vertex_normals if s is None else np.repeat(m.face_normals, 3, 0)).copy(); v = m.vertices
        m.visual = trimesh.visual.ColorVisuals()
        if part == 'cap':
            # The clip narrows in 0.1 mm printed steps. Lit as ledges they sparkle, so shade them as one smooth wall.
            r = np.maximum(np.hypot(v[:, 0], v[:, 2]), 1e-6); clip = (v[:, 1] > 5.7) & (v[:, 1] < 24.5) & (r > 5) & (r < 9.5) & (np.abs(n[:, 1]) > .15)
            side = np.where(r > (r[clip].min()+r[clip].max())/2, 1, -1)
            n[clip] = np.c_[v[:, 0]/r*side, 0*r, v[:, 2]/r*side][clip]
        if s is not None:
            g = np.repeat((s*255).round().astype('u1'), 3)
            m.visual = trimesh.visual.ColorVisuals(m, vertex_colors=np.c_[g, g, g, np.full(len(g), 255, 'u1')])
        m.vertex_normals = n
        scene.add_geometry(m, node_name=part, geom_name=part); print(name, part, len(m.faces), m.bounds.round(1).tolist())
    (out/f'{name.split("_")[0]}_ornament.raw.glb').write_bytes(trimesh.exchange.gltf.export_glb(scene, include_normals=True))
