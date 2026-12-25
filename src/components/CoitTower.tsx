'use client';

import { ReactNode, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { asset } from '@/lib/asset';
import type { TowerModel } from '@/types';

const PROPS_URL = asset('/3d/props.glb');
const ORNAMENT_URL = asset('/3d/coit_ornament.glb');

/** Both towers stand on the plinth, and the ornament is scaled to the cache's height. */
const PLINTH_TOP = -0.99;
const ORNAMENT_SCALE = 1.98 / 131.8; // 131.8 mm to the parapet
const LED_MM = 34;

/** Grows its children up from the plinth when shown, and shrinks them away when not. */
function Swap({ shown, children }: { shown: boolean; children: ReactNode }) {
  const ref = useRef<THREE.Group>(null);
  const size = useRef(shown ? 1 : 0);
  useFrame((_, delta) => {
    if (!ref.current) return;
    size.current = THREE.MathUtils.damp(size.current, shown ? 1 : 0, shown ? 5 : 9, Math.min(delta, 0.1));
    ref.current.visible = size.current > 0.01;
    ref.current.scale.setScalar(Math.max(size.current, 0.001));
    ref.current.rotation.y = (1 - size.current) * Math.PI;
  });
  return <group ref={ref} position={[0, PLINTH_TOP, 0]}><group position={[0, -PLINTH_TOP, 0]}>{children}</group></group>;
}

/** The light-up ornament: PLA that glows from the LED in its base, brightest low down and through the arcade. */
function Ornament({ lit }: { lit: boolean }) {
  const { scene } = useGLTF(ORNAMENT_URL);
  const glow = useMemo(() => ({ value: 0 }), []);
  const lamp = useRef<THREE.PointLight>(null);
  const crown = useRef<THREE.PointLight>(null);

  // The packed mesh stores positions in a unit box; this matrix takes them back to millimetres.
  const unpack = useMemo(() => {
    const matrix = new THREE.Matrix4();
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (let n: THREE.Object3D | null = o; n && n !== scene; n = n.parent) {
        n.updateMatrix();
        matrix.premultiply(n.matrix);
      }
    });
    return { value: matrix };
  }, [scene]);

  const material = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.5, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uGlow = glow;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMm;\nvarying vec3 vMmNormal;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vMm = (UNPACK * vec4(position, 1.0)).xyz;
          vMmNormal = normal;`)
        .replace('#include <common>', '#include <common>\nuniform mat4 UNPACK;');
      shader.uniforms.UNPACK = unpack;
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMm;\nvarying vec3 vMmNormal;\nuniform float uGlow;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float up = vMm.y;
          float r = length(vMm.xz);
          float inward = r > 1.0 ? smoothstep(0.1, 0.7, -dot(normalize(vMmNormal.xz + 1e-5), vMm.xz / r)) : 0.0;
          float inner = 1.0 - smoothstep(15.5, 16.8, r);
          float shaft = exp(-pow((up - ${LED_MM.toFixed(1)}) / 34.0, 2.0));
          float arcade = smoothstep(88.0, 98.0, up) * (1.0 - smoothstep(126.0, 131.0, up));
          // The bore only shows through the arcade, so inner faces light up from there upwards.
          float g = 0.10 + 0.50 * shaft + max(inward, inner) * 1.3 * arcade;
          totalEmissiveRadiance += vec3(1.0, 0.56, 0.20) * g * uGlow;
        `);
    };
    return m;
  }, [glow, unpack]);

  useEffect(() => {
    scene.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      o.material = material;
      o.castShadow = true;
      o.receiveShadow = true;
    });
  }, [scene, material]);

  useFrame(({ clock }, delta) => {
    glow.value = THREE.MathUtils.damp(glow.value, lit ? 1 : 0, 2.5, Math.min(delta, 0.1));
    const flicker = 1 + 0.03 * Math.sin(clock.elapsedTime * 7) * Math.sin(clock.elapsedTime * 3.1);
    if (lamp.current) lamp.current.intensity = 1.3 * glow.value * flicker;
    if (crown.current) crown.current.intensity = 1.2 * glow.value * flicker;
  });

  return (
    <group position={[0, PLINTH_TOP, 0]} scale={ORNAMENT_SCALE}>
      <primitive object={scene} />
      {/* Spill on the hill and through the arcade; the glow in the walls is in the material. */}
      <pointLight ref={lamp} position={[0, 34, 0]} color="#ffa64d" distance={3.5} decay={1.6} intensity={0} />
      <pointLight ref={crown} position={[0, 112, 0]} color="#ffb35c" distance={3} decay={1.6} intensity={0} />
    </group>
  );
}

export default function CoitTower({ model }: { model: TowerModel }) {
  const root = useRef<THREE.Group>(null);
  const { nodes, animations } = useGLTF(PROPS_URL);
  const { actions } = useAnimations(animations, root);

  useEffect(() => {
    Object.values(actions).forEach((a) => a?.play());
    Object.values(nodes).forEach((n) => {
      if (n instanceof THREE.Mesh) { n.castShadow = !/clouds_(city|water)/.test(n.parent?.name + n.name); n.receiveShadow = true; }
    });
    // The plinth's normals are smoothed across its edges, which smears the lamp into a wedge.
    nodes.coit_base.traverse((o) => {
      if (o instanceof THREE.Mesh) o.material = new THREE.MeshStandardMaterial({ color: '#e0e0e0', roughness: 0.5, flatShading: true });
    });
  }, [actions, nodes]);

  return (
    <group ref={root}>
      <primitive object={nodes.coit_base} />
      <Swap shown={model === 'cache'}>
        <primitive object={nodes.Cylinder006} />
        <primitive object={nodes.top_cap} />
      </Swap>
      <Swap shown={model === 'ornament'}><Ornament lit={model === 'ornament'} /></Swap>
      <primitive object={nodes.clouds_city} />
      <primitive object={nodes.clouds_water034} />
      <primitive object={nodes.clouds_floating016} />
    </group>
  );
}

useGLTF.preload(PROPS_URL);
useGLTF.preload(ORNAMENT_URL);
