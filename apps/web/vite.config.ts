import { fileURLToPath, URL } from 'node:url'
import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { defineConfig, loadEnv } from 'vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '')
  const proxy = {
    '/api': {
      target: env.API_PROXY_TARGET || 'http://127.0.0.1:3001',
      changeOrigin: true,
      ws: true,
      configure(server) {
        server.on('error', (_error, _req, response) => {
          if ('writeHead' in response && !response.headersSent) {
            response
              .writeHead(502, { 'Content-Type': 'text/plain' })
              .end('API unavailable')
          }
        })
      },
    },
  } satisfies NonNullable<import('vite').ServerOptions['proxy']>

  return {
    plugins: [react(), tailwindcss()],
    resolve: {
      alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) },
    },
    server: {
      host: 'localhost',
      port: 5173,
      strictPort: true,
      proxy,
      fs: {
        // Extend Vite's default deny list to protect local service account files.
        deny: [
          '.env',
          '.env.*',
          '*.{crt,pem}',
          '**/.git/**',
          '**/.secrets/**',
          '**/*-firebase-adminsdk-*.json',
        ],
      },
    },
    preview: { proxy },
  }
})
