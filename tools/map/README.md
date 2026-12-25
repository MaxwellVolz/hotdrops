# City map

Builds the San Francisco scene in `public/3d` from public survey data. Nothing here runs at deploy time: the results are committed.

| Input (`raw/`) | Source | Used for |
| --- | --- | --- |
| `lidar.npz` | USGS 3DEP `CA_SanFrancisco_1_B23` (2023), read from the public EPT bucket by `fetch_lidar.py` | roof shapes, trees |
| `dem.tif` | USGS 1 m DEM, `x55y419 CA_SanFrancisco_B23` | ground |
| `bldg.geojson` | DataSF building footprints, `ynuv-fyni` | building outlines |
| `osm.json` | OpenStreetMap through Overpass | streets, parks, piers, the Transamerica footprint |

The Transamerica and Coit Tower ornaments come from the STLs in `~/_art`. `source/north_beach_web.glb` is the original Blender export; the Coit Cache model and the clouds are still taken from it.

## Frame

- Origin at Coit Tower (37.80238, -122.40582). x east, y up, z south. 1 m = 0.013763606 units, the scale of the original map
- Ground heights are stretched 1.5 times, as before. Building heights are true
- The hilltop is levelled for 27 m round Coit Tower, so the oversized tower has flat ground to stand on
- Coit Tower itself is the product, so it is drawn about 2.3 times life size. The Transamerica Pyramid is at true scale, on its real footprint, wings facing east and west

## Rebuild

```bash
./fetch_inputs.sh
python fetch_lidar.py 8 go          # about 93 million points; writes raw/lidar.npz
python build_map.py raw out ~/_art  # about 30 s
python build_ornament.py ~/_art/coit_tower_ornament out
node extract_props.mjs source/north_beach_web.glb out/props.raw.glb
cd ../.. && tools/map/pack.sh tools/map/out
```

Python needs numpy, scipy, shapely, trimesh, laspy, lazrs, rasterio, pyproj, mapbox_earcut, fast-simplification, pillow and requests. `extract_props.mjs` needs `@gltf-transform/core` and `@gltf-transform/functions`.

Each roof is split into flat levels from the LiDAR heights and extruded. Pitched roofs therefore come out as steps. Windows are not modelled: they are drawn by the shader in `src/components/City.tsx`, from the bay and storey numbers the build stores in `uv`.
