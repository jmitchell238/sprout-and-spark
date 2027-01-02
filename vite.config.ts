import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';
import { VitePWA } from 'vite-plugin-pwa';

// One version for the whole game, in the same place and form as the other arcade games: public/js/config.js.
const versionFile = readFileSync(new URL('./public/js/config.js', import.meta.url), 'utf-8');
const gameVersion = /GAME_VERSION\s*=\s*'([^']+)'/.exec(versionFile)?.[1] ?? '0.0.000';

export default defineConfig({
  base: '/sprout-and-spark/',
  define: {
    __APP_VERSION__: JSON.stringify(gameVersion),
  },
  server: {
    headers: {
      'Cache-Control': 'no-store',
    },
  },
  plugins: [
    VitePWA({
      // 'prompt' stops the plugin from reloading on its own: src/platform/update.ts calls registerSW, learns of a waiting
      // version through onNeedRefresh, and only switches it on (flush the save, then reload) when a scene says it is safe.
      registerType: 'prompt',
      includeAssets: ['icons/apple-touch-icon-180.png'],
      manifest: {
        name: 'Sprout & Spark',
        short_name: 'Sprout & Spark',
        description: 'Tap to merge little elemental creatures into bigger, fancier ones.',
        start_url: '/sprout-and-spark/',
        scope: '/sprout-and-spark/',
        display: 'fullscreen',
        display_override: ['fullscreen', 'standalone'],
        orientation: 'landscape-primary',
        background_color: '#FFF3D6',
        theme_color: '#FFF3D6',
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,ico,png,jpg,svg,json,webmanifest,woff2,mp3}'],
        // The songs are not part of the install: the game fetches them later into their own cache (src/audio/jukebox.ts).
        globIgnores: ['**/audio/music/**'],
        maximumFileSizeToCacheInBytes: 4 * 1024 * 1024,
        // Only Vite's own hashed code files may skip the version check (same fix as Leafguard).
        dontCacheBustURLsMatching: /-[A-Za-z0-9_-]{8}\.(?:js|css)$/,
      },
    }),
  ],
});
