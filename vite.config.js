import { readFileSync } from 'node:fs';
import { defineConfig } from 'vite';
import { svelte } from '@sveltejs/vite-plugin-svelte';
import { VitePWA } from 'vite-plugin-pwa';

// Shown in settings, so you can tell which version is running. Passed as an env
// variable rather than `define`, which upset the Vite 8 dev client.
process.env.VITE_BUILD_TIME = new Date().toISOString();
process.env.VITE_APP_VERSION = JSON.parse(readFileSync(new URL('./package.json', import.meta.url), 'utf8')).version;

export default defineConfig({
  base: './',
  plugins: [
    svelte(),
    VitePWA({
      registerType: 'autoUpdate',
      // Our own service worker (src/sw.ts), so it can check every file of an update before using it.
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      includeAssets: ['icon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'Workouts',
        short_name: 'Workouts',
        description: 'Plan programmes and track workouts, offline.',
        lang: 'en-GB',
        display: 'standalone',
        orientation: 'portrait',
        start_url: './',
        scope: './',
        background_color: '#17161f',
        theme_color: '#17161f',
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // Launch screens are only fetched by iOS when the app is added to the home screen; keep them out of the offline copy.
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'], globIgnores: ['**/splash/**'] },
    }),
  ],
});
