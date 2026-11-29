import type { VitePWAOptions } from 'vite-plugin-pwa';

export const offlinePwaOptions: Partial<VitePWAOptions> = {
  strategies: 'generateSW',
  filename: 'sw.js',
  outDir: 'dist/client',
  injectRegister: null,
  registerType: 'autoUpdate',
  manifest: false,
  devOptions: { enabled: false },
  includeAssets: ['manifest.webmanifest', 'icon-192.svg', 'icon-512.svg'],
  workbox: {
    navigateFallback: null,
    cleanupOutdatedCaches: true,
    clientsClaim: true,
    skipWaiting: true,
    globPatterns: ['assets/**/*.{js,mjs,css,woff,woff2}'],
    maximumFileSizeToCacheInBytes: 8 * 1024 * 1024,
    runtimeCaching: [
      {
        urlPattern: ({ url, request, sameOrigin }) => sameOrigin && request.mode === 'navigate' &&
          !/^\/(?:~oauth|api)(?:\/|$)/.test(url.pathname) && !url.pathname.includes('_serverFn'),
        handler: 'NetworkFirst',
        options: { networkTimeoutSeconds: 3, cacheableResponse: { statuses: [200] }, matchOptions: { ignoreSearch: true } },
      },
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && /^\/assets\/.+-[a-zA-Z0-9_-]{6,}\.[a-zA-Z0-9]+$/.test(url.pathname),
        handler: 'CacheFirst',
        options: { cacheName: 'scratchvoice-static-v1', cacheableResponse: { statuses: [200] } },
      },
      {
        urlPattern: ({ url, sameOrigin }) => sameOrigin && (/^\/wasm\/onnxruntime-[^/]+\//.test(url.pathname) ||
          /^\/__l5e\/assets-v1\/[a-zA-Z0-9-]+\/[^/]+\.wasm$/.test(url.pathname)),
        handler: 'CacheFirst',
        options: { cacheName: 'scratchvoice-runtime-v1', cacheableResponse: { statuses: [200] } },
      },
    ],
  },
};