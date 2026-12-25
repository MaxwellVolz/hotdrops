'use client';

import { ReactNode, useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { asset } from '@/lib/asset';
import { HILLTOP_Y } from './City';
import Hotspot from './Hotspot';
import type { TowerModel } from '@/types';

const PROPS_URL = asset('/3d/props.glb');
const ORNAMENT_URL = asset('/3d/coit_ornament.glb');

/** The ornament is scaled to the cache's height. Its parts are in millimetres, from its build.py. */
const ORNAMENT_SCALE = 1.98 / 131.8; // 131.8 mm to the parapet
const FLANGE = 1.6; // the shell sits on the cap's flange
const LED = { base: 5.0, shoulder: 27.2, top: 37.6, body: 5.5, lens: 5.45 }; // body as gripped: the clip's bore is 5.55
const LENS_MIDDLE = (LED.shoulder + LED.top) / 2;

/** The reveal: the shell lifts off its cap to show the light, then goes back. Seconds, and millimetres. */
const REVEAL = { closed: 5, up: 2, open: 3.5, down: 2, lift: 52, headStart: 1.5 };
const CYCLE = REVEAL.closed + REVEAL.up + REVEAL.open + REVEAL.down;
function liftAt(seconds: number) {
  const t = (seconds % CYCLE) - REVEAL.closed;
  const up = THREE.MathUtils.smootherstep(t, 0, REVEAL.up);
  const down = THREE.MathUtils.smootherstep(t, REVEAL.up + REVEAL.open, REVEAL.up + REVEAL.open + REVEAL.down);
  return REVEAL.lift * (up - down);
}

/** Grows its children up from the ground when shown, and shrinks them away when not. */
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
  return <group ref={ref} position={[0, HILLTOP_Y, 0]}><group position={[0, -HILLTOP_Y, 0]}>{children}</group></group>;
}

/** The bought light: a metal cylinder with a clear dome, clipped into the cap. */
function Led({ glow }: { glow: { value: number } }) {
  const bulb = useRef<THREE.MeshBasicMaterial>(null);
  const dome = LED.top - LED.shoulder - LED.lens;
  useFrame(() => { bulb.current?.color.setRGB(0.5, 0.48, 0.45).lerp(LIT, glow.value); });
  const lens = useMemo(() => {
    const points = [new THREE.Vector2(LED.lens, 0), new THREE.Vector2(LED.lens, dome)];
    for (let i = 1; i <= 10; i++) {
      const a = (i / 10) * (Math.PI / 2);
      points.push(new THREE.Vector2(Math.cos(a) * LED.lens, dome + Math.sin(a) * LED.lens));
    }
    return points;
  }, [dome]);
  return (
    <>
      <mesh position={[0, (LED.base + LED.shoulder) / 2, 0]}>
        <cylinderGeometry args={[LED.body, LED.body, LED.shoulder - LED.base, 40]} />
        <meshStandardMaterial color="#c3c8d0" metalness={0.75} roughness={0.3} />
      </mesh>
      <mesh position={[0, LED.shoulder, 0]}>
        <latheGeometry args={[lens, 32]} />
        <meshBasicMaterial ref={bulb} toneMapped={false} />
      </mesh>
    </>
  );
}
const LIT = new THREE.Color(2.4, 1.75, 1.0);

