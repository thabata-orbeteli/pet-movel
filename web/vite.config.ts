/// <reference types="vitest/config" />
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import { VitePWA } from 'vite-plugin-pwa'
import { defineConfig, loadEnv } from 'vite'
import { readFileSync } from 'node:fs'

// Marca (U42): logo e ícones do PWA ficam só em public/marca/ (favicon.svg, pwa-192.png, pwa-512.png); as cores só no
// @theme de src/index.css. A cor do topo do celular e do manifesto vem de --color-escuro de lá. Ver docs/tema.md.
const MARCA = 'marca'
const corTema = (nome: string): string => {
  const css = readFileSync(new URL('./src/index.css', import.meta.url), 'utf8')
  const achou = css.match(new RegExp(`--color-${nome}:\\s*([^;]+);`))
  if (!achou) throw new Error(`Cor --color-${nome} não encontrada em src/index.css`)
  return achou[1].trim()
}

export default defineConfig(({ mode }) => {
  // Nome da empresa no build (U40): título da página e manifesto do PWA; padrão = o de hoje
  const env = loadEnv(mode, process.cwd(), '')
  const nome = env.VITE_NOME_EMPRESA?.trim() || 'Studio Pet Móvel'
  const curto = env.VITE_NOME_CURTO?.trim() || nome
  const escuro = corTema('escuro')
  // imagem da prévia do link (WhatsApp pede endereço completo): o do endereço de cobrança, se houver
  const baseImagem = (env.VITE_DOMINIO_COBRANCA?.trim() || '').replace(/\/$/, '')
  return {
  // amostras .xlsx embutidas nos testes (src/test/amostraFatura.ts)
  assetsInclude: ['**/*.xlsx'],
  plugins: [
    react(),
    { name: 'nome-empresa', transformIndexHtml: (html: string) =>
      html.replaceAll('%NOME_EMPRESA%', nome).replaceAll('%COR_ESCURO%', escuro).replaceAll('%MARCA%', MARCA).replaceAll('%BASE_IMAGEM%', baseImagem) },
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      includeAssets: [`${MARCA}/favicon.svg`],
      manifest: {
        name: nome,
        short_name: curto,
        description: `Agenda, vans e financeiro da ${nome}`,
        lang: 'pt-BR',
        theme_color: escuro,
        background_color: escuro,
        display: 'standalone',
        start_url: '/',
        icons: [
          { src: `${MARCA}/pwa-192.png`, sizes: '192x192', type: 'image/png' },
          { src: `${MARCA}/pwa-512.png`, sizes: '512x512', type: 'image/png' },
          { src: `${MARCA}/pwa-512.png`, sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      // as fontes também ficam guardadas: o app abre com a letra certa sem sinal (R81)
      // 404.html de assets/ é só do Cloudflare (ver public/recuperar.js): fora do que o celular guarda
      workbox: { globPatterns: ['**/*.{js,css,html,woff2,svg,png}'], globIgnores: ['assets/404.html'] },
    }),
  ],
  test: {
    environment: 'jsdom',
    setupFiles: ['./src/test/setup.ts'],
  },
  }
})
