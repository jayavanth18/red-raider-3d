import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // MapLibre's worker is loaded by URL; pre-bundling would break its relative imports in dev.
  optimizeDeps: { exclude: ['maplibre-gl'] },
  // Down-level syntax (incl. MapLibre's class static blocks) so iPads/iPhones on iOS 15+ can run the bundle.
  build: { target: ['safari15', 'es2020'], chunkSizeWarningLimit: 1500 },
});
