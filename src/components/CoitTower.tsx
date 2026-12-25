'use client';

import { ReactNode, useEffect, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useAnimations, useGLTF } from '@react-three/drei';
import * as THREE from 'three';
import { asset } from '@/lib/asset';
import { HILLTOP_Y } from './City';
import Hotspot from './Hotspot';
import LightUp from './LightUp';
import type { TowerModel } from '@/types';

const PROPS_URL = asset('/3d/props.glb');
const ORNAMENT_URL = asset('/3d/coit_ornament.glb');

/** The ornament is scaled to the cache's height. */
const ORNAMENT_SCALE = 1.98 / 131.8; // 131.8 mm to the parapet
const GLOW = `
  // Light on a wall 16 mm from a small lamp, plus what bounces along the white bore.
  float direct = pow(1.0 + h * h / 256.0, -1.5);
  float bounce = 0.30 * exp(-abs(h) / 42.0);
  // Faces that look inward show through the arcade, and are lit by what comes up the bore.
  float inward = r > 1.0 ? smoothstep(0.1, 0.7, -dot(normalize(vMmNormal.xz + 1e-5), vMm.xz / r)) : 0.0;
  float inner = max(inward, 1.0 - smoothstep(15.5, 16.8, r));
  float arcade = smoothstep(88.0, 98.0, vMm.y) * (1.0 - smoothstep(126.0, 131.0, vMm.y));
  g = 0.95 * direct + bounce + inner * arcade * 1.5 * exp(-abs(h) / 60.0);
`;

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
      <Swap shown={model === 'ornament'}>
        <group position={[0, HILLTOP_Y, 0]}>
          <LightUp url={ORNAMENT_URL} scale={ORNAMENT_SCALE} lift={52} glowGlsl={GLOW} lit={model === 'ornament'} />
        </group>
      </Swap>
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
