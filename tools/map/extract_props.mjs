// Keep the hand-made parts of the original Blender export (Coit Cache, clouds and
// their animations) and drop the old terrain, water, buildings and plinth.
// Also pushes the cloud bank out to the edge of the new map.
// Usage: node extract_props.mjs <old.glb> <props.raw.glb>   (needs @gltf-transform/core and /functions)
import { NodeIO } from '@gltf-transform/core';
import { prune } from '@gltf-transform/functions';
const [src, out] = process.argv.slice(2);
const io = new NodeIO();
const doc = await io.read(src);
for (const n of doc.getRoot().listNodes()) if (/^(Terrain|water|buildings|coit_base)/.test(n.getName())) n.dispose();

// The cloud bank ringed a map 15 units wide; the new one is 19.6. Each cloud lump is its own
// 80-triangle icosphere (240 loose vertices), so move every lump out past the new edge.
const EDGE = 20.4, GROW = 1.4, LUMP = 240;
for (const n of doc.getRoot().listNodes()) {
  if (!/^clouds_(city|water)/.test(n.getName())) continue;
  const m = n.getMatrix();
  const pos = n.getMesh().listPrimitives()[0].getAttribute('POSITION');
  const p = Array.from({ length: pos.getCount() }, (_, i) => {
    const [x, y, z] = pos.getElement(i, []);
    return [0, 1, 2].map((k) => m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]);
  });
  for (let i = 0; i < p.length; i += LUMP) {
    const lump = p.slice(i, i + LUMP);
    const c = [0, 1, 2].map((k) => lump.reduce((a, v) => a + v[k], 0) / lump.length);
    const size = Math.max(...lump.map((v) => Math.hypot(v[0] - c[0], v[2] - c[2]))) * GROW;
    const far = Math.hypot(c[0], c[2]);
    const to = Math.max(far * 1.35, EDGE + size) / far;
    lump.forEach((v, j) => pos.setElement(i + j, [
      c[0] * to + (v[0] - c[0]) * GROW, c[1] - 0.6 + (v[1] - c[1]) * GROW, c[2] * to + (v[2] - c[2]) * GROW,
    ]));
  }
  // Positions are in scene space now. The lumps are flat shaded: rebuild the normals per face.
  n.setTranslation([0, 0, 0]).setRotation([0, 0, 0, 1]).setScale([1, 1, 1]);
  const prim = n.getMesh().listPrimitives()[0];
  const nor = prim.getAttribute('NORMAL'), idx = prim.getIndices();
  for (let i = 0; i < idx.getCount(); i += 3) {
    const t = [0, 1, 2].map((k) => idx.getScalar(i + k)), [a, b, c] = t.map((v) => pos.getElement(v, []));
    const u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - a[k]);
    const x = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]], l = Math.hypot(...x) || 1;
    t.forEach((v) => nor.setElement(v, x.map((q) => q / l)));
  }
}
await doc.transform(prune());
await io.write(out, doc);
