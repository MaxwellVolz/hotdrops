'use client';

import { useEffect, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import type { OrbitControls as Controls } from 'three-stdlib';
import * as THREE from 'three';
import { useLoading } from '@/contexts/LoadingContext';
import { PYRAMID_CENTRE } from './City';
import type { Landmark } from '@/types';

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** What the camera looks at for each landmark, and where it stands to do it. */
const VIEWS: Record<Landmark, { target: THREE.Vector3; from: THREE.Vector3 }> = {
  coit: { target: V(0, 0, 0), from: V(-2.3, 0.95, -2.7) },
  transamerica: { target: V(...PYRAMID_CENTRE).add(V(0, 0.25, 0)), from: V(...PYRAMID_CENTRE).add(V(-3.2, 1.7, -4.3)) },
};
const START = V(-12, 13, -15);

export default function CameraRig({ focus }: { focus: Landmark }) {
  const controls = useRef<Controls>(null);
  const { camera } = useThree();
  const { isLoaded } = useLoading();
  const flight = useRef<{ t: number; seconds: number; arc: number; from: THREE.Vector3; fromTarget: THREE.Vector3; to: Landmark } | null>(null);
  const arrived = useRef(false);

  useEffect(() => {
    if (!isLoaded || !controls.current) return;
    const intro = !arrived.current;
    arrived.current = true;
    flight.current = {
      t: 0,
      seconds: intro ? 2.5 : 2.2,
      arc: intro ? 0 : 0.9,
      from: intro ? START.clone() : camera.position.clone(),
      fromTarget: controls.current.target.clone(),
      to: focus,
    };
  }, [focus, isLoaded, camera]);

  useFrame((_, delta) => {
    const f = flight.current;
    const c = controls.current;
    if (!f || !c) return;
    f.t = Math.min(1, f.t + Math.min(delta, 0.05) / f.seconds);
    const k = f.arc ? THREE.MathUtils.smootherstep(f.t, 0, 1) : 1 - Math.pow(1 - f.t, 3);
    const view = VIEWS[f.to];
    c.target.lerpVectors(f.fromTarget, view.target, k);
    camera.position.lerpVectors(f.from, view.from, k);
    camera.position.y += Math.sin(k * Math.PI) * f.arc;
    camera.lookAt(c.target);
    if (f.t === 1) flight.current = null;
  });

  return (
    <OrbitControls
      ref={controls}
      // Grabbing the scene takes over from a flight in progress.
      onStart={() => { flight.current = null; }}
      enablePan
      enableZoom
      enableRotate
      minDistance={0.5}
      maxDistance={26}
      maxPolarAngle={Math.PI / 2}
      autoRotate
      autoRotateSpeed={-0.2}
    />
  );
}
