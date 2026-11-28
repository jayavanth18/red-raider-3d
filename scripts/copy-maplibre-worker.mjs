// Prepares MapLibre's web-worker module in public/vendor so it is served untouched by Vite (dev and build).
// Vite would otherwise inject its HMR client into the worker, which breaks it in development.
// The worker is also transpiled down to Safari 15 syntax (class static blocks etc.) and gets the same small
// polyfills as the main bundle, so older iPads/iPhones can run it.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { transformSync } from 'esbuild';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const src = resolve(root, 'node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs');
const dest = resolve(root, 'public/vendor/maplibre-gl-worker.mjs');
const polyfills = readFileSync(resolve(root, 'src/polyfills.js'), 'utf8');

const out = transformSync(readFileSync(src, 'utf8'), { loader: 'js', format: 'esm', target: ['safari15', 'es2020'], minify: true });
mkdirSync(dirname(dest), { recursive: true });
writeFileSync(dest, `${polyfills}\n${out.code}`);
console.log('prepared MapLibre worker (safari15 target) ->', dest);