/** The light-up ornament. The LED stands still in the cap, and the shell glows by how far each spot is from it. */
function Ornament({ lit }: { lit: boolean }) {
  const { nodes } = useGLTF(ORNAMENT_URL);
  const glow = useMemo(() => ({ value: 0 }), []);
  /** Height of the lens measured up the shell. It drops as the shell lifts. */
  const lensAt = useMemo(() => ({ value: LENS_MIDDLE - FLANGE }), []);
  const lamp = useRef<THREE.PointLight>(null);
  const shell = useRef<THREE.Group>(null);
  const clock = useRef(REVEAL.headStart);
  const still = useRef(false);

  useEffect(() => { still.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches; }, []);
  useEffect(() => { if (lit) clock.current = REVEAL.headStart; }, [lit]);

  const shellMaterial = useMemo(() => {
    // The packed mesh stores positions in a unit box; this matrix takes them back to millimetres.
    const unpack = new THREE.Matrix4();
    nodes.tower.traverse((o) => {
      if (!(o instanceof THREE.Mesh)) return;
      for (let n: THREE.Object3D | null = o; n; n = n === nodes.tower ? null : n.parent) {
        n.updateMatrix();
        unpack.premultiply(n.matrix);
      }
    });
    const m = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.5, side: THREE.DoubleSide });
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uGlow = glow;
      shader.uniforms.uLens = lensAt;
      shader.uniforms.uUnpack = { value: unpack };
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uUnpack;\nvarying vec3 vMm;\nvarying vec3 vMmNormal;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vMm = (uUnpack * vec4(position, 1.0)).xyz;
          vMmNormal = normal;`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vMm;\nvarying vec3 vMmNormal;\nuniform float uGlow;\nuniform float uLens;')
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float h = vMm.y - uLens;
          // Light on a wall 16 mm from a small lamp, plus what bounces along the white bore.
          float direct = pow(1.0 + h * h / 256.0, -1.5);
          float bounce = 0.30 * exp(-abs(h) / 42.0);
          // Faces that look inward show through the arcade, and are lit by what comes up the bore.
          float r = length(vMm.xz);
          float inward = r > 1.0 ? smoothstep(0.1, 0.7, -dot(normalize(vMmNormal.xz + 1e-5), vMm.xz / r)) : 0.0;
          float inner = max(inward, 1.0 - smoothstep(15.5, 16.8, r));
          float arcade = smoothstep(88.0, 98.0, vMm.y) * (1.0 - smoothstep(126.0, 131.0, vMm.y));
          float g = 0.95 * direct + bounce + inner * arcade * 1.5 * exp(-abs(h) / 60.0);
          totalEmissiveRadiance += vec3(1.0, 0.56, 0.20) * g * uGlow;
        `);
    };
    return m;
  }, [nodes, glow, lensAt]);

  useEffect(() => {
    const capMaterial = new THREE.MeshStandardMaterial({ color: '#efe9de', roughness: 0.55 });
    for (const [part, material] of [[nodes.tower, shellMaterial], [nodes.cap, capMaterial]] as const) {
      part.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        o.material = material;
        o.castShadow = true;
        o.receiveShadow = true;
      });
    }
    return () => { capMaterial.dispose(); shellMaterial.dispose(); };
  }, [nodes, shellMaterial]);

  useFrame((_, delta) => {
    const dt = Math.min(delta, 0.1);
    if (lit && !still.current) clock.current += dt;
    const lift = still.current ? 0 : liftAt(clock.current);
    glow.value = THREE.MathUtils.damp(glow.value, lit ? 1 : 0, 2.5, dt);
    lensAt.value = LENS_MIDDLE - FLANGE - lift;
    if (shell.current) shell.current.position.y = FLANGE + lift;
    // Behind the shell only a little gets out; bare, the lamp lights the hilltop.
    if (lamp.current) lamp.current.intensity = glow.value * THREE.MathUtils.lerp(0.5, 2, lift / REVEAL.lift);
  });

  return (
    <group position={[0, HILLTOP_Y, 0]} scale={ORNAMENT_SCALE}>
      <group ref={shell} position={[0, FLANGE, 0]}><primitive object={nodes.tower} /></group>
      <primitive object={nodes.cap} />
      <Led glow={glow} />
      <pointLight ref={lamp} position={[0, LENS_MIDDLE, 0]} color="#ffa64d" distance={3.5} decay={1.6} intensity={0} />
    </group>
  );
}

interface CoitTowerProps {
  model: TowerModel;
  focused: boolean;
  onFocus: () => void;
}

export default function CoitTower({ model, focused, onFocus }: CoitTowerProps) {
  const root = useRef<THREE.Group>(null);
  const { nodes, animations } = useGLTF(PROPS_URL);
  const { actions } = useAnimations(animations, root);

  useEffect(() => {
    Object.values(actions).forEach((a) => a?.play());
    Object.values(nodes).forEach((n) => {
      if (n instanceof THREE.Mesh) { n.castShadow = !/clouds_(city|water)/.test(n.parent?.name + n.name); n.receiveShadow = true; }
    });
  }, [actions, nodes]);

  return (
    <group ref={root}>
      <Swap shown={model === 'cache'}>
        <primitive object={nodes.Cylinder006} />
        <primitive object={nodes.top_cap} />
      </Swap>
      <Swap shown={model === 'ornament'}><Ornament lit={model === 'ornament'} /></Swap>
      <group position={[0, 0.8, 0]}>
        <primitive object={nodes.clouds_city} />
        <primitive object={nodes.clouds_water034} />
      </group>
      <Hotspot active={!focused} onSelect={onFocus} position={[0, HILLTOP_Y + 1.05, 0]}>
        <cylinderGeometry args={[0.36, 0.36, 2.1, 12]} />
      </Hotspot>
      <primitive object={nodes.clouds_floating016} />
    </group>
  );
}

useGLTF.preload(PROPS_URL);
useGLTF.preload(ORNAMENT_URL);
