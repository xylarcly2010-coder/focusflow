import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'icons.svg'],
      manifest: {
        name: 'Focus Flow',
        short_name: 'Focus Flow',
        description: 'A minimalist Pomodoro timer with task management and focus analytics',
        theme_color: '#667eea',
        background_color: '#1e1b4b',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        shortcuts: [
          { name: 'Timer', url: '/?shortcut=timer', icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192' }] },
          { name: 'Calendar', url: '/?shortcut=calendar', icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192' }] },
          { name: 'Settings', url: '/?shortcut=settings', icons: [{ src: '/icons/icon-192x192.png', sizes: '192x192' }] },
        ],
      },
      workbox: {
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff2}'],
        navigateFallback: '/index.html',
        navigateFallbackDenylist: [/^\/api\//],
      },
      devOptions: {
        enabled: false,
      },
    }),
  ],
})
