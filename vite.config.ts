import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: process.env.VITE_BASE_PATH ?? './',
  plugins: [react()],
  build: {
    target: 'es2022',
    sourcemap: true,
    chunkSizeWarningLimit: 600,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three';
          }
          if (
            id.includes('node_modules/react') ||
            id.includes('node_modules/react-dom') ||
            id.includes('node_modules/zustand')
          ) {
            return 'react-vendor';
          }
          if (id.includes('node_modules/lucide-react')) {
            return 'icons';
          }
          if (
            (id.includes('/src/astronomy/') || id.includes('\\src\\astronomy\\')) &&
            !id.includes('moonsCatalog') &&
            !id.includes('dwarfPlanetsCatalog') &&
            !id.includes('asteroidsCatalog') &&
            !id.includes('smallBodyLoader') &&
            !id.includes('fullSolarSystemGenerator')
          ) {
            return 'astronomy-core';
          }
          if (id.includes('/src/engine/') || id.includes('\\src\\engine\\')) {
            return 'engine-webgl';
          }
          return undefined;
        },
      },
    },
  },
});
