#!/bin/sh
# Compress the raw meshes and copy the results into public/3d. Usage: pack.sh <out dir>
set -e
gt="${GLTF_TRANSFORM:-npx --yes @gltf-transform/cli@4.2.1}"
for m in city coit_ornament transamerica_ornament props; do
  $gt weld "$1/$m.raw.glb" "$1/$m.w.glb"
  $gt meshopt "$1/$m.w.glb" "public/3d/$m.glb" --level high --quantize-position 16 --quantize-texcoord 14 --quantize-normal 8 --quantize-color 8
done
cp "$1/ground.webp" "$1/trees.bin" public/3d/
cp "$1/city.json" src/data/city.json
ls -la public/3d
