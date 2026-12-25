#!/bin/sh
# Download the ground, footprint and street data into raw/. The LiDAR has its own script.
set -e
mkdir -p raw
curl -fL -o raw/dem.tif https://prd-tnm.s3.amazonaws.com/StagedProducts/Elevation/1m/Projects/CA_SanFrancisco_B23/TIFF/USGS_1M_10_x55y419_CA_SanFrancisco_B23.tif
curl -fLG -o raw/bldg.geojson https://data.sf.gov/resource/ynuv-fyni.geojson \
  --data-urlencode '$limit=20000' --data-urlencode '$select=area_id,sf16_bldgid,hgt_median_m,gnd_min_m,shape' \
  --data-urlencode "\$where=intersects(shape,'POLYGON((-122.4230 37.7886,-122.3885 37.7886,-122.3885 37.8161,-122.4230 37.8161,-122.4230 37.7886))')"
curl -f -A 'map-build/1.0' -o raw/osm.json https://overpass-api.de/api/interpreter --data-urlencode 'data=[out:json][timeout:90][bbox:37.7886,-122.4230,37.8161,-122.3885];(way[highway];way[leisure];way[landuse];way[natural];way[man_made=pier];relation[leisure];relation[man_made=pier];relation[natural];way["railway"="tram"];way[building~"."][name~"Transamerica|Coit|Ferry"];relation[building][name~"Transamerica|Coit|Ferry"];);out geom;'
