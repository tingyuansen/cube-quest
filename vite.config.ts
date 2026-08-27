import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // relative asset URLs so `dist/` works when opened from any path (or zipped
  // and served from a subdirectory), not just from a domain root
  base: './',
  server: { port: 5173, host: true },
  build: {
    outDir: 'dist',
    sourcemap: false,
    // three.js is legitimately ~1 MB and is split into its own chunk below;
    // the default 500 kB warning is just noise for a 3D app
    chunkSizeWarningLimit: 1200,
    rollupOptions: {
      output: {
        // three.js dominates the bundle and changes far less often than app
        // code — a separate chunk keeps it cached across app rebuilds
        manualChunks: {
          three: ['three', '@react-three/fiber', '@react-three/drei'],
        },
      },
    },
  },
});
