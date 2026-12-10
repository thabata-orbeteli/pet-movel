/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig } from 'vite'

export default defineConfig({
  // amostras .xlsx embutidas nos testes (src/test/amostraFatura.ts)
  assetsInclude: ['**/*.xlsx'],
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: ['favicon.svg'],
      manifest: {
        name: 'Studio Pet Móvel',
        short_name: 'Pet Móvel',
        description: 'Agenda, vans e financeiro da Studio Pet Móvel',
        lang: 'pt-BR',
        theme_color: '#2B2B2E',
        background_color: '#2B2B2E',
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: 'pwa-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'pwa-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // as fontes também ficam guardadas: o app abre com a letra certa sem sinal (R81)
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,svg,png}'] },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
})
