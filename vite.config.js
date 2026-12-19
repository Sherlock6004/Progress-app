import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: false,
  },
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg', 'apple-touch-icon.png'],
      manifest: {
        name: 'PROGRESS — Kişisel Yaşam Yönetim Sistemi',
        short_name: 'Progress',
        description: 'Günlük yaşam, hedefler, görevler, alışkanlıklar ve notlar için yerel kişisel yönetim sistemi.',
        lang: 'tr',
        display: 'standalone',
        start_url: '/',
        scope: '/',
        theme_color: '#1b4332',
        background_color: '#f4f8f1',
        icons: [
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
          { src: 'pwa-maskable-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
          { src: 'favicon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' },
        ],
      },
      workbox: {
        // Service Worker'ın önbelleğe alacağı dosya türleri.
        globPatterns: ['**/*.{js,css,html,svg,png,webmanifest}'],
        cleanupOutdatedCaches: true,
      },
    }),
  ],
})