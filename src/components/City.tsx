'use client';

import { useCallback, useEffect, useMemo, useRef } from 'react';
import { useFrame, useLoader } from '@react-three/fiber';
import { useGLTF, useTexture } from '@react-three/drei';
import * as THREE from 'three';
import { mergeVertices } from 'three-stdlib';
import { asset } from '@/lib/asset';
import { night } from '@/lib/daylight';
import city from '@/data/city.json';
import Hotspot from './Hotspot';
import LightUp from './LightUp';
import type { Landmark } from '@/types';

const CITY_URL = asset('/3d/city.glb');
const GROUND_URL = asset('/3d/ground.webp');
const PYRAMID_URL = asset('/3d/transamerica_ornament.glb');
const TREES_URL = asset('/3d/trees.bin');

/** Height of the levelled hilltop, in scene units: where the foot of the tower stands. */
export const HILLTOP_Y = -0.99;
const VERTICAL_STRETCH = 1.5;
const CITY_Y = HILLTOP_Y - city.coitGround * VERTICAL_STRETCH * city.metre;

const [PX, PY, PZ] = city.pyramid.position;
const PYRAMID_HEIGHT = city.pyramid.height * city.metre;
export const PYRAMID_CENTRE: [number, number, number] = [PX, CITY_Y + PY + PYRAMID_HEIGHT * 0.48, PZ];

/** The Transamerica ornament stands 152.4 mm tall with its cap on. */
const PYRAMID_SCALE = PYRAMID_HEIGHT / 152.4;
const PYRAMID_GLOW = `
  // Light from a small lamp on a wall r mm away, plus what bounces up the narrowing bore.
  float direct = 256.0 * r * pow(r * r + h * h, -1.5);
  float bounce = 0.42 * exp(-abs(h) / 48.0);
  // vShine is the wall's measured thickness: the window bands are the thinnest, so the brightest.
  g = (direct + bounce) * mix(0.2, 0.95, vShine);
`;

/**
 * Facades are drawn in the shader. The generator stores (bay, storey) in uv for every wall, with a
 * negative bay on roofs and on walls too short for a window. See tools/map/build_map.py.
 */
function buildingMaterial() {
  const material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = night;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vFacade;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFacade = uv * 144.0 - 16.0;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec2 vFacade;
        uniform float uNight;
        float facadeGlass = 0.0;
        float facadeHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      `)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec2 fw = fwidth(vFacade);
        vec2 cell = fract(vFacade);
        vec2 room = floor(vFacade);
        float isWall = step(0.0, vFacade.x) * step(0.05, vFacade.y);
        // Shop fronts at street level, punched windows above.
        float street = 1.0 - step(1.0, vFacade.y);
        vec2 lo = mix(vec2(0.24, 0.26), vec2(0.10, 0.08), street);
        vec2 hi = mix(vec2(0.76, 0.80), vec2(0.90, 0.72), street);
        vec2 e = max(fw, vec2(0.001));
        vec2 inside = smoothstep(lo - e, lo + e, cell) * (1.0 - smoothstep(hi - e, hi + e, cell));
        // Far away the grid is finer than a pixel: fade to its average instead of shimmering.
        float blur = smoothstep(0.35, 0.9, max(fw.x, fw.y));
        facadeGlass = isWall * mix(inside.x * inside.y, 0.28, blur);
        vec3 glass = mix(vec3(0.035, 0.05, 0.07), diffuseColor.rgb * 0.18, 0.4);
        float ledge = isWall * (1.0 - blur) * (1.0 - smoothstep(0.05, 0.05 + e.y, cell.y));
        diffuseColor.rgb = mix(diffuseColor.rgb * (1.0 - 0.22 * ledge), glass, facadeGlass);
      `)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor, 0.22, facadeGlass);
      `)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float pick = facadeHash(room + floor(vColor.rg * 255.0));
        float lit = mix(step(0.62, pick), 0.38, blur);
        vec3 lamp = mix(vec3(1.0, 0.62, 0.28), vec3(1.0, 0.86, 0.62), fract(pick * 17.0));
        totalEmissiveRadiance += lamp * lit * facadeGlass * uNight * 0.9;
      `);
  };
  return material;
}

function waterMaterial() {
  const time = { value: 0 };
  const material = new THREE.MeshStandardMaterial({ color: '#17518c', roughness: 0.28, metalness: 0.1 });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uTime = time;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvSea = position.xy;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vSea;\nuniform float uTime;')
      .replace('#include <normal_fragment_maps>', `
        vec2 wave = vec2(0.0);
        float fade = 1.0 - smoothstep(0.02, 0.2, length(fwidth(vSea)));
        for (int i = 0; i < 5; i++) {
          float a = float(i) * 1.9 + 0.4;
          vec2 dir = vec2(cos(a), sin(a));
          float k = 7.0 + float(i) * 6.0;
          wave += dir * cos(dot(vSea, dir) * k + uTime * (0.7 + 0.25 * float(i)));
        }
        normal = normalize(normal + (viewMatrix * vec4(wave.x, 0.0, -wave.y, 0.0)).xyz * 0.022 * fade);
      `);
  };
  return { material, time };
}

