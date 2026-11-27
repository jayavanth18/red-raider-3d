// Copies MapLibre's web-worker module into public/vendor so it is served untouched (dev and build).
// Vite would otherwise inject its HMR client into the worker, which breaks it in development.
import { copyFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs');
const dest = resolve(root, 'public/vendor/maplibre-gl-worker.mjs');
mkdirSync(dirname(dest), { recursive: true });
copyFileSync(src, dest);
console.log('copied MapLibre worker ->', dest);
