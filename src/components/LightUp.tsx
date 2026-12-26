'use client';

import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import * as THREE from 'three';

/** Sizes in millimetres, from the ornaments' build.py. Both ornaments take the same light in the same cap. */
const FLANGE = 1.6; // the shell sits on the cap's flange
const LED = { base: 5.0, shoulder: 27.2, top: 37.6, body: 5.5, lens: 5.45 }; // body as gripped: the clip's bore is 5.55
const LENS_MIDDLE = (LED.shoulder + LED.top) / 2;

/** The light drifts once round the colour wheel in this many seconds. */
const COLOUR_CYCLE = 40;
const OFF = new THREE.Color(0.5, 0.48, 0.45);

/** The reveal: the shell lifts off its cap to show the light, then goes back. Seconds. */
const REVEAL = { closed: 5, up: 2, open: 3.5, down: 2, headStart: 1.5 };
const CYCLE = REVEAL.closed + REVEAL.up + REVEAL.open + REVEAL.down;
function openAt(seconds: number) {
  const t = (seconds % CYCLE) - REVEAL.closed;
  const up = THREE.MathUtils.smootherstep(t, 0, REVEAL.up);
  const down = THREE.MathUtils.smootherstep(t, REVEAL.up + REVEAL.open, REVEAL.up + REVEAL.open + REVEAL.down);
  return up - down;
}

/** The bought light: a metal cylinder with a clear dome, clipped into the cap. */
function Led({ glow, colour }: { glow: { value: number }; colour: { value: THREE.Color } }) {
  const bulb = useRef<THREE.MeshBasicMaterial>(null);
  const dome = LED.top - LED.shoulder - LED.lens;
  const lit = useMemo(() => new THREE.Color(), []);
  useFrame(() => {
    // Paler and brighter than what it lights, as a bare bulb looks.
    lit.copy(colour.value).multiplyScalar(1.5).addScalar(0.1);
    bulb.current?.color.copy(OFF).lerp(lit, glow.value);
  });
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

interface LightUpProps {
  /** A model from tools/map/build_ornament.py, with a `tower` and a `cap`. */
  url: string;
  /** Scene units per millimetre. */
  scale: number;
  /** How far the shell lifts, mm. */
  lift: number;
  /**
   * GLSL that sets `float g`, the light coming through the shell. It can use `h`, the height above
   * the lens, `r`, the distance from the axis, `vMm`, `vMmNormal`, and `vShine` if `shine` is set.
   */
  glowGlsl: string;
  /** The tower carries its measured wall thickness in its vertex colours. */
  shine?: boolean;
  lit: boolean;
  /** Changing this plays the reveal again. */
  replay?: unknown;
  /** Seconds into the cycle to start at, so two ornaments do not move as one. */
  offset?: number;
  /** Where on the colour wheel the light starts, 0 to 1. */
  hue?: number;
  /** Warms the shell under the pointer. */
  highlight?: { current: boolean };
}

/** A light-up ornament. The LED stands still in the cap, and the shell glows by how far each spot is from it. */
export default function LightUp({ url, scale, lift, glowGlsl, shine = false, lit, replay, offset = REVEAL.headStart, hue = 0.08, highlight }: LightUpProps) {
  const { nodes } = useGLTF(url);
  const glow = useMemo(() => ({ value: 0 }), []);
  const colour = useMemo(() => ({ value: new THREE.Color() }), []);
  /** Height of the lens measured up the shell. It drops as the shell lifts. */
  const lensAt = useMemo(() => ({ value: LENS_MIDDLE - FLANGE }), []);
  const lamp = useRef<THREE.PointLight>(null);
  const shell = useRef<THREE.Group>(null);
  const clock = useRef(offset);
  const still = useRef(false);
  const last = useRef(replay);
  const wasLit = useRef(lit);

  useEffect(() => { still.current = window.matchMedia('(prefers-reduced-motion: reduce)').matches; }, []);
  useEffect(() => {
    if ((lit && !wasLit.current) || last.current !== replay) clock.current = REVEAL.headStart;
    wasLit.current = lit;
    last.current = replay;
  }, [lit, replay]);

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
    const m = new THREE.MeshStandardMaterial({ color: '#f4efe6', roughness: 0.5, side: THREE.DoubleSide, emissive: '#ffd9a0', emissiveIntensity: 0 });
    m.customProgramCacheKey = () => glowGlsl;
    m.onBeforeCompile = (shader) => {
      shader.uniforms.uGlow = glow;
      shader.uniforms.uColour = colour;
      shader.uniforms.uLens = lensAt;
      shader.uniforms.uUnpack = { value: unpack };
      const varyings = 'varying vec3 vMm;\nvarying vec3 vMmNormal;\nvarying float vShine;';
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', `#include <common>\nuniform mat4 uUnpack;\n${shine ? 'attribute vec4 color;' : ''}\n${varyings}`)
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          vMm = (uUnpack * vec4(position, 1.0)).xyz;
          vMmNormal = normal;
          vShine = ${shine ? 'color.r' : '1.0'};`);
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${varyings}\nuniform float uGlow;\nuniform float uLens;\nuniform vec3 uColour;`)
        .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
          float h = vMm.y - uLens;
          float r = length(vMm.xz);
          float g = 0.0;
          ${glowGlsl}
          totalEmissiveRadiance += uColour * g * uGlow;
        `);
    };
    return m;
  }, [nodes, glow, colour, lensAt, glowGlsl, shine]);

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

  useFrame(({ clock: time }, delta) => {
    colour.value.setHSL((hue + time.elapsedTime / COLOUR_CYCLE) % 1, 0.95, 0.6);
    const dt = Math.min(delta, 0.1);
    if (lit && !still.current) clock.current += dt;
    const open = still.current ? 0 : openAt(clock.current);
    glow.value = THREE.MathUtils.damp(glow.value, lit ? 1 : 0, 2.5, dt);
    lensAt.value = LENS_MIDDLE - FLANGE - open * lift;
    if (shell.current) shell.current.position.y = FLANGE + open * lift;
    // Behind the shell only a little gets out; bare, the lamp lights the ground.
    if (lamp.current) {
      lamp.current.intensity = glow.value * THREE.MathUtils.lerp(0.5, 2, open);
      lamp.current.color.copy(colour.value);
    }
    shellMaterial.emissiveIntensity = THREE.MathUtils.damp(shellMaterial.emissiveIntensity, highlight?.current ? 0.22 : 0, 10, dt);
  });

  return (
    <group scale={scale}>
      <group ref={shell} position={[0, FLANGE, 0]}><primitive object={nodes.tower} /></group>
      <primitive object={nodes.cap} />
      <Led glow={glow} colour={colour} />
      <pointLight ref={lamp} position={[0, LENS_MIDDLE, 0]} distance={3.5} decay={1.6} intensity={0} />
    </group>
  );
}