/** A low sphere with shared corners: a sixth of the vertices of the stock one, times ten thousand trees. */
function ball(radius: number, detail: number) {
  const g = new THREE.IcosahedronGeometry(radius, detail);
  g.deleteAttribute('uv');
  g.deleteAttribute('normal'); // flat shading works it out per face
  const merged = mergeVertices(g, 1e-3);
  merged.computeVertexNormals();
  return merged;
}

function Trees() {
  const data = useLoader(THREE.FileLoader, TREES_URL, (l) => {
    (l as THREE.FileLoader).setResponseType('arraybuffer');
  }) as unknown as ArrayBuffer;

  const [mesh, caster] = useMemo(() => {
    // Five floats a tree: base x, y, z, height, crown radius.
    const t = new Float32Array(data);
    const spots: number[] = [];
    // Keep clear of the oversized tower.
    for (let i = 0; i < t.length; i += 5) if (Math.hypot(t[i], t[i + 2]) > 0.55) spots.push(i);

    const crown = ball(1, 1);
    const m = new THREE.InstancedMesh(
      crown,
      new THREE.MeshStandardMaterial({ roughness: 0.95, flatShading: true }),
      spots.length,
    );
    const matrix = new THREE.Matrix4();
    const turn = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const color = new THREE.Color();
    spots.forEach((i, n) => {
      const [x, y, z, h, r] = t.subarray(i, i + 5);
      const tall = Math.min(h * 0.42, r * 1.7);
      const jitter = Math.abs(Math.sin(i * 12.9898) * 43758.5453) % 1;
      matrix.compose(
        new THREE.Vector3(x, y + h - tall, z),
        turn.setFromAxisAngle(up, jitter * 6.28),
        new THREE.Vector3(r, tall, r),
      );
      m.setMatrixAt(n, matrix);
      m.setColorAt(n, color.setHSL(0.26 + jitter * 0.08, 0.32 + jitter * 0.12, 0.25 + jitter * 0.1));
    });
    m.receiveShadow = true;
    m.computeBoundingSphere();
    // Shadows are redrawn every frame, so they come from a 20-sided crown that is never seen itself.
    const c = new THREE.InstancedMesh(
      ball(1.05, 0),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }),
      spots.length,
    );
    c.instanceMatrix = m.instanceMatrix;
    c.castShadow = true;
    c.computeBoundingSphere();
    return [m, c];
  }, [data]);

  useEffect(() => () => {
    for (const m of [mesh, caster]) { m.geometry.dispose(); (m.material as THREE.Material).dispose(); }
  }, [mesh, caster]);
  return <><primitive object={mesh} /><primitive object={caster} /></>;
}

export default function City({ focus, onFocus }: { focus: Landmark; onFocus: (l: Landmark) => void }) {
  const { scene } = useGLTF(CITY_URL);
  const ground = useTexture(GROUND_URL);
  const water = useMemo(waterMaterial, []);
  const hovered = useRef(false);
  const onHover = useCallback((on: boolean) => { hovered.current = on; }, []);

  useMemo(() => {
    ground.colorSpace = THREE.SRGBColorSpace;
    ground.flipY = false;
    ground.anisotropy = 8;
    ground.needsUpdate = true;
    const buildings = buildingMaterial();
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.castShadow = true;
      o.receiveShadow = true;
      const name = o.name || o.parent?.name || '';
      if (name.startsWith('buildings')) { o.material = buildings; o.castShadow = false; }
      // Simplified blocks that only ever cast shadows.
      else if (name === 'shadow') { o.material = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false }); o.receiveShadow = false; }
      else if (name === 'terrain') { o.material = new THREE.MeshStandardMaterial({ map: ground, roughness: 0.95 }); o.castShadow = false; }
      else if (name === 'piers') o.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9 });
    });
  }, [scene, ground]);

  useFrame((_, delta) => {
    water.time.value += delta;
  });

  return (
    <group position={[0, CITY_Y, 0]}>
      <primitive object={scene} />
      <Trees />
      <group position={[PX, PY, PZ]} rotation={[0, city.pyramid.rotationY, 0]}>
        <LightUp
          url={PYRAMID_URL}
          scale={PYRAMID_SCALE}
          lift={44}
          glowGlsl={PYRAMID_GLOW}
          shine
          lit
          replay={focus === 'transamerica'}
          offset={8}
          hue={0.58}
          highlight={hovered}
        />
      </group>
      <Hotspot
        active={focus !== 'transamerica'}
        onSelect={() => { hovered.current = false; onFocus('transamerica'); }}
        onHover={onHover}
        position={[PX, PY + PYRAMID_HEIGHT / 2, PZ]}
      >
        <cylinderGeometry args={[0.14, 0.62, PYRAMID_HEIGHT * 1.04, 8]} />
      </Hotspot>
      <mesh rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.6 * city.metre, 0]} material={water.material} receiveShadow>
        <circleGeometry args={[city.radius + 1.2, 128]} />
      </mesh>
    </group>
  );
}

useGLTF.preload(CITY_URL);
useGLTF.preload(PYRAMID_URL);
