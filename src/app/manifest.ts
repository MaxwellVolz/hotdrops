import type { MetadataRoute } from 'next';
import { asset } from '@/lib/asset';
import { SITE } from '@/lib/site';

export const dynamic = 'force-static';

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: asset('/'),
    name: SITE.name,
    short_name: SITE.name,
    description: SITE.description,
    start_url: asset('/'),
    scope: asset('/'),
    display: 'standalone',
    background_color: SITE.colour,
    theme_color: SITE.colour,
    icons: [
      { src: asset('/icon-192.png'), sizes: '192x192', type: 'image/png' },
      { src: asset('/icon-512.png'), sizes: '512x512', type: 'image/png' },
      { src: asset('/icon-maskable-512.png'), sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
