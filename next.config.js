import { readFileSync } from 'fs';

// Version affichee dans l'interface : toujours celle de package.json (plus de numero code en dur).
const { version } = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8'));

/** @type {import('next').NextConfig} */
const config = {
  output: 'export',
  env: { NEXT_PUBLIC_APP_VERSION: version },
  distDir: 'out',
  images: { unoptimized: true },
  trailingSlash: true,
};

export default config;
