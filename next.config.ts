import type { NextConfig } from "next";

// The site is served from intervolz.com/wassuh/ (wassuh.com redirects there), so every
// URL carries this prefix. Assets loaded by hand go through asset() in src/lib/asset.ts.
const basePath = '/wassuh';

const nextConfig: NextConfig = {
  output: 'export',
  basePath,
  trailingSlash: true,
  env: { NEXT_PUBLIC_BASE_PATH: basePath },
};

export default nextConfig;
