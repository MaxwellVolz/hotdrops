'use client';

import { ReactNode, useState } from 'react';
import type { ThreeEvent } from '@react-three/fiber';
import { useCursor } from '@react-three/drei';

interface HotspotProps {
  /** False when the landmark already has the focus: it still blocks clicks on what is behind it. */
  active: boolean;
  onSelect: () => void;
  onHover?: (hovered: boolean) => void;
  position: [number, number, number];
  children: ReactNode;
}

/**
 * An unseen, slightly generous shape to click on. The city has a million triangles, so pointer
 * events are tested against these and never against the models.
 */
export default function Hotspot({ active, onSelect, onHover, position, children }: HotspotProps) {
  const [hovered, setHovered] = useState(false);
  useCursor(hovered && active);
  const hover = (on: boolean) => (e: ThreeEvent<PointerEvent>) => {
    e.stopPropagation();
    setHovered(on);
    onHover?.(on && active);
  };
  return (
    <mesh
      visible={false}
      position={position}
      onPointerOver={hover(true)}
      onPointerOut={hover(false)}
      onClick={(e) => {
        e.stopPropagation();
        // Ignore the end of a drag.
        if (active && e.delta < 6) onSelect();
      }}
    >
      {children}
    </mesh>
  );
}
