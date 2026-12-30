import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'prompt',
      manifest: {
        name: 'LocalConvert Studio',
        short_name: 'LocalConvert',
        description:
          'Convert, edit, sign, and polish files privately in your browser. Nothing uploads.',
        theme_color: '#07110f',
        background_color: '#07110f',
        display: 'standalone',
        orientation: 'any',
        start_url: '/',
        scope: '/',
        categories: ['productivity', 'utilities', 'photo'],
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          {
            src: 'maskable-512x512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable',
          },
        ],
      },
      workbox: {
        globPatterns: [
          '**/*.{js,mjs,css,html,ico,png,svg,webmanifest,woff2,wasm}',
        ],
        // The PWA plugin adds the manifest and its icons on its own; skip them
        // here so each file appears once in the precache list.
        globIgnores: ['**/pwa-*.png', '**/maskable-*.png', '**/manifest.webmanifest'],
        maximumFileSizeToCacheInBytes: 48 * 1024 * 1024,
        cleanupOutdatedCaches: true,
        // Claim the page on first install so the very first session can go offline
        // without a reload. Updates still wait for the user's Reload choice.
        clientsClaim: true,
        navigateFallbackDenylist: [/^\/ffmpeg\//],
      },
    }),
  ],
  server: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  preview: {
    host: '0.0.0.0',
    port: 3000,
    allowedHosts: true,
  },
  worker: {
    format: 'es',
  },
});
