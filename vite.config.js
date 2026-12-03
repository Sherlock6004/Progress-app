import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Progress — Kişisel Gelişim Takip Sistemi',
        short_name: 'Progress',
        description: 'Hedeflerini ve kişisel gelişimini takip et.',
        lang: 'tr',
        display: 'standalone',
        start_url: '/',
        theme_color: '#1b4332',
        background_color: '#f4f8f1',
        icons: [
          {
            src: 'favicon.svg',
            sizes: 'any',
            type: 'image/svg+xml',
            purpose: 'any',
          },
        ],
      },
    }),
  ],
})