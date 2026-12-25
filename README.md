# hotdrops

3D product showcase with dynamic day/night cycles and post-processing effects.

## Tech Stack

- **Next.js 15** (Turbopack) - React framework
- **React Three Fiber** - Three.js renderer for React
- **Three.js** - 3D graphics
- **React Three Drei** - 3D helpers (OrbitControls, Environment)
- **React Three Postprocessing** - Visual effects (Bloom, Vignette)
- **Tailwind CSS 4** - Styling
- **TypeScript** - Type safety

## Quick Start

```bash
npm install
npm run dev
```

Open [http://localhost:3000/wassuh/](http://localhost:3000/wassuh/)

## Project Structure

```
src/components/
├── Scene3D.tsx       # canvas, sun and moon, camera, page chrome
├── City.tsx          # the San Francisco map, window shader, trees, water
├── CoitTower.tsx     # the two Coit Tower models and the swap between them
├── ModelSwitch.tsx   # Cache / Light-up ornament control
├── CTABox.tsx        # "Contact me for more information"
└── ContactModal.tsx

public/3d/            # built models; see tools/map/README.md to rebuild them
```

## Scripts

- `npm run dev` - Dev server with Turbopack
- `npm run build` - Production build
- `npm run start` - Start production server
- `npm run lint` - Run ESLint

## Deploying

The site lives at [intervolz.com/wassuh/](https://intervolz.com/wassuh/), and wassuh.com redirects there. Run `npm run build`, then replace `public/wassuh/` in the `intervolzdotcom` repo with the contents of `out/`. The dev server serves it under `/wassuh/` too.
