import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // Update in the background and use the new version next launch. A child
      // mid-solve should never be interrupted by a "new version available"
      // prompt they have no way to reason about.
      registerType: 'autoUpdate',
      // registered by hand in main.tsx so a browser that refuses service
      // workers fails quietly instead of throwing into the console
      injectRegister: null,
      includeAssets: ['icon.svg', 'apple-touch-icon.png', 'favicon-96x96.png'],
      manifest: {
        name: 'Cube Quest',
        short_name: 'Cube Quest',
        description: 'Nine little steps to a finished Rubik’s Cube.',
        // Relative, so they resolve against wherever the manifest is served
        // from. The app lives at /cube-quest/ on GitHub Pages but must keep
        // working from any directory — see `base` below.
        start_url: '.',
        scope: './',
        display: 'standalone',
        background_color: '#07070d',
        theme_color: '#07070d',
        orientation: 'any', // it lays out for portrait, landscape and desktop
        categories: ['education', 'games', 'puzzle'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          // Android crops icons to the launcher's shape; this one keeps the
          // cube inside the safe middle so nothing gets sliced off.
          { src: 'maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,png,svg,woff2}'],
        // three.js is a ~1 MB chunk on its own and must be cached, or the app
        // is not actually usable offline
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        navigateFallback: 'index.html',
        cleanupOutdatedCaches: true,
      },
      devOptions: { enabled: false },
    }),
  ],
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
